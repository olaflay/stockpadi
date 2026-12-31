"use client";

import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import { useCurrentUserOptional } from "@/features/auth/use-current-user";
import { db } from "@/lib/db";
import { getLowStockProductIds, getExpiringProductIds } from "@/features/inventory/product-insights";
import { tenantArray } from "@/lib/local-tenant";
import { getStartOfTodayIso } from "@/lib/date";
import type { Purchase } from "@/types/purchase";
import { getStockByProduct, type StockBranchScope } from "@/features/inventory/product-insights";
import { toKobo, fromKobo } from "@/lib/kobo";

export interface DashboardMetrics {
  hasAnyProducts: boolean;
  todaysSalesTotal: number;
  todaysSalesCount: number;
  todaysExpensesTotal: number;
  todaysPurchasesTotal: number;
  todaysCreditCollected: number;
  todaysCashSalesTotal: number;
  todaysTransferSalesTotal: number;
  todaysPosSalesTotal: number;
  todaysPaidSalesTotal: number;
  todaysCreditSalesTotal: number;
  lowStockCount: number;
  expiringCount: number;
  unsyncedCount: number;
  inventoryValue: number;
  stockedProductCount: number;
  topProducts: Array<{ id: string; name: string; sellPrice: number; currentStock: number }>;
  lowStockPreview: Array<{ id: string; name: string; currentStock: number }>;
  recentSales: Array<{ id: string; createdAtLocal: string; itemCount: number; total: number; method: string }>;
  error: string | null;
}

/**
 * Reads from IndexedDB only; renders whatever is cached locally and
 * recomputes automatically as sync writes new rows in. Optionally scoped to
 * one branch, otherwise consolidated across all branches. See
 * .agents/skills/scaffold-new-screen.md.
 */
/**
 * viewerId scopes sales-derived figures (todaysSalesTotal, cash flow, etc.)
 * to just that user's own sales — pass the current user's id for roles with
 * "own_only" view_sales permission (cashier), or null to see the full
 * branch/business totals. Mirrors the same scoping already applied on
 * src/app/(app)/sales/page.tsx so the two screens agree.
 */
export function useDashboardMetrics(
  branchId: string | null,
  viewerId: string | null = null,
  allowedBranchIds: readonly string[] | null = null,
): DashboardMetrics | undefined {
  const user = useCurrentUserOptional();
  const allowedKey = allowedBranchIds?.join(",") ?? "all";
  const cacheSubKey = `${branchId ?? "all"}:${viewerId ?? "owner"}:${allowedKey}`;
  return useCachedLiveQuery("dashboard-metrics", cacheSubKey, async () => {
    try {
      return await db.transaction(
        "r",
        [
          db.products,
          db.sales,
          db.outbox,
          db.expenses,
          db.purchases,
          db.customerCreditMovements,
          db.stockMovements,
          db.inventoryStock,
          db.businessProfile,
          db.session,
          db.localUsers,
        ],
        async () => {
          const thirtyDaysAgo = new Date();
          thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
          const todayStart = getStartOfTodayIso();

          // Targeted indexed range lookups running concurrently within an isolated read-only snapshot
          const [products, todaySales, outboxPending, expenses, purchases, creditMovements, pastSales] = await Promise.all([
            tenantArray(db.products),
            tenantArray(db.sales.where("createdAtLocal").aboveOrEqual(todayStart)),
            tenantArray(db.outbox.where("status").anyOf("pending", "syncing")),
            tenantArray(db.expenses.where("createdAtLocal").aboveOrEqual(todayStart)),
            tenantArray(db.purchases.where("createdAtLocal").aboveOrEqual(todayStart)),
            tenantArray(db.customerCreditMovements.where("createdAtLocal").aboveOrEqual(todayStart)),
            tenantArray(
              db.sales
                .where("createdAtLocal")
                .between(thirtyDaysAgo.toISOString(), todayStart, true, false)
                .reverse()
                .limit(300)
            ),
          ]);

          const isBranchAllowed = (candidateBranchId?: string | null) =>
            branchId !== null
              ? candidateBranchId === branchId
              : allowedBranchIds === null || Boolean(candidateBranchId && allowedBranchIds.includes(candidateBranchId));

          const relevantSales = todaySales.filter(
            (sale) =>
              !sale.voidedAt &&
              isBranchAllowed(sale.branchId) &&
              (viewerId === null || sale.createdByUserId === viewerId)
          );

          const stockScope: StockBranchScope = branchId ?? allowedBranchIds;
          const stockByProduct = await getStockByProduct(stockScope);

          // Hero figure: cost value of all stock on hand, plus how many products
          // actually carry stock. Counted only from the ledger-derived stock map,
          // using integer Kobo arithmetic to prevent IEEE-754 float drift.
          let inventoryValueKobo = 0;
          let stockedProductCount = 0;
          for (const product of products) {
            const qty = stockByProduct.get(product.id) ?? 0;
            if (qty > 0) {
              stockedProductCount += 1;
              inventoryValueKobo += Math.round(qty * toKobo(product.costPrice ?? 0));
            }
          }
          const inventoryValue = fromKobo(inventoryValueKobo);

          const lowStockIds = await getLowStockProductIds(undefined, stockScope, products, stockByProduct);
          const lowStockCount = lowStockIds.size;

          const expiringIds = await getExpiringProductIds(undefined, stockScope, products, stockByProduct);
          const expiringCount = expiringIds.size;

          // Frequency calculations for Quick Add (combining today's sales and indexed recent sales up to 300)
          const freqMap: Record<string, number> = {};
          const allSalesForTop = [...todaySales, ...pastSales];
          for (const sale of allSalesForTop) {
            if (sale.voidedAt) continue;
            if (!isBranchAllowed(sale.branchId)) continue;
            for (const item of sale.items) {
              freqMap[item.productId] = (freqMap[item.productId] ?? 0) + item.quantity;
            }
          }

          const productMap = new Map(products.map((p) => [p.id, p]));
          const sortedProductIdsByFreq = Object.keys(freqMap).sort((a, b) => freqMap[b] - freqMap[a]);

          // Select top 6 products that have positive stock (O(1) lookup per id)
          let selectedProducts = sortedProductIdsByFreq
            .map((id) => {
              const p = productMap.get(id);
              if (!p) return null;
              const qty = stockByProduct.get(p.id) ?? 0;
              return { id: p.id, name: p.name, sellPrice: p.sellPrice, currentStock: qty };
            })
            .filter((p): p is NonNullable<typeof p> => p !== null && p.currentStock > 0);

          // If less than 6, backfill with remaining in-stock products
          if (selectedProducts.length < 6) {
            const remaining = products
              .filter((p) => !freqMap[p.id])
              .map((p) => {
                const qty = stockByProduct.get(p.id) ?? 0;
                return { id: p.id, name: p.name, sellPrice: p.sellPrice, currentStock: qty };
              })
              .filter((p) => p.currentStock > 0);
            selectedProducts = selectedProducts.concat(remaining);
          }

          const topProducts = selectedProducts.slice(0, 6);

          const relevantExpenses = expenses.filter((e) =>
            branchId !== null
              ? e.branchId === branchId || !e.branchId
              : allowedBranchIds === null || Boolean(e.branchId && allowedBranchIds.includes(e.branchId))
          );
          const todaysExpensesTotal = relevantExpenses.reduce((sum, e) => sum + e.amount, 0);

          const relevantPurchases = purchases.filter((p) => isBranchAllowed(p.branchId));
          const todaysPurchasesTotal = relevantPurchases.reduce(
            (sum: number, p: Purchase) => sum + p.items.reduce((lineSum: number, i) => lineSum + i.quantity * i.unitCost, 0),
            0
          );

      // Sum by payment method so mixed-payment sales (e.g. ₦9,000 cash + ₦1,000 credit)
      // contribute their actual paid cash/transfer amounts to cash flow rather than being dropped entirely.
      const todaysPaidSalesTotal = relevantSales.reduce((sum, sale) => {
        if (sale.voidedAt) return sum;
        return (
          sum +
          (sale.payments ?? [])
            .filter((p: { method: string }) => p.method !== "credit")
            .reduce((pSum: number, p: { amount: number }) => pSum + p.amount, 0)
        );
      }, 0);

      const todaysCashSalesTotal = relevantSales.reduce((sum, sale) => {
        if (sale.voidedAt) return sum;
        return (
          sum +
          (sale.payments ?? [])
            .filter((p: { method: string }) => p.method === "cash")
            .reduce((pSum: number, p: { amount: number }) => pSum + p.amount, 0)
        );
      }, 0);

      const todaysTransferSalesTotal = relevantSales.reduce((sum, sale) => {
        if (sale.voidedAt) return sum;
        return (
          sum +
          (sale.payments ?? [])
            .filter((p: { method: string }) => p.method === "transfer")
            .reduce((pSum: number, p: { amount: number }) => pSum + p.amount, 0)
        );
      }, 0);

      const todaysPosSalesTotal = relevantSales.reduce((sum, sale) => {
        if (sale.voidedAt) return sum;
        return (
          sum +
          (sale.payments ?? [])
            .filter((p: { method: string }) => p.method === "pos_terminal")
            .reduce((pSum: number, p: { amount: number }) => pSum + p.amount, 0)
        );
      }, 0);

      const lowStockPreview = Array.from(lowStockIds)
        .map((id) => {
          const p = productMap.get(id);
          if (!p) return null;
          return { id: p.id, name: p.name, currentStock: stockByProduct.get(p.id) ?? 0 };
        })
        .filter((p): p is NonNullable<typeof p> => p !== null)
        .sort((a, b) => a.currentStock - b.currentStock)
        .slice(0, 4);

      const recentSales = [...relevantSales]
        .sort((a, b) => (b.createdAtLocal || "").localeCompare(a.createdAtLocal || ""))
        .slice(0, 5)
        .map((sale) => {
          const methods = Array.from(new Set((sale.payments ?? []).map((p: { method: string }) => p.method)));
          const methodLabel =
            methods.length > 1
              ? "Split"
              : methods[0] === "transfer"
              ? "Transfer"
              : methods[0] === "pos_terminal"
              ? "POS"
              : methods[0] === "credit"
              ? "Credit"
              : "Cash";
          return {
            id: sale.id,
            createdAtLocal: sale.createdAtLocal,
            itemCount: (sale.items ?? []).reduce((sum: number, i: { quantity: number }) => sum + i.quantity, 0),
            total: sale.total,
            method: methodLabel,
          };
        });

      const todaysCreditSalesTotal = relevantSales.reduce((sum, sale) => {
        if (sale.voidedAt) return sum;
        return (
          sum +
          (sale.payments ?? [])
            .filter((p: { method: string }) => p.method === "credit")
            .reduce((pSum: number, p: { amount: number }) => pSum + p.amount, 0)
        );
      }, 0);

      // Repayments are the only negative-amountDelta movements (credit sales
      // are always positive) — see recordCreditPayment in
      // src/features/customers/record-payment.ts.
      const todaysCreditCollected = creditMovements
        .filter((m) => m.amountDelta < 0)
        .reduce((sum, m) => sum + Math.abs(m.amountDelta), 0);

      return {
        hasAnyProducts: products.length > 0,
        todaysSalesTotal: relevantSales.reduce((sum, sale) => sum + sale.total, 0),
        todaysSalesCount: relevantSales.length,
        todaysExpensesTotal,
        todaysPurchasesTotal,
        todaysCashSalesTotal,
        todaysTransferSalesTotal,
        todaysPosSalesTotal,
        todaysPaidSalesTotal,
        todaysCreditSalesTotal,
        todaysCreditCollected,
        lowStockCount,
        expiringCount,
        unsyncedCount: outboxPending.length,
        inventoryValue,
        stockedProductCount,
        topProducts,
        lowStockPreview,
        recentSales,
        error: null,
      } satisfies DashboardMetrics;
    });
  } catch (err) {
      return {
        hasAnyProducts: false,
        todaysSalesTotal: 0,
        todaysSalesCount: 0,
        todaysExpensesTotal: 0,
        todaysPurchasesTotal: 0,
        todaysCashSalesTotal: 0,
        todaysTransferSalesTotal: 0,
        todaysPosSalesTotal: 0,
        todaysPaidSalesTotal: 0,
        todaysCreditSalesTotal: 0,
        todaysCreditCollected: 0,
        lowStockCount: 0,
        expiringCount: 0,
        unsyncedCount: 0,
        inventoryValue: 0,
        stockedProductCount: 0,
        topProducts: [],
        lowStockPreview: [],
        recentSales: [],
        error: err instanceof Error ? err.message : "Could not read local data.",
      } satisfies DashboardMetrics;
    }
  }, [branchId, viewerId, allowedKey], user?.businessId);
}

import { useEffect, useRef, useState } from "react";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { db, type LocalBusinessProfile, type CustomerCreditMovement } from "@/lib/db";
import { getLowStockProductIds } from "@/features/inventory/product-insights";
import { computeHistoricalProfitMetrics, computeNetProfit, computeNetCashFlow } from "./compute-profit";
import type { Sale } from "@/types/sale";
import type { Expense } from "@/types/expense";
import type { Purchase } from "@/types/purchase";
import type { Product } from "@/types/product";
import type { StockMovement } from "@/types/stock-movement";
import type { SaleRefund } from "@/types/sale-refund";
import { serverGet, NetworkUnavailableError, BackendConfigurationError } from "@/platform/api/backend-client";
import { tenantArray } from "@/lib/local-tenant";
import { useCurrentUserOptional } from "@/features/auth/use-current-user";
import { getPeriodBoundsIso, type ReportPeriod } from "@/lib/date";

export type Period = ReportPeriod;

export const PERIOD_LABELS: Record<Period, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  month: "This month",
  all_time: "All time",
  custom: "Custom",
};

type ReportPayment = { method: "cash" | "transfer" | "pos_terminal" | "credit"; amount: number };
type ReportItem = {
  product_id: string;
  quantity: number;
  unit_price: number;
  discount: number;
  unit_label: string;
  unit_conversion_factor: number;
  unit_cost?: number | null;
  cost_basis?: string | null;
  product_version?: number | null;
  cost_flags?: string[] | null;
};
type ReportSale = { id: string; client_id?: string; branch_id: string; customer_id?: string | null; subtotal: number; discount: number; total: number; created_at: string; created_by_user_id: string; voided_at?: string | null; items?: ReportItem[]; payments?: ReportPayment[] };
type ReportProduct = { id: string; name: string; sku: string; cost_price: number; sell_price: number; low_stock_threshold: number | null };
type ReportExpense = { id: string; branch_id: string | null; category: string; amount: number; note: string | null; created_at: string; created_by_user_id: string };
type ReportPurchaseItem = { product_id: string; quantity: number; unit_cost: number };
type ReportPurchase = { id: string; client_id?: string; branch_id: string; supplier_id: string; created_at: string; items?: ReportPurchaseItem[] };
type ReportStock = { product_id: string; quantity: number };
type ReportRefundItem = { product_id: string; quantity: number; unit_price: number; total: number; unit_conversion_factor?: number | null };
type ReportRefundPayment = { method: "cash" | "transfer" | "pos_terminal" | "credit"; amount: number };
type ReportRefund = { id: string; client_refund_id: string; branch_id: string; sale_id: string; total_refunded: number; reason: string; created_at: string; created_at_local: string; items?: ReportRefundItem[]; payments?: ReportRefundPayment[] };
type ReportCreditMovement = { id: string; client_id: string; customer_id: string; amount_delta: number; source_reference_id?: string | null; created_at_local: string; created_at: string; created_by_user_id: string };
type ReportResponse = { sales?: ReportSale[]; refunds?: ReportRefund[]; creditMovements?: ReportCreditMovement[]; products?: ReportProduct[]; expenses?: ReportExpense[]; purchases?: ReportPurchase[]; stock?: ReportStock[] };

export interface DayOfWeekStat {
  day: string;
  count: number;
  total: number;
}

/** Shared with tests so local and remote report ranges cannot drift. */
export function getReportSummaryPath(
  period: Period,
  customRange?: { start: string; end: string },
  referenceDate = new Date(),
): string {
  const bounds = getPeriodBoundsIso(period, referenceDate, customRange);
  const end = bounds.end ?? referenceDate.toISOString();
  return `/api/reports/summary?from=${encodeURIComponent(bounds.start)}&to=${encodeURIComponent(end)}`;
}

interface LocalReportData {
  sales: Sale[];
  products: Product[];
  stockByProduct: Map<string, number>;
  profile: LocalBusinessProfile | null | undefined;
  expenses: Expense[];
  purchases: Purchase[];
  refunds: SaleRefund[];
  creditMovements: CustomerCreditMovement[];
  lowStockIds: Set<string>;
  hasAnyHistoricalSales: boolean;
  dayOfWeekStats: DayOfWeekStat[];
  error: string | null;
}

function computeDayOfWeekStats(sales: Sale[]): DayOfWeekStat[] {
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const stats: DayOfWeekStat[] = dayNames.map((day) => ({ day, count: 0, total: 0 }));
  for (const s of sales) {
    if (s.voidedAt) continue;
    const d = new Date(s.createdAtLocal || s.createdAt).getDay();
    if (stats[d]) {
      stats[d].count += 1;
      stats[d].total += s.total;
    }
  }
  return stats;
}

/**
 * Period selection plus the sales/expenses/purchases/stock data behind the
 * Reports screen, and the derived totals and lists (best sellers, low
 * stock) the presentational components render.
 *
 * Local-first SWR: always renders the local IndexedDB snapshot in <16ms.
 * If online, a background fetch reconciles a remote delta without blocking
 * the UI or showing a spinner. The "pendingSyncCount" tells the UI how
 * many local outbox items haven't backed up to the server yet.
 */
export function useReportsData(initialPeriod: Period = "today") {
  const user = useCurrentUserOptional();
  const allowedBranchIds = user?.accountType === "WORKER" ? (user.branchIds ?? []) : null;
  const allowedBranchKey = allowedBranchIds?.join(",") ?? "all";
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [customRange, setCustomRange] = useState<{ start: string; end: string } | undefined>(undefined);
  const [remoteData, setRemoteData] = useState<LocalReportData | undefined>(undefined);
  const cancelledRef = useRef(false);

  /* ---- Local Dexie live queries (instant render, <16ms) ---- */
  const reportSubKey = `${period}:${customRange?.start ?? ""}:${customRange?.end ?? ""}:${allowedBranchKey}`;
  const localData = useCachedLiveQuery("reports-local", reportSubKey, async (): Promise<LocalReportData> => {
    try {
      const bounds = getPeriodBoundsIso(period, new Date(), customRange);
      const [allSales, rawSales, products, profile, rawExpenses, rawPurchases, rawCredit, rawRefunds] = await Promise.all([
        tenantArray<Sale>(db.sales),
        tenantArray<Sale>(db.sales.where("createdAtLocal").aboveOrEqual(bounds.start)),
        tenantArray<Product>(db.products),
        getActiveBusinessProfile(),
        tenantArray<Expense>(db.expenses.where("createdAtLocal").aboveOrEqual(bounds.start)),
        tenantArray<Purchase>(db.purchases.where("createdAtLocal").aboveOrEqual(bounds.start)),
        tenantArray<CustomerCreditMovement>(db.customerCreditMovements.where("createdAtLocal").aboveOrEqual(bounds.start)),
        tenantArray<SaleRefund>(db.saleRefunds.where("createdAtLocal").aboveOrEqual(bounds.start)),
      ]);

      const allowedBranchSet = allowedBranchIds ? new Set(allowedBranchIds) : null;
      let sales = allowedBranchSet ? rawSales.filter((s) => allowedBranchSet.has(s.branchId)) : rawSales;
      let expenses = allowedBranchSet ? rawExpenses.filter((e) => Boolean(e.branchId && allowedBranchSet.has(e.branchId))) : rawExpenses;
      let purchases = allowedBranchSet ? rawPurchases.filter((p) => allowedBranchSet.has(p.branchId)) : rawPurchases;
      let creditMovements = rawCredit;
      let refunds = allowedBranchSet ? rawRefunds.filter((r) => allowedBranchSet.has(r.branchId)) : rawRefunds;

      if (bounds.end) {
        sales = sales.filter((s) => s.createdAtLocal <= bounds.end!);
        expenses = expenses.filter((e) => e.createdAtLocal <= bounds.end!);
        purchases = purchases.filter((p) => p.createdAtLocal <= bounds.end!);
        creditMovements = creditMovements.filter((c) => c.createdAtLocal <= bounds.end!);
        refunds = refunds.filter((refund) => refund.createdAtLocal <= bounds.end!);
      }

      const dayOfWeekStats: DayOfWeekStat[] = [
        { day: "Sun", count: 0, total: 0 },
        { day: "Mon", count: 0, total: 0 },
        { day: "Tue", count: 0, total: 0 },
        { day: "Wed", count: 0, total: 0 },
        { day: "Thu", count: 0, total: 0 },
        { day: "Fri", count: 0, total: 0 },
        { day: "Sat", count: 0, total: 0 },
      ];
      for (const s of sales) {
        if (s.voidedAt) continue;
        const d = new Date(s.createdAtLocal).getDay();
        if (dayOfWeekStats[d]) {
          dayOfWeekStats[d].count += 1;
          dayOfWeekStats[d].total += s.total;
        }
      }

      const stockByProduct = new Map<string, number>();
      const movements = await tenantArray<StockMovement>(db.stockMovements);
      for (const movement of movements) {
        if (allowedBranchSet && !allowedBranchSet.has(movement.branchId)) continue;
        stockByProduct.set(
          movement.productId,
          (stockByProduct.get(movement.productId) ?? 0) + movement.quantityDelta
        );
      }

      const lowStockIds = await getLowStockProductIds(undefined, allowedBranchIds, products, stockByProduct);

      return {
        sales,
        products,
        stockByProduct,
        profile,
        expenses,
        purchases,
        creditMovements,
        refunds,
        lowStockIds,
        hasAnyHistoricalSales: allSales.length > 0,
        dayOfWeekStats,
        error: null,
      };
    } catch (err) {
      return {
        sales: [],
        products: [],
        stockByProduct: new Map<string, number>(),
        lowStockIds: new Set<string>(),
        profile: undefined,
        expenses: [],
        purchases: [],
        creditMovements: [],
        refunds: [],
        hasAnyHistoricalSales: false,
        dayOfWeekStats: [],
        error: err instanceof Error ? err.message : "Could not load report data.",
      };
    }
  }, [period, customRange, allowedBranchKey], user?.businessId);

  /* ---- Background async revalidation (fires only when online, non-blocking) ---- */
  useEffect(() => {
    cancelledRef.current = false;

    async function revalidate() {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;

      try {
        // Keep remote reconciliation within the exact range selected locally.
        const remote = await serverGet<ReportResponse>(
          getReportSummaryPath(period, customRange)
        );

        if (cancelledRef.current) return;

        const sales: Sale[] = (remote.sales ?? []).map((sale) => ({
          id: sale.id,
          clientId: sale.client_id ?? sale.id,
          branchId: sale.branch_id,
          customerId: sale.customer_id ?? null,
          subtotal: Number(sale.subtotal),
          discount: Number(sale.discount),
          total: Number(sale.total),
          createdAtLocal: sale.created_at,
          createdAt: sale.created_at,
          createdByUserId: sale.created_by_user_id,
          voidedAt: sale.voided_at ?? null,
          items: (sale.items ?? []).map((item) => ({
            productId: item.product_id,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unit_price),
            discount: Number(item.discount),
            unitLabel: item.unit_label,
            conversionFactor: Number(item.unit_conversion_factor),
            movementClientId: "server",
            unitCost: item.unit_cost !== null && item.unit_cost !== undefined ? Number(item.unit_cost) : null,
            costBasis: (item.cost_basis as Sale["items"][0]["costBasis"]) ?? null,
            productVersion: item.product_version !== null && item.product_version !== undefined ? Number(item.product_version) : null,
            costFlags: (item.cost_flags as Sale["items"][0]["costFlags"]) ?? null,
          })),
          payments: (sale.payments ?? []).map((payment) => ({
            method: payment.method,
            amount: Number(payment.amount),
          })),
        }));

        const products: Product[] = (remote.products ?? []).map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.sku,
          barcode: null,
          categoryId: null,
          brandId: null,
          unitLabel: "piece",
          altUnitLabel: null,
          altUnitConversionFactor: null,
          altUnitSellPrice: null,
          costPrice: Number(product.cost_price),
          sellPrice: Number(product.sell_price),
          expiryTracking: "off",
          expiryDate: null,
          lowStockThreshold: product.low_stock_threshold,
          version: 1,
          updatedAt: new Date().toISOString(),
        }));

        const expenses: Expense[] = (remote.expenses ?? []).map((expense) => ({
          id: expense.id,
          branchId: expense.branch_id,
          category: expense.category,
          amount: Number(expense.amount),
          note: expense.note,
          createdAtLocal: expense.created_at,
          createdByUserId: expense.created_by_user_id,
        }));

        const purchases: Purchase[] = (remote.purchases ?? []).map((purchase) => ({
          id: purchase.id,
          clientId: purchase.client_id ?? purchase.id,
          branchId: purchase.branch_id,
          supplierId: purchase.supplier_id,
          createdAtLocal: purchase.created_at,
          createdAt: purchase.created_at,
          createdByUserId: "server",
          items: (purchase.items ?? []).map((item) => ({
            productId: item.product_id,
            quantity: Number(item.quantity),
            unitCost: Number(item.unit_cost),
            movementClientId: "server",
          })),
        }));

        const refunds: SaleRefund[] = (remote.refunds ?? []).map((refund) => ({
          id: refund.id,
          clientRefundId: refund.client_refund_id,
          branchId: refund.branch_id,
          saleId: refund.sale_id,
          totalRefunded: Number(refund.total_refunded),
          reason: refund.reason,
          createdAt: refund.created_at,
          createdAtLocal: refund.created_at_local,
          items: (refund.items ?? []).map((item) => ({
            productId: item.product_id,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unit_price),
            total: Number(item.total),
            conversionFactor: item.unit_conversion_factor == null ? undefined : Number(item.unit_conversion_factor),
          })),
          payments: (refund.payments ?? []).map((payment) => ({ method: payment.method, amount: Number(payment.amount) })),
        }));

        const stockByProduct = new Map<string, number>();
        for (const row of remote.stock ?? []) {
          stockByProduct.set(row.product_id, (stockByProduct.get(row.product_id) ?? 0) + Number(row.quantity));
        }

        const lowStockIds = new Set(
          products
            .filter((product) => product.lowStockThreshold !== null && (stockByProduct.get(product.id) ?? 0) <= product.lowStockThreshold)
            .map((product) => product.id)
        );

        setRemoteData({
          sales,
          products,
          stockByProduct,
          profile: undefined,
          expenses,
          purchases,
          creditMovements: (remote.creditMovements ?? []).map((movement) => ({ id: movement.id, businessId: undefined, clientId: movement.client_id, customerId: movement.customer_id, amountDelta: Number(movement.amount_delta), sourceReferenceId: movement.source_reference_id ?? null, createdAtLocal: movement.created_at_local, createdByUserId: movement.created_by_user_id })),
          refunds,
          lowStockIds,
          hasAnyHistoricalSales: sales.length > 0,
          dayOfWeekStats: computeDayOfWeekStats(sales),
          error: null,
        });
      } catch (error) {
        if (!(error instanceof NetworkUnavailableError) && !(error instanceof BackendConfigurationError)) {
          console.warn("Background reports revalidation failed (local data still shown):", error);
        }
      }
    }

    revalidate();

    return () => {
      cancelledRef.current = true;
    };
  }, [period, customRange, allowedBranchKey]);

  /* ---- Smooth transition: retain cached result during period switches to avoid skeleton flashing ---- */
  const [cachedResult, setCachedResult] = useState<LocalReportData | undefined>(undefined);
  if (localData && cachedResult !== localData) {
    setCachedResult(localData);
  }

  /* ---- Merge: local is always the primary source; remote fills gaps ---- */
  const result = localData ?? remoteData ?? cachedResult;

  const products = result?.products ?? [];
  const lowStockIds = result?.lowStockIds ?? new Set<string>();
  const lowStockProducts = products.filter((product: Product) => lowStockIds.has(product.id));

  const periodSales: Sale[] = result && !result.error ? result.sales.filter((sale: Sale) => !sale.voidedAt) : [];
  const periodExpenses: Expense[] = result && !result.error ? result.expenses.filter((e: Expense) => !e.reversedAt) : [];
  const periodExpensesTotal = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  const periodPurchases: Purchase[] = result && !result.error ? result.purchases : [];
  const periodPurchasesTotal = periodPurchases.reduce(
    (sum: number, p: Purchase) => sum + p.items.reduce((lineSum, i) => lineSum + i.quantity * i.unitCost, 0),
    0
  );
  const periodRefunds: SaleRefund[] = result && !result.error ? result.refunds.filter((refund) => {
    const created = refund.createdAtLocal || refund.createdAt;
    const bounds = getPeriodBoundsIso(period, new Date(), customRange);
    return created >= bounds.start && (!bounds.end || created <= bounds.end);
  }) : [];

  const quantityByProduct = new Map<string, number>();
  for (const sale of periodSales) {
    for (const item of sale.items) {
      quantityByProduct.set(item.productId, (quantityByProduct.get(item.productId) ?? 0) + item.quantity);
    }
  }
  const bestSellers: { product: Product | undefined; quantity: number }[] = [...quantityByProduct.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([productId, quantity]) => ({
      product: products.find((p: Product) => p.id === productId),
      quantity,
    }));

  const profitMetrics = computeHistoricalProfitMetrics(periodSales, periodRefunds);
  const periodGrossProfit = profitMetrics.grossProfit;
  const periodNetProfit = computeNetProfit(periodGrossProfit, periodExpenses);
  // Repayments are the only negative-amountDelta movements (credit sales are
  // always positive) — see recordCreditPayment in src/features/customers/record-payment.ts.
  const refundIds = new Set(periodRefunds.map((refund) => refund.id));
  const creditCollected = (result?.creditMovements ?? [])
    .filter((m) => m.amountDelta < 0 && !refundIds.has(m.sourceReferenceId ?? ""))
    .reduce((sum, m) => sum + Math.abs(m.amountDelta), 0);
  const periodNetCashFlow = computeNetCashFlow(periodSales, periodExpenses, periodPurchases, creditCollected, periodRefunds);

  // Compute total on-shelf stock valuation (Retail worth vs Capital spent)
  const stockByProduct = result?.stockByProduct ?? new Map<string, number>();
  let stockCostValue = 0;
  let stockRetailValue = 0;
  for (const product of products) {
    const qty = Math.max(0, stockByProduct.get(product.id) ?? 0);
    stockCostValue += qty * (product.costPrice || 0);
    stockRetailValue += qty * (product.sellPrice || 0);
  }

  return {
    period,
    setPeriod,
    customRange,
    setCustomRange,
    hasAnyHistoricalSales: result?.hasAnyHistoricalSales ?? false,
    dayOfWeekStats: result?.dayOfWeekStats ?? [],
    result,
    lowStockProducts,
    periodSales,
    periodExpenses,
    periodExpensesTotal,
    periodRefunds,
    periodPurchases,
    periodPurchasesTotal,
    bestSellers,
    products: products ?? [],
    periodGrossProfit,
    periodNetProfit,
    profitMetrics,
    periodNetCashFlow,
    stockCostValue,
    stockRetailValue,
    stockByProduct,
  };
}

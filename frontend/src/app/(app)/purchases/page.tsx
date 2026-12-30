"use client";

import { useState, useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Truck } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { db, type LocalBranch } from "@/lib/db";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { RippleLink } from "@/components/ui/Ripple";
import { FilterDropdownBar } from "@/components/ui/FilterDropdownBar";
import { FAB } from "@/components/ui/FAB";
import { StockWorkspaceTabs } from "@/components/ui/StockWorkspaceTabs";
import { formatCurrency } from "@/lib/format";
import { getPeriodStartIso } from "@/lib/date";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { tenantArray } from "@/lib/local-tenant";
import type { Product } from "@/types/product";
import type { Supplier, Purchase } from "@/types/purchase";

type RestockPeriod = "all" | "month" | "week";

export default function PurchasesPage() {
  const user = useCurrentUser();
  const canAdd = hasCapability(user, "RECEIVE_STOCK");
  const isSplitView = useMediaQuery("(min-width: 840px)");
  const [period, setPeriod] = useState<RestockPeriod>("all");
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(() =>
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("selected") : null
  );
  const [visibleLimit, setVisibleLimit] = useState(50);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const result = useLiveQuery(async () => {
    try {
      const [suppliers, purchases, branches, products] = await Promise.all([
        tenantArray<Supplier>(db.suppliers),
        tenantArray<Purchase>(db.purchases.orderBy("createdAtLocal").reverse()),
        tenantArray<LocalBranch>(db.branches),
        tenantArray<Product>(db.products),
      ]);
      return { purchases, suppliers, branches, products, error: null as string | null };
    } catch (err) {
      return {
        purchases: [],
        suppliers: [],
        branches: [],
        products: [],
        error: err instanceof Error ? err.message : "Could not load restock history.",
      };
    }
  }, []);

  const purchaseCount = result?.purchases.length ?? 0;

  useEffect(() => {
    if (purchaseCount <= visibleLimit) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) setVisibleLimit((previous) => previous + 50);
    }, { threshold: 0.1 });

    const element = loadMoreRef.current;
    if (element) observer.observe(element);
    return () => {
      if (element) observer.unobserve(element);
    };
  }, [purchaseCount, visibleLimit]);

  if (!hasCapability(user, "RECEIVE_STOCK")) {
    return (
      <div>
        <ScreenHeader title="Stock" backHref="/products" />
        <StockWorkspaceTabs selected="restocks" />
        <PermissionDenied requiredCapabilities={["RECEIVE_STOCK"]} />
      </div>
    );
  }

  if (result === undefined) {
    return (
      <div>
        <ScreenHeader title="Stock" backHref="/products" />
        <StockWorkspaceTabs selected="restocks" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      </div>
    );
  }

  if (result.error) {
    return (
      <div>
        <ScreenHeader title="Stock" backHref="/products" />
        <StockWorkspaceTabs selected="restocks" />
        <ErrorState message="Couldn't load your restock history." onRetry={() => window.location.reload()} />
      </div>
    );
  }

  const periodStart = period === "all" ? "" : getPeriodStartIso(period);
  const accessibleBranches = result.branches.filter(
    (branch) => user.accountType !== "WORKER" || user.branchIds?.includes(branch.id),
  );
  const suppliersById = new Map(result.suppliers.map((supplier) => [supplier.id, supplier]));
  const branchesById = new Map(accessibleBranches.map((branch) => [branch.id, branch]));
  const productsById = new Map(result.products.map((product) => [product.id, product]));
  const allowedBranchSet = user.accountType === "WORKER" ? new Set(user.branchIds ?? []) : null;
  const scopedPurchases = allowedBranchSet
    ? (result?.purchases ?? []).filter((p) => Boolean(p.branchId && allowedBranchSet.has(p.branchId)))
    : (result?.purchases ?? []);
  const filteredPurchases = period === "all"
    ? scopedPurchases
    : scopedPurchases.filter((p) => p.createdAtLocal >= periodStart);

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      <ScreenHeader title="Stock" backHref="/products" />
      <StockWorkspaceTabs selected="restocks" />

      {result.purchases.length > 0 && (
        <div className="mb-3 flex flex-col gap-2.5">
          <FilterDropdownBar
            filters={[
              {
                id: "period",
                label: "Date Range",
                options: [
                  { value: "week", label: "This week" },
                  { value: "month", label: "This month" },
                  { value: "all", label: "All time" },
                ],
                selectedValue: period,
                onChange: (key) => {
                  setPeriod(key as RestockPeriod);
                  setVisibleLimit(50);
                },
                renderTriggerLabel: (val) => {
                  if (val === "week") return "This week";
                  if (val === "month") return "This month";
                  return "All Time";
                },
              },
            ]}
            ariaLabel="Filter restock period"
          />
        </div>
      )}

      <div className="split-list-detail" data-split-workspace="">
        <div className="split-list-pane min-w-0">
          {result.purchases.length === 0 ? (
            <EmptyState
              scene="shelf"
              title="No deliveries recorded"
              description="Receive stock from a supplier so what's on the shelf matches the app."
            />
          ) : filteredPurchases.length === 0 ? (
            <EmptyState
              scene="shelf"
              title="No deliveries in this period"
              description="View all dates to see earlier deliveries."
              action={{ label: "Show all dates", onClick: () => setPeriod("all") }}
            />
          ) : (
            <>
              <ul className="flex flex-col gap-2 pb-20 md:pb-4">
                {filteredPurchases.slice(0, visibleLimit).map((purchase) => {
                  const supplier = purchase.supplierId ? suppliersById.get(purchase.supplierId) : undefined;
                  const itemCount = purchase.items.reduce((sum, i) => sum + i.quantity, 0);
                  const total = purchase.items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0);
                  const isSelected = (selectedPurchaseId ?? filteredPurchases[0]?.id) === purchase.id;
                  return (
                    <li
                      key={purchase.id}
                      onClickCapture={(event) => {
                        if (typeof window === "undefined" || window.innerWidth < 840) return;
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        setSelectedPurchaseId(purchase.id);
                        const url = new URL(window.location.href);
                        url.searchParams.set("selected", purchase.id);
                        window.history.replaceState(null, "", url.toString());
                      }}
                    >
                      <RippleLink
                        href={`/purchases/${purchase.id}`}
                        className={`block rounded-xl bg-surface-container-low px-4 py-3 hover:bg-surface-container transition-colors ${isSelected ? "md:bg-surface-container-high md:ring-2 md:ring-brand-accent/40" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="truncate text-[length:var(--font-size-body)] font-medium text-on-surface">
                            {supplier?.name ?? "Unknown supplier"}
                          </p>
                          <p className="shrink-0 font-number text-[length:var(--font-size-body)] font-medium tabular-nums text-on-surface">
                            {formatCurrency(total)}
                          </p>
                        </div>
                        <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                          {itemCount} item{itemCount === 1 ? "" : "s"} ·{" "}
                          {new Date(purchase.createdAtLocal).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                        </p>
                      </RippleLink>
                    </li>
                  );
                })}
              </ul>
              {filteredPurchases.length > visibleLimit && (
                <div ref={loadMoreRef} className="py-4 text-center text-sm text-on-surface-muted">
                  Loading more...
                </div>
              )}
            </>
          )}
        </div>

        {isSplitView && (() => {
          const activePurchase = filteredPurchases.find((p) => p.id === selectedPurchaseId) ?? filteredPurchases[0] ?? null;
          return (
            <aside aria-label="Selected delivery details" className="split-detail-pane gap-4 rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1">
              {!activePurchase ? (
                <div className="my-auto flex flex-col items-center justify-center py-12 text-center">
                  <p className="text-sm font-medium text-on-surface-muted">
                    {result.purchases.length === 0 ? "Deliveries you record appear here." : "Select a delivery to inspect items."}
                  </p>
                  {canAdd && (
                    <RippleLink
                      href="/purchases/new"
                      className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast hover:brightness-105"
                    >
                      <Truck size={15} aria-hidden />
                      <span>Receive delivery</span>
                    </RippleLink>
                  )}
                </div>
              ) : (() => {
                const supplier = activePurchase.supplierId ? suppliersById.get(activePurchase.supplierId) : undefined;
                const branch = activePurchase.branchId ? branchesById.get(activePurchase.branchId) : undefined;
                const totalCost = activePurchase.items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
                return (
                  <>
                    <div className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-on-surface-muted">
                          {new Date(activePurchase.createdAtLocal).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                        </p>
                        <h2 className="mt-0.5 truncate text-lg font-bold text-on-surface">
                          {supplier?.name ?? "Unknown supplier"}
                        </h2>
                        {branch && <p className="text-xs text-on-surface-muted">{branch.name}</p>}
                      </div>
                      <p className="shrink-0 font-number text-2xl font-bold tabular-nums text-on-surface">
                        {formatCurrency(totalCost)}
                      </p>
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                        Items received
                      </h3>
                      <ul className="divide-y divide-outline-variant/30 overflow-hidden rounded-[var(--radius-card)] bg-surface">
                        {activePurchase.items.map((item, idx) => {
                          const product = productsById.get(item.productId);
                          return (
                            <li key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                              <div className="min-w-0">
                                <p className="truncate font-medium text-on-surface">{product?.name ?? "Unknown product"}</p>
                                <p className="font-number text-xs tabular-nums text-on-surface-muted">
                                  {item.quantity} {product?.unitLabel ?? "piece"} × {formatCurrency(item.unitCost)}
                                </p>
                              </div>
                              <span className="shrink-0 font-number font-semibold tabular-nums text-on-surface">
                                {formatCurrency(item.quantity * item.unitCost)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </>
                );
              })()}
            </aside>
          );
        })()}
      </div>

      {canAdd && (
        <FAB href="/purchases/new" label="Receive delivery" id="purchases-add-fab" size="md">
          <Truck size={22} aria-hidden />
        </FAB>
      )}
    </div>
  );
}

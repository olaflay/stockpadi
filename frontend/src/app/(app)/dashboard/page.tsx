"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import {
  Wallet,
  PackagePlus,
  Plus,
  CalendarCheck,
  Receipt,
  ClipboardCheck,
} from "lucide-react";
import { db } from "@/lib/db";
import { tenantArray, tenantGet } from "@/lib/local-tenant";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { formatCurrency } from "@/lib/format";
import { DashboardSalesCard } from "@/features/dashboard/DashboardSalesCard";
import { useDashboardMetrics } from "@/features/dashboard/use-dashboard-metrics";
import { getAllCustomerCreditBalances } from "@/features/customers/credit";
import { SelectInput } from "@/components/ui/SelectInput";
import { RippleButton } from "@/components/ui/Ripple";
import { RippleLink } from "@/components/ui/Ripple";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { EmailVerificationBanner } from "@/features/auth/EmailVerificationBanner";
import { AddExpenseSheet } from "@/features/expenses/components/AddExpenseSheet";
import { DashboardMiniArt } from "@/features/dashboard/DashboardMiniArt";
import { getBrandingConfig } from "@/config/branding";

/**
 * Compact One UI metric tile with a small, data-lite vector illustration.
 */
function KpiCard({
  label,
  value,
  sub,
  art,
  valueClassName = "text-on-surface",
  href,
}: {
  label: string;
  value: string;
  sub: string;
  art: "cash" | "box" | "people" | "warning";
  valueClassName?: string;
  href?: string;
}) {
  const content = (
    <div className="relative flex min-w-0 w-full flex-col items-start pb-[var(--dashboard-kpi-pad-bottom)]">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold leading-tight text-on-surface">{label}</p>
        <p className={`mt-1 wrap-anywhere font-number text-[clamp(15px,4.2vw,18px)] font-bold leading-snug tracking-tight tabular-nums ${valueClassName}`}>
          {value}
        </p>
        <p className="mt-0.5 truncate text-xs leading-tight text-on-surface-muted">{sub}</p>
      </div>
      <DashboardMiniArt kind={art} className="absolute bottom-0 right-0 h-[var(--dashboard-kpi-art-h)] w-[var(--dashboard-kpi-art-w)]" />
    </div>
  );

  const className = "flex min-h-[clamp(7rem,6rem+3vw,8.75rem)] min-w-0 items-start rounded-[var(--radius-card)] bg-dashboard-card p-3 text-left shadow-elevation-1 transition-colors hover:bg-surface-container sm:p-3.5";

  if (href) {
    return (
      <RippleLink href={href} className={className}>
        {content}
      </RippleLink>
    );
  }

  return <div className={className}>{content}</div>;
}

export default function DashboardPage() {
  const router = useRouter();
  const user = useCurrentUser();
  const [branchId, setBranchId] = useState<string | null>(null);
  const [isViewingPastDay, setIsViewingPastDay] = useState(false);
  const [isExpenseSheetOpen, setIsExpenseSheetOpen] = useState(false);
  const branches = useCachedLiveQuery("dashboard-branches", "all", () => tenantArray(db.branches), [], user.businessId) ?? [];
  const accessibleBranches = branches.filter(
    (branch) => branch.isActive !== false && (user.accountType !== "WORKER" || user.branchIds?.includes(branch.id)),
  );
  const selectedBranch = accessibleBranches.find((branch) => branch.id === branchId) ?? null;
  const effectiveBranchId =
    selectedBranch?.id ?? (user.accountType === "WORKER" && accessibleBranches.length === 1 ? accessibleBranches[0].id : null);
  const businessProfile = useCachedLiveQuery("dashboard-profile", "active", () => getActiveBusinessProfile(), [], user.businessId);
  const dashboardTitle = selectedBranch?.name?.trim()
    || (user.accountType === "WORKER" && accessibleBranches.length === 1 ? accessibleBranches[0].name?.trim() : "")
    || businessProfile?.name?.trim()
    || getBrandingConfig().businessName;
  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent("dashboard-branch-change", { detail: null }));
  }, []);
  
  // Scoped permissions:
  // - Cashiers/workers with VIEW_OWN_SALES see their own sales total for the day
  // - Full store finances (net cash flow, inventory valuation) are owner/admin only
  // - Customer credit is visible to users with VIEW_CUSTOMERS
  const canSeeStoreMoney = user.accountType !== "WORKER";
  const canSeeOwnSales = hasCapability(user, "VIEW_OWN_SALES");
  const canSeeCustomers = hasCapability(user, "VIEW_CUSTOMERS");
  const allowedBranchIds = user.accountType === "WORKER" ? (user.branchIds ?? []) : null;
  const viewerId = user.accountType === "WORKER" ? user.id : null;
  const metrics = useDashboardMetrics(effectiveBranchId, viewerId, allowedBranchIds);

  const quickActions = [
    hasCapability(user, "POS_SELL") && {
      key: "sell",
      label: "Sell",
      href: "/pos",
      icon: Receipt,
      isPrimary: true,
    },
    hasCapability(user, "MANAGE_PRODUCTS") && {
      key: "add-product",
      label: "New item",
      href: "/products/new",
      icon: Plus,
    },
    hasCapability(user, "RECEIVE_STOCK") && {
      key: "restock",
      label: "Restock",
      href: "/purchases/new",
      icon: PackagePlus,
    },
    hasCapability(user, "MANAGE_EXPENSES") && {
      key: "expense",
      label: "Expense",
      onClick: () => setIsExpenseSheetOpen(true),
      icon: Wallet,
    },
    hasCapability(user, "SUBMIT_STOCK_COUNT") && !hasCapability(user, "MANAGE_PRODUCTS") && {
      key: "stock-count",
      label: "Audit",
      href: "/stock-count",
      icon: ClipboardCheck,
    },
  ].filter(Boolean) as Array<{
    key: string;
    label: string;
    icon: typeof Receipt;
    href?: string;
    onClick?: () => void;
    isPrimary?: boolean;
  }>;

  // Live debtor balances and count
  const customersOwingData = useCachedLiveQuery(
    "dashboard-customers-owing",
    canSeeCustomers ? "enabled" : "disabled",
    async () => {
      if (!canSeeCustomers) return { totalOwed: 0, debtorCount: 0 };
      const balances = await getAllCustomerCreditBalances();
      let total = 0;
      let count = 0;
      for (const b of balances.values()) {
        if (b > 0) {
          total += b;
          count++;
        }
      }
      return { totalOwed: total, debtorCount: count };
    },
    [canSeeCustomers],
    user.businessId,
  ) ?? { totalOwed: 0, debtorCount: 0 };

  // Live query for email verification status
  const localUser = useCachedLiveQuery(
    "dashboard-local-user",
    user.id,
    () => tenantGet<import("@/lib/db").LocalUser>(db.localUsers, user.id),
    [user.id],
    user.businessId,
  );
  const showVerificationBanner =
    user.accountType === "BUSINESS_OWNER" && localUser !== undefined && !localUser?.emailVerified;

  const [animateInitialReveal] = useState(() => metrics === undefined);

  const netCashFlow = metrics
    ? (metrics.todaysCashSalesTotal - metrics.todaysExpensesTotal - metrics.todaysPurchasesTotal + metrics.todaysCreditCollected)
    : 0;

  if (metrics === undefined) {
    const isWorker = user.accountType === "WORKER";
    const expectedKpiCount = isWorker ? (canSeeCustomers ? 2 : 1) : 4;
    return (
      <div data-dashboard-canvas="" className="financial-surfaces pb-6 sm:pb-8">
        <ScreenHeader title={dashboardTitle} hideBack={true} />

        <div data-dashboard-split="" className="dashboard-layout-grid">
          <div className="dashboard-main-pane flex flex-col gap-3">
            {/* Hero Focus Card Placeholder */}
            <div className="rounded-[var(--radius-focus-block)] p-4 sm:p-5 flex flex-col justify-between h-36 sm:h-40 bg-dashboard-card shadow-elevation-1">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-28 rounded" />
                <Skeleton className="h-7 w-24 rounded-full" />
              </div>
              <Skeleton className="h-9 w-44 rounded-lg my-1" />
              <div className="flex items-center justify-between">
                <Skeleton className="h-3.5 w-32 rounded" />
              </div>
            </div>

            {/* 2x2 KPI Grid Placeholder */}
            <div className={`grid gap-2.5 sm:gap-3 ${expectedKpiCount === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
              {Array.from({ length: expectedKpiCount }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 sm:h-32 rounded-[var(--radius-card)] p-3 bg-dashboard-card shadow-elevation-1 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-3.5 w-16 rounded" />
                  </div>
                  <Skeleton className="h-6 w-24 rounded-md" />
                  <Skeleton className="h-3 w-14 rounded" />
                </div>
              ))}
            </div>
          </div>

          <aside aria-hidden className="dashboard-side-pane flex flex-col gap-3">
            <div className="grid grid-cols-4 xl:grid-cols-2 gap-1.5 rounded-[calc(var(--radius-action)+0.25rem)] bg-dashboard-card p-1.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-16 sm:h-18 rounded-[var(--radius-action)]" />
              ))}
            </div>
            <Skeleton className="h-20 w-full rounded-2xl" />
          </aside>
        </div>
      </div>
    );
  }

  if (metrics.error) {
    return (
      <div data-dashboard-canvas="">
        <ScreenHeader title={dashboardTitle} hideBack={true} />
        <ErrorState
          message="Couldn't load your home data from this device."
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }

  if (!metrics.hasAnyProducts) {
    return (
      <div data-dashboard-canvas="" className="flex flex-col flex-1 h-full min-h-0 justify-between">
        <ScreenHeader title={dashboardTitle} hideBack={true} />
        <EmptyState
          scene="shop"
          title="Let's get your shop set up"
          description="Add your first product and this screen fills in with your sales and stock numbers."
          action={{
            label: "Add a product",
            onClick: () => router.push(hasCapability(user, "MANAGE_PRODUCTS") ? "/products/new" : "/products"),
          }}
        />
      </div>
    );
  }

  return (
    <div data-dashboard-canvas="" className={`financial-surfaces pb-6 sm:pb-8 ${animateInitialReveal ? "animate-content-reveal" : ""}`}>
      <ScreenHeader title={dashboardTitle} hideBack={true} />

      {/* Email verification banner — shown only to owner until email confirmed */}
      {showVerificationBanner && (
        <div className="mb-4">
          <EmailVerificationBanner userId={user.id} />
        </div>
      )}

      {/* Branch selector if multi-branch */}
      {accessibleBranches.length > 1 && (
        <div className="mb-4">
          <SelectInput
            value={effectiveBranchId ?? "all"}
            onChange={(event) => {
              const nextBranchId = event.target.value === "all" ? null : event.target.value;
              setBranchId(nextBranchId);
              window.dispatchEvent(new CustomEvent("dashboard-branch-change", { detail: nextBranchId }));
            }}
          >
            <option value="all">{user.accountType === "WORKER" ? "My branches" : "All branches (consolidated)"}</option>
            {accessibleBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectInput>
        </div>
      )}

      {(() => {
        const canCloseDay = hasCapability(user, "SUBMIT_RECONCILIATION");
        const hasSidePane = quickActions.length > 0 || metrics.expiringCount > 0 || canCloseDay;
        return (
          <div
            data-dashboard-split={hasSidePane ? "" : undefined}
            className={hasSidePane ? "dashboard-layout-grid" : "mx-auto flex w-full max-w-3xl flex-col"}
          >
            <div className="dashboard-main-pane flex flex-col">
              {canSeeOwnSales && (
                <div className="order-1">
                  <DashboardSalesCard
                    branchId={branchId}
                    viewerId={viewerId}
                    branchIds={user.branchIds}
                    canSell={hasCapability(user, "POS_SELL")}
                    onDayChange={(_, isToday) => setIsViewingPastDay(!isToday)}
                  />
                </div>
              )}

              {/* SECONDARY METRICS: 2x2 Grid */}
              <div className="order-3 grid grid-cols-2 gap-2.5 sm:gap-3">
                {canSeeStoreMoney && (
                  <KpiCard
                    label="Net cash"
                    art="cash"
                    value={formatCurrency(netCashFlow)}
                    sub={isViewingPastDay ? "Today · after expenses" : "After expenses"}
                    valueClassName={netCashFlow >= 0 ? "text-success" : "text-danger"}
                    href="/reports"
                  />
                )}

                {canSeeStoreMoney && (
                  <KpiCard
                    label="Inventory"
                    art="box"
                    value={formatCurrency(metrics.inventoryValue)}
                    sub={`${isViewingPastDay ? "Now · " : ""}${metrics.stockedProductCount} ${metrics.stockedProductCount === 1 ? "product" : "products"}`}
                    href="/products"
                  />
                )}

                {canSeeCustomers && (
                  <KpiCard
                    label="Owed to you"
                    art="people"
                    value={customersOwingData !== undefined ? formatCurrency(customersOwingData.totalOwed) : "…"}
                    sub={`${isViewingPastDay ? "Now · " : ""}${customersOwingData?.debtorCount ? `${customersOwingData.debtorCount} ${customersOwingData.debtorCount === 1 ? "debtor" : "debtors"}` : "Cleared"}`}
                    valueClassName={customersOwingData && customersOwingData.totalOwed > 0 ? "text-credit" : "text-on-surface"}
                    href="/contacts?filter=debtors"
                  />
                )}

                <KpiCard
                  label="Low stock"
                  art="warning"
                  value={String(metrics.lowStockCount)}
                  sub={`${isViewingPastDay ? "Now · " : ""}${metrics.lowStockCount > 0 ? `${metrics.lowStockCount} ${metrics.lowStockCount === 1 ? "item" : "items"} low` : "All healthy"}`}
                  valueClassName={metrics.lowStockCount > 0 ? "text-warning" : "text-on-surface"}
                  href="/products?filter=low-stock"
                />
              </div>

              {/* QUICK SELL / TOP SELLERS: Compact product rows with 1-tap + Sell */}
              {hasCapability(user, "POS_SELL") && metrics.topProducts.length > 0 && (
                <section className="order-5 mt-6">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-lg font-bold text-on-surface">
                      Quick sell
                    </h2>
                    <RippleLink href="/products" className="text-xs font-semibold text-brand-accent hover:underline">
                      All products
                    </RippleLink>
                  </div>
                  <div className="flex flex-col gap-2">
                    {metrics.topProducts.map((p) => (
                      <div
                        key={p.id}
                        className="flex min-h-[var(--touch-target-min)] w-full flex-wrap items-center justify-between gap-2 rounded-2xl bg-dashboard-card px-4 py-2.5 text-left shadow-elevation-1"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[length:var(--font-size-body)] font-semibold text-on-surface">{p.name}</p>
                          <p className="text-[length:var(--font-size-caption)] text-on-surface-muted mt-0.5">
                            {formatCurrency(p.sellPrice)}
                          </p>
                        </div>
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${p.currentStock <= 5 ? "bg-warning-container text-on-warning-container" : "bg-success-container text-on-success-container"}`}>
                          {p.currentStock} in stock
                        </span>
                        <RippleLink
                          href={`/pos?add=${p.id}`}
                          className="relative flex h-8 items-center gap-1 rounded-full bg-brand-container px-3 text-xs font-semibold text-on-brand-container hover:brightness-95 active:scale-95 transition-all before:absolute before:-inset-2 before:content-['']"
                          aria-label={`Sell ${p.name}`}
                        >
                          <span>+ Sell</span>
                        </RippleLink>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* TABLET & DESKTOP: Payment breakdown + Recent sales today (hidden on narrow phones to keep mobile lean) */}
              {(metrics.todaysSalesTotal > 0 || metrics.recentSales.length > 0) && (
                <section className="order-6 mt-6 hidden gap-3 md:grid md:grid-cols-2 lg:gap-4">
                  {metrics.todaysSalesTotal > 0 && (() => {
                    const total = Math.max(1, metrics.todaysSalesTotal);
                    const channels = [
                      { label: "Cash", amount: metrics.todaysCashSalesTotal, color: "bg-success" },
                      { label: "Transfer", amount: metrics.todaysTransferSalesTotal, color: "bg-info" },
                      { label: "POS", amount: metrics.todaysPosSalesTotal, color: "bg-terminal" },
                      { label: "Credit", amount: metrics.todaysCreditSalesTotal, color: "bg-credit" },
                    ].filter((c) => c.amount > 0);
                    return (
                      <div className="flex flex-col gap-3 rounded-2xl bg-dashboard-card p-4 shadow-elevation-1">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-sm font-bold text-on-surface">Payments today</h2>
                          <RippleLink href="/reports" className="text-xs font-semibold text-brand-accent hover:underline">
                            Reports
                          </RippleLink>
                        </div>
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-container-high" aria-hidden>
                          {channels.map((c) => (
                            <span
                              key={c.label}
                              className={c.color}
                              style={{ width: `${Math.max(4, (c.amount / total) * 100)}%` }}
                            />
                          ))}
                        </div>
                        <dl className="grid grid-cols-2 gap-2.5">
                          {channels.map((c) => (
                            <div key={c.label} className="flex flex-col">
                              <dt className="flex items-center gap-1.5 text-xs text-on-surface-muted">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${c.color}`} aria-hidden />
                                {c.label}
                              </dt>
                              <dd className="font-number text-sm font-bold tabular-nums text-on-surface">
                                {formatCurrency(c.amount)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    );
                  })()}

                  {metrics.recentSales.length > 0 && (
                    <div className="flex flex-col gap-2 rounded-2xl bg-dashboard-card p-4 shadow-elevation-1">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-bold text-on-surface">Recent sales</h2>
                        <RippleLink href="/sales" className="text-xs font-semibold text-brand-accent hover:underline">
                          All sales
                        </RippleLink>
                      </div>
                      <ul className="divide-y divide-outline-variant/25">
                        {metrics.recentSales.map((sale) => (
                          <li key={sale.id}>
                            <RippleLink
                              href={`/sales/${sale.id}`}
                              className="flex min-h-10 items-center justify-between gap-2 py-1.5 text-xs transition-colors hover:text-brand-accent"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-on-surface">
                                  {sale.itemCount} {sale.itemCount === 1 ? "item" : "items"}
                                </p>
                                <p className="text-[11px] text-on-surface-muted">
                                  {new Date(sale.createdAtLocal).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {sale.method}
                                </p>
                              </div>
                              <span className="shrink-0 font-number text-sm font-bold tabular-nums text-on-surface">
                                {formatCurrency(sale.total)}
                              </span>
                            </RippleLink>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}
            </div>

            {hasSidePane && (
              <aside aria-label="Quick actions and alerts" className="dashboard-side-pane flex flex-col">
                {/* Quick actions stay in the thumb zone on phones and move to the right supporting pane on laptops. */}
                {quickActions.length > 0 && (
                  <section aria-labelledby="dashboard-actions-title" className="order-2 mb-4">
                    <h2 id="dashboard-actions-title" className="mb-2 text-[length:var(--font-size-title)] font-bold text-on-surface">Quick actions</h2>
                    <div className="dashboard-quick-actions-grid flex items-stretch gap-1 rounded-[calc(var(--radius-action)+0.25rem)] bg-dashboard-card p-1">
                      {quickActions.map((action) => {
                        const Icon = action.icon;

                        const contents = (
                          <>
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] ${action.isPrimary ? "bg-brand-accent text-brand-accent-contrast" : action.key === "expense" ? "bg-tertiary-container text-on-tertiary-container" : "bg-secondary-container text-on-secondary-container"}`}>
                              <Icon size={19} strokeWidth={2.2} aria-hidden />
                            </span>
                            <span className={`min-w-0 w-full truncate text-center text-[length:var(--font-size-caption)] font-semibold ${action.isPrimary ? "text-brand-accent" : "text-on-surface"}`}>
                              {action.label}
                            </span>
                          </>
                        );
                        if ("href" in action && action.href) {
                          return (
                            <RippleLink
                              key={action.key}
                              href={action.href}
                              className="group flex flex-1 min-h-[var(--touch-target-min)] min-w-0 flex-col items-center gap-1 rounded-[var(--radius-action)] bg-dashboard-action px-1.5 py-2 active:scale-[0.98] transition-transform sm:px-3"
                            >
                              {contents}
                            </RippleLink>
                          );
                        }
                        return (
                          <RippleButton
                            key={action.key}
                            type="button"
                            onClick={action.onClick}
                            className="group flex flex-1 min-h-[var(--touch-target-min)] min-w-0 flex-col items-center gap-1 rounded-[var(--radius-action)] bg-dashboard-action px-1.5 py-2 text-left active:scale-[0.98] transition-transform sm:px-3"
                          >
                            {contents}
                          </RippleButton>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Expiring Products Alert */}
                {metrics.expiringCount > 0 && (
                  <RippleLink
                    href="/products?filter=expiring"
                    className="order-4 mt-3.5 flex w-full items-center justify-between gap-3 rounded-[var(--radius-card)] bg-danger-container text-on-danger-container px-4 py-3 text-left transition-all hover:brightness-95"
                  >
                    <span className="text-[length:var(--font-size-body)] font-medium">
                      {metrics.expiringCount} {metrics.expiringCount === 1 ? "product" : "products"} expired or expiring soon
                    </span>
                  </RippleLink>
                )}

                {/* DESKTOP: Actionable low-stock restock list in the supporting pane */}
                {metrics.lowStockPreview.length > 0 && (
                  <section className="order-5 mt-4 hidden rounded-2xl bg-dashboard-card p-4 shadow-elevation-1 xl:flex xl:flex-col xl:gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-on-surface">Needs restock</h2>
                      <RippleLink href="/purchases/new" className="text-xs font-semibold text-brand-accent hover:underline">
                        Restock
                      </RippleLink>
                    </div>
                    <ul className="divide-y divide-outline-variant/25">
                      {metrics.lowStockPreview.map((item) => (
                        <li key={item.id}>
                          <RippleLink
                            href={`/products/${item.id}`}
                            className="flex min-h-10 items-center justify-between gap-2 py-1.5 text-xs"
                          >
                            <span className="min-w-0 truncate font-medium text-on-surface">{item.name}</span>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 font-number text-[11px] font-semibold tabular-nums ${item.currentStock <= 0 ? "bg-danger-container text-on-danger-container" : "bg-warning-container text-on-warning-container"}`}>
                              {item.currentStock <= 0 ? "Out" : `${item.currentStock} left`}
                            </span>
                          </RippleLink>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* END-OF-DAY OPERATIONS: Close Day distinctly placed here */}
                {canCloseDay && (
                  <section className="order-6 mt-6">
                    <RippleLink
                      href="/close-day"
                      className="dashboard-close-day-card flex items-center justify-between gap-3 rounded-2xl bg-dashboard-card p-4 hover:bg-surface-container transition-colors active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-container text-on-brand-container">
                          <CalendarCheck size={20} aria-hidden />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-on-surface truncate">Close today&apos;s register</p>
                          <p className="text-xs text-on-surface-muted truncate">Check the day&apos;s cash against sales</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-brand-accent hover:underline flex items-center gap-1">
                        Close day →
                      </span>
                    </RippleLink>
                  </section>
                )}
              </aside>
            )}
          </div>
        );
      })()}

      {hasCapability(user, "MANAGE_EXPENSES") && (
        <AddExpenseSheet
          isOpen={isExpenseSheetOpen}
          onClose={() => setIsExpenseSheetOpen(false)}
        />
      )}
    </div>
  );
}

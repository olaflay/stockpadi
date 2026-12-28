"use client";

import { EmptyState } from "@/components/ui/EmptyState";
import { useState } from "react";
import {
  Wallet,
  Truck,
  TrendingUp,
  TrendingDown,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Calendar,
  BarChart2,
  Receipt,
  ArrowRight,
} from "lucide-react";
import { RippleLink } from "@/components/ui/Ripple";
import { ReportIllustration } from "./ReportIllustration";
import { PerformancePill } from "@/components/ui/PerformancePill";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FilterDropdownBar } from "@/components/ui/FilterDropdownBar";
import { localDateKey, localDayBounds } from "@/lib/date";
import { formatCurrency } from "@/lib/format";
import { PERIOD_LABELS, type Period, type DayOfWeekStat } from "@/features/reports/use-reports-data";
import { computeHistoricalProfitMetrics } from "@/features/reports/compute-profit";

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  transfer: "Transfer",
  pos_terminal: "POS",
  credit: "Credit",
};

function parseLocalIsoDay(iso: string): Date {
  return localDayBounds(iso)?.date ?? new Date(`${iso}T12:00:00`);
}
import type { Sale } from "@/types/sale";
import type { Expense } from "@/types/expense";
import type { Purchase } from "@/types/purchase";
import type { Product } from "@/types/product";
import type { SaleRefund } from "@/types/sale-refund";


export function ReportsBody({
  period,
  onSelectPeriod,
  customRange,
  onSelectCustomRange,
  dayOfWeekStats = [],
  periodSales,
  periodExpenses,
  periodExpensesTotal,
  periodPurchases,
  periodPurchasesTotal,
  periodRefunds,
  bestSellers,
  lowStockProducts,
  periodNetProfit,
  profitMetrics,
  periodNetCashFlow,
  stockCostValue = 0,
  stockRetailValue = 0,
  stockByProduct,
}: {
  period: Period;
  onSelectPeriod: (period: Period) => void;
  customRange?: { start: string; end: string };
  onSelectCustomRange?: (range: { start: string; end: string } | undefined) => void;
  dayOfWeekStats?: DayOfWeekStat[];
  periodSales: Sale[];
  periodExpenses: Expense[];
  periodExpensesTotal: number;
  periodPurchases: Purchase[];
  periodPurchasesTotal: number;
  periodRefunds: SaleRefund[];
  bestSellers: { product: Product | undefined; quantity: number }[];
  lowStockProducts: Product[];
  periodNetProfit: number | null;
  profitMetrics: { cogs: number | null; costStatus: "exact" | "reconstructed" | "unavailable"; unavailableCostLines: number };
  periodNetCashFlow: number;
  stockCostValue?: number;
  stockRetailValue?: number;
  stockByProduct?: Map<string, number>;
}) {
  const [activeTab, setActiveTab] = useState<"overview" | "sales" | "inventory">("overview");
  const [showProfitBreakdown, setShowProfitBreakdown] = useState(false);
  const [showCashFlowBreakdown, setShowCashFlowBreakdown] = useState(false);
  const [selectedDayTab, setSelectedDayTab] = useState<string | null>(null);
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());

  // Macro metrics
  const validSales = periodSales.filter((s) => !s.voidedAt);
  const totalRevenue = validSales.reduce((sum, s) => sum + s.total, 0) - periodRefunds.reduce((sum, refund) => sum + refund.totalRefunded, 0);
  const totalExpenses = periodExpensesTotal;
  const totalRestocks = periodPurchasesTotal;
  const totalCogs = profitMetrics.cogs;
  const averageSaleValue = validSales.length > 0 ? Math.round(totalRevenue / validSales.length) : 0;
  const todayIso = localDateKey();

  // Real cash received from sales (excluding unpaid credit)
  const cashRefunds = periodRefunds.reduce((sum, refund) => sum + refund.payments
    .filter((payment) => payment.method !== "credit")
    .reduce((paymentSum, payment) => paymentSum + payment.amount, 0), 0);
  const cashReceivedFromSales = periodSales.reduce((sum, s) => {
    if (s.voidedAt) return sum;
    return (
      sum +
      (s.payments ?? [])
        .filter((p) => p.method !== "credit")
        .reduce((pSum, p) => pSum + p.amount, 0)
    );
  }, 0) - cashRefunds;

  // Credit sales ("Money outside")
  const creditRefunds = periodRefunds.reduce((sum, refund) => sum + refund.payments
    .filter((payment) => payment.method === "credit")
    .reduce((paymentSum, payment) => paymentSum + payment.amount, 0), 0);
  const totalCreditSales = periodSales.reduce((sum, s) => {
    if (s.voidedAt) return sum;
    return (
      sum +
      (s.payments ?? [])
        .filter((p) => p.method === "credit")
        .reduce((pSum, p) => pSum + p.amount, 0)
    );
  }, 0) - creditRefunds;

  const paymentTotals = new Map<string, number>([
    ["cash", 0],
    ["transfer", 0],
    ["pos_terminal", 0],
    ["credit", 0],
  ]);
  for (const s of validSales) {
    for (const p of s.payments ?? []) {
      const key = p.method in PAYMENT_METHOD_LABELS ? p.method : "cash";
      paymentTotals.set(key, (paymentTotals.get(key) ?? 0) + p.amount);
    }
  }
  for (const r of periodRefunds) {
    for (const p of r.payments ?? []) {
      const key = p.method in PAYMENT_METHOD_LABELS ? p.method : "cash";
      paymentTotals.set(key, Math.max(0, (paymentTotals.get(key) ?? 0) - p.amount));
    }
  }
  const paymentMix = [
    { key: "cash", label: "Cash", amount: paymentTotals.get("cash") ?? 0, barClass: "bg-brand-accent" },
    { key: "transfer", label: "Transfer", amount: paymentTotals.get("transfer") ?? 0, barClass: "bg-secondary" },
    { key: "pos_terminal", label: "POS", amount: paymentTotals.get("pos_terminal") ?? 0, barClass: "bg-info" },
    { key: "credit", label: "Credit", amount: paymentTotals.get("credit") ?? 0, barClass: "bg-credit" },
  ];
  const paymentMixSum = paymentMix.reduce((sum, entry) => sum + entry.amount, 0);

  const attentionItems = [
    profitMetrics.unavailableCostLines > 0
      ? {
          label: "Profit needs cost history",
          detail: `${profitMetrics.unavailableCostLines} sale line${profitMetrics.unavailableCostLines === 1 ? "" : "s"} have no recorded cost. Changing product costs cannot repair historical profit.`,
          href: "/sales",
          action: "View sales history",
          tone: "warning" as const,
        }
      : null,
    lowStockProducts.length > 0
      ? {
          label: `${lowStockProducts.length} item${lowStockProducts.length === 1 ? "" : "s"} running low`,
          detail: "Restock before these items interrupt sales.",
          href: "/purchases",
          action: "Restock items",
          tone: "danger" as const,
        }
      : null,
    totalCreditSales > 0
      ? {
          label: `${formatCurrency(totalCreditSales)} sold on credit`,
          detail: "Some may already be repaid. Check customer balances for amounts still owed.",
          href: "/contacts?tab=debtors",
          action: "Review debtors",
          tone: "credit" as const,
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  const maxDayRevenue = Math.max(1, ...dayOfWeekStats.map((d) => d.total));
  const peakDay = dayOfWeekStats.find((d) => d.total > 0 && d.total === maxDayRevenue);

  // Group sales & expenses by date (YYYY-MM-DD)
  const dayMap = new Map<
    string,
    {
      dateIso: string;
      dayName: string;
      dayShort: string;
      sales: Sale[];
      expenses: Expense[];
      purchases: Purchase[];
      refunds: SaleRefund[];
    }
  >();

  for (const s of periodSales) {
    if (s.voidedAt) continue;
    const iso = (s.createdAtLocal || s.createdAt).slice(0, 10);
    if (!dayMap.has(iso)) {
      const d = parseLocalIsoDay(iso);
      const dayName = d.toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "short",
      });
      const dayShort = d.toLocaleDateString("en-GB", { weekday: "short" });
      dayMap.set(iso, { dateIso: iso, dayName, dayShort, sales: [], expenses: [], purchases: [], refunds: [] });
    }
    dayMap.get(iso)!.sales.push(s);
  }

  for (const e of periodExpenses) {
    const iso = e.createdAtLocal.slice(0, 10);
    if (!dayMap.has(iso)) {
      const d = parseLocalIsoDay(iso);
      const dayName = d.toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "short",
      });
      const dayShort = d.toLocaleDateString("en-GB", { weekday: "short" });
      dayMap.set(iso, { dateIso: iso, dayName, dayShort, sales: [], expenses: [], purchases: [], refunds: [] });
    }
    dayMap.get(iso)!.expenses.push(e);
  }

  for (const p of periodPurchases) {
    const iso = (p.createdAtLocal || p.createdAt).slice(0, 10);
    if (dayMap.has(iso)) {
      dayMap.get(iso)!.purchases.push(p);
    }
  }

  for (const refund of periodRefunds) {
    const iso = (refund.createdAtLocal || refund.createdAt).slice(0, 10);
    if (!dayMap.has(iso)) {
      const d = parseLocalIsoDay(iso);
      const dayName = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
      const dayShort = d.toLocaleDateString("en-GB", { weekday: "short" });
      dayMap.set(iso, { dateIso: iso, dayName, dayShort, sales: [], expenses: [], purchases: [], refunds: [] });
    }
    dayMap.get(iso)!.refunds.push(refund);
  }

  const dailySummaries = Array.from(dayMap.values())
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
    .map((entry) => {
      const totalSales = entry.sales.reduce((sum, s) => sum + s.total, 0) - entry.refunds.reduce((sum, refund) => sum + refund.totalRefunded, 0);
      const expensesTotal = entry.expenses.reduce((sum, e) => sum + e.amount, 0);
      const purchasesTotal = entry.purchases.reduce(
        (sum, p) => sum + (p.items?.reduce((iSum, i) => iSum + i.quantity * i.unitCost, 0) || 0),
        0
      );
      const cashReceived = entry.sales.reduce((sum, s) => {
        const nonCredit = (s.payments ?? [])
          .filter((p) => p.method !== "credit")
          .reduce((pSum, p) => pSum + p.amount, 0);
        return sum + nonCredit;
      }, 0) - entry.refunds.reduce((sum, refund) => sum + refund.payments
        .filter((payment) => payment.method !== "credit")
        .reduce((paymentSum, payment) => paymentSum + payment.amount, 0), 0);
      const netCashFlow = cashReceived - expensesTotal - purchasesTotal;
      const grossProfit = computeHistoricalProfitMetrics(entry.sales, entry.refunds).grossProfit;
      const netProfit = grossProfit === null ? null : grossProfit - expensesTotal;

      return {
        ...entry,
        totalSales,
        saleCount: entry.sales.length,
        expensesTotal,
        netCashFlow,
        netProfit,
      };
    });

  const filteredDailySummaries = selectedDayTab
    ? dailySummaries.filter((d) => d.dayShort.toLowerCase() === selectedDayTab.toLowerCase())
    : dailySummaries;

  function toggleDayExpanded(dateIso: string) {
    setExpandedDays((prev) => {
      const next = new Set(prev);
      if (next.has(dateIso)) next.delete(dateIso);
      else next.add(dateIso);
      return next;
    });
  }

  const filterGroups = [
    {
      id: "period",
      label: "Date Range",
      options: [
        { value: "today", label: "Today" },
        { value: "yesterday", label: "Yesterday" },
        { value: "week", label: "This week" },
        { value: "month", label: "This month" },
        { value: "all_time", label: "All time" },
        { value: "custom", label: "Custom" },
      ],
      selectedValue: period,
      onChange: (newVal: string) => {
        onSelectPeriod(newVal as Period);
        setSelectedDayTab(null);
      },
      renderTriggerLabel: (val: string) => PERIOD_LABELS[val as Period] ?? "All time",
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-[var(--radius-focus-block)] bg-surface-container-low p-4 sm:p-5" aria-labelledby="report-purpose-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-accent">Business snapshot</p>
            <h2 id="report-purpose-title" className="mt-1 text-xl font-bold tracking-tight text-on-surface sm:text-2xl">Know what happened, then decide what to do next.</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-on-surface-muted">Start with the summary. Use Sales to check the money made, and Stock to protect the money tied up in products.</p>
          </div>
          <div className="rounded-full bg-surface-container px-3 py-1.5 text-xs font-semibold text-on-surface-muted">{PERIOD_LABELS[period]}</div>
        </div>
        {attentionItems.length > 0 ? (
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {attentionItems.map((item) => (
              <RippleLink key={item.label} href={item.href} className="group rounded-[var(--radius-card)] bg-surface p-3 transition-colors hover:bg-surface-container-high">
                <div className="flex items-start gap-2">
                  <span className={`mt-1 size-2 shrink-0 rounded-full ${item.tone === "danger" ? "bg-danger" : item.tone === "credit" ? "bg-credit" : "bg-warning"}`} aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-on-surface">{item.label}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-on-surface-muted">{item.detail}</p>
                    <span className="mt-2 inline-flex text-xs font-semibold text-brand-accent group-hover:underline">{item.action} <ArrowRight size={13} className="ml-1" aria-hidden /></span>
                  </div>
                </div>
              </RippleLink>
            ))}
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2 rounded-[var(--radius-card)] bg-success-container px-3 py-2.5 text-sm text-on-success-container">
            <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
            <span>No low-stock or missing-cost flags in this summary.</span>
          </div>
        )}
      </section>

      {/* Compact sticky report-type and period controls stay pinned under the page header while scrolling. */}
      <div
        data-sticky-filter-bar=""
        className="sticky top-0 z-20 -mx-gutter flex flex-col gap-2 bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg"
      >
        <div className="flex min-w-0 items-center gap-[var(--filter-control-gap)]">
          <div className="min-w-0 flex-1">
            <SegmentedControl
              options={[
                { value: "overview", label: "Summary" },
                { value: "sales", label: "Sales" },
                { value: "inventory", label: "Stock" },
              ]}
              selected={activeTab}
              onChange={(val) => setActiveTab(val as "overview" | "sales" | "inventory")}
              size="compact"
              ariaLabel="Report type"
            />
          </div>
          <FilterDropdownBar
            filters={filterGroups}
            ariaLabel="Filter report period"
            size="compact"
            menuAlign="end"
            className="shrink-0"
          />
        </div>

        {period === "custom" && onSelectCustomRange && (
          <div className="flex items-center gap-2 pt-1 animate-step-in">
            <label className="flex-1 flex flex-col gap-1 text-[length:var(--font-size-caption)] text-on-surface-muted font-medium">
              <span>From</span>
              <input
                type="date"
                aria-label="Start date"
                max={todayIso}
                value={customRange?.start ? customRange.start.slice(0, 10) : ""}
                onChange={(e) =>
                  onSelectCustomRange({
                    start: e.target.value,
                    end: customRange?.end ?? todayIso,
                  })
                }
                className="w-full rounded-[var(--radius-control)] border border-border/40 bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-brand-accent"
              />
            </label>
            <label className="flex-1 flex flex-col gap-1 text-[length:var(--font-size-caption)] text-on-surface-muted font-medium">
              <span>To</span>
              <input
                type="date"
                aria-label="End date"
                max={todayIso}
                value={customRange?.end ? customRange.end.slice(0, 10) : ""}
                onChange={(e) =>
                  onSelectCustomRange({
                    start: customRange?.start ?? new Date().toISOString().slice(0, 10),
                    end: e.target.value,
                  })
                }
                className="w-full rounded-[var(--radius-control)] border border-border/40 bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-brand-accent"
              />
            </label>
          </div>
        )}
      </div>

      {/* ==================== TAB 1: SUMMARY ==================== */}
      {activeTab === "overview" && (
        <div className="flex flex-col gap-4 animate-step-in">
          {/* Compact uniform KPI grid: stacked on mobile, 2-col tablet, 3-col desktop */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 lg:gap-4">
            <section className="flex min-w-0 flex-col justify-between rounded-3xl bg-brand-container p-4 text-on-brand-container shadow-elevation-1 md:col-span-2 lg:col-span-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-base font-bold">Net sales</h2>
                    <InfoTooltip text="Sales recorded less refunds in this period." ariaLabel="About net sales" />
                  </div>
                  <p className="mt-0.5 text-xs font-medium opacity-80">{PERIOD_LABELS[period]}</p>
                  <p className="mt-2 wrap-anywhere font-number text-2xl font-bold tabular-nums sm:text-3xl">
                    {formatCurrency(totalRevenue)}
                  </p>
                </div>
                <ReportIllustration kind="receipt" />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-current/20 pt-2.5 text-xs">
                <span>{validSales.length ? `${validSales.length} ${validSales.length === 1 ? "sale" : "sales"} recorded` : "No sales recorded"}</span>
                {validSales.length > 0 && <span>{formatCurrency(averageSaleValue)} avg</span>}
              </div>
            </section>

            <div className="flex min-w-0 flex-col overflow-hidden rounded-3xl bg-surface-container shadow-elevation-1">
              <div className="flex items-start justify-between gap-2 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-base font-bold text-on-surface">Net profit</h3>
                    <InfoTooltip text="Sales revenue minus what you paid for products and shop expenses." ariaLabel="About net profit" />
                  </div>
                  <p className="mt-0.5 text-xs text-on-surface-muted">After cost & expenses</p>
                  <p className={`mt-2 wrap-anywhere font-number text-2xl font-bold tabular-nums ${periodNetProfit === null ? "text-on-surface-muted" : periodNetProfit < 0 ? "text-danger" : "text-on-surface"}`}>
                    {periodNetProfit === null ? "Needs cost history" : formatCurrency(periodNetProfit)}
                  </p>
                  {periodNetProfit === null && (
                    <p className="mt-1 text-xs text-on-surface-muted">
                      Historical cost is unknown for some sales. Sales totals remain available; changing current costs will not repair these records.
                    </p>
                  )}
                </div>
                <ReportIllustration kind="profit" />
              </div>
              <button
                type="button"
                aria-expanded={showProfitBreakdown}
                aria-label={showProfitBreakdown ? "Hide profit breakdown" : "View profit breakdown"}
                onClick={() => setShowProfitBreakdown((value) => !value)}
                className="mx-4 mb-3.5 mt-auto flex min-h-9 w-fit items-center gap-1.5 rounded-full bg-brand-container px-3 text-xs font-semibold text-on-brand-container hover:brightness-95"
              >
                {showProfitBreakdown ? "Hide breakdown" : "Breakdown"}
                {showProfitBreakdown ? <ChevronUp size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}
              </button>

              {showProfitBreakdown && (
                <div className="border-t border-border/30 bg-surface-container-low px-4 py-3 space-y-2 animate-step-in text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">Sales Revenue</span>
                    <span className="font-number tabular-nums font-semibold text-on-surface">{formatCurrency(totalRevenue)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">Product Cost</span>
                    <span className="font-number tabular-nums text-danger font-semibold">
                      {totalCogs === null ? "Needs cost history" : `-${formatCurrency(totalCogs)}`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">Shop Expenses</span>
                    <span className="font-number tabular-nums text-danger font-semibold">-{formatCurrency(totalExpenses)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-border/20 font-bold">
                    <span className="text-on-surface">Net profit</span>
                    <span className={`font-number tabular-nums ${periodNetProfit !== null && periodNetProfit >= 0 ? "text-success" : "text-on-surface-muted"}`}>
                      {periodNetProfit === null ? "Needs cost history" : formatCurrency(periodNetProfit)}
                    </span>
                  </div>
                  <RippleLink href="/expenses" className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-brand-accent hover:underline">
                    <span>Manage expenses</span>
                    <ArrowRight size={13} />
                  </RippleLink>
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-col overflow-hidden rounded-3xl bg-surface-container shadow-elevation-1">
              <div className="flex items-start justify-between gap-2 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-base font-bold text-on-surface">Net cash</h3>
                    <InfoTooltip text="Cash and transfers received, less money paid for restocks and expenses." ariaLabel="About net cash movement" />
                  </div>
                  <p className="mt-0.5 text-xs text-on-surface-muted">Received less spending</p>
                  <p className={`mt-2 wrap-anywhere font-number text-2xl font-bold tabular-nums ${periodNetCashFlow < 0 ? "text-danger" : "text-on-surface"}`}>
                    {formatCurrency(periodNetCashFlow)}
                  </p>
                </div>
                <ReportIllustration kind="cash" />
              </div>
              <button
                type="button"
                aria-expanded={showCashFlowBreakdown}
                aria-label={showCashFlowBreakdown ? "Hide cash breakdown" : "View cash breakdown"}
                onClick={() => setShowCashFlowBreakdown((value) => !value)}
                className="mx-4 mb-3.5 mt-auto flex min-h-9 w-fit items-center gap-1.5 rounded-full bg-brand-container px-3 text-xs font-semibold text-on-brand-container hover:brightness-95"
              >
                {showCashFlowBreakdown ? "Hide breakdown" : "Breakdown"}
                {showCashFlowBreakdown ? <ChevronUp size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}
              </button>

              {showCashFlowBreakdown && (
                <div className="border-t border-border/30 bg-surface-container-low px-4 py-3 space-y-2 animate-step-in text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">Cash received</span>
                    <span className="font-number tabular-nums font-semibold text-on-surface">{formatCurrency(cashReceivedFromSales)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">Expenses paid</span>
                    <span className="font-number tabular-nums text-danger font-semibold">-{formatCurrency(totalExpenses)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-muted">Restocks paid</span>
                    <span className="font-number tabular-nums text-danger font-semibold">-{formatCurrency(totalRestocks)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-border/20 font-bold">
                    <span className="text-on-surface">Net cash</span>
                    <span className={`font-number tabular-nums ${periodNetCashFlow >= 0 ? "text-success" : "text-danger"}`}>
                      {formatCurrency(periodNetCashFlow)}
                    </span>
                  </div>
                  <RippleLink href="/purchases" className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-brand-accent hover:underline">
                    <span>View restocks</span>
                    <ArrowRight size={13} />
                  </RippleLink>
                </div>
              )}
            </div>
          </div>

          {/* 2-column analytics row on desktop */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {dayOfWeekStats.length > 0 && periodSales.length > 0 && (
              <section className="rounded-3xl bg-surface-container-low p-4 lg:col-span-7">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <BarChart2 size={16} className="text-brand-accent" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-muted inline-flex items-center gap-1.5">
                      <span>Sales by weekday</span>
                      <InfoTooltip text="Net sales grouped by weekday in this period. Tap a day to see its receipts." />
                    </h3>
                  </div>
                  {peakDay && (
                    <span className="text-[length:var(--font-size-caption)] font-semibold text-on-brand-container bg-brand-container px-2 py-0.5 rounded-full uppercase tracking-wider">
                      Busiest: {peakDay.day}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-7 gap-1.5 sm:gap-2 items-end pt-2">
                  {dayOfWeekStats.map((stat) => {
                    const heightPercent =
                      maxDayRevenue > 0 && stat.total > 0
                        ? Math.max(14, Math.round((stat.total / maxDayRevenue) * 100))
                        : 8;
                    const isSelected = selectedDayTab?.toLowerCase() === stat.day.toLowerCase();
                    const isPeak = peakDay?.day === stat.day;

                    return (
                      <button
                        key={stat.day}
                        type="button"
                        onClick={() => {
                          setSelectedDayTab(stat.day);
                          setActiveTab("sales");
                        }}
                        className={`flex flex-col items-center gap-1.5 min-w-0 rounded-xl p-1 transition-colors ${
                          isSelected ? "bg-surface-container-high ring-1 ring-brand-accent/50" : "hover:bg-surface-container-high"
                        }`}
                        title={`Tap to see ${stat.day} sales`}
                      >
                        <div className="w-full flex items-end justify-center h-24 bg-surface-container rounded-xl p-1">
                          <div
                            style={{ height: `${heightPercent}%` }}
                            className={`w-full rounded-lg transition-all duration-300 ${
                              isPeak
                                ? "bg-brand-accent shadow-sm"
                                : stat.total > 0
                                  ? "bg-brand-container"
                                  : "bg-surface-container-high"
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[length:var(--font-size-caption)] font-semibold ${
                            isPeak ? "text-brand-accent font-bold" : "text-on-surface-muted"
                          }`}
                        >
                          {stat.day}
                        </span>
                        <span className="text-[length:var(--font-size-caption)] font-number text-on-surface-muted tabular-nums truncate w-full text-center">
                          {stat.count > 0 ? stat.count : "0"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Compact Outflow & Credit Summary */}
            <div className={`grid grid-cols-2 gap-3 ${dayOfWeekStats.length > 0 && periodSales.length > 0 ? "lg:col-span-5 lg:grid-cols-1" : "lg:col-span-12 lg:grid-cols-3"}`}>
              <RippleLink
                href="/expenses"
                className="flex flex-col justify-center gap-1 rounded-2xl bg-surface-container-low p-4 hover:bg-surface-container transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface">Shop Expenses</span>
                  <Wallet size={15} className="text-warning" />
                </div>
                <p className="font-number text-lg font-bold text-on-surface tabular-nums">
                  {formatCurrency(periodExpensesTotal)}
                </p>
                <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                  {periodExpenses.length} entries recorded →
                </span>
              </RippleLink>

              <RippleLink
                href="/purchases"
                className="flex flex-col justify-center gap-1 rounded-2xl bg-surface-container-low p-4 hover:bg-surface-container transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface">Restocks</span>
                  <Truck size={15} className="text-success" />
                </div>
                <p className="font-number text-lg font-bold text-on-surface tabular-nums">
                  {formatCurrency(periodPurchasesTotal)}
                </p>
                <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                  {periodPurchases.length} deliveries received →
                </span>
              </RippleLink>

              <RippleLink
                href="/contacts?tab=debtors"
                className="col-span-2 flex flex-col justify-center gap-1 rounded-2xl bg-surface-container-low p-4 hover:bg-surface-container transition-colors lg:col-span-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface">Credit sales</span>
                  <Receipt size={15} className="text-credit" />
                </div>
                <p className="font-number text-lg font-bold text-credit tabular-nums">
                  {formatCurrency(totalCreditSales)}
                </p>
                <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                  {formatCurrency(cashReceivedFromSales)} received cash/transfer →
                </span>
              </RippleLink>
            </div>
          </div>

          {/* Payment mix proportional bar matching Dashboard Payments Today card */}
          {paymentMixSum > 0 && (
            <section className="rounded-3xl bg-surface-container-low p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-muted">
                  How customers paid
                </h3>
                <span className="font-number text-xs font-semibold tabular-nums text-on-surface-muted">
                  {PERIOD_LABELS[period]}
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-container-high" aria-hidden="true">
                {paymentMix
                  .filter((item) => item.amount > 0)
                  .map((item) => (
                    <div
                      key={item.key}
                      style={{ width: `${(item.amount / paymentMixSum) * 100}%` }}
                      className={`${item.barClass} transition-all duration-300`}
                    />
                  ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {paymentMix.map((item) => {
                  const pct = paymentMixSum > 0 ? Math.round((item.amount / paymentMixSum) * 100) : 0;
                  return (
                    <div key={item.key} className="rounded-xl bg-surface-container px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`size-2 rounded-full ${item.barClass}`} aria-hidden="true" />
                        <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">{item.label}</span>
                        <span className="ml-auto text-[10px] font-semibold tabular-nums text-on-surface-muted">{pct}%</span>
                      </div>
                      <p className="mt-0.5 font-number text-sm font-bold tabular-nums text-on-surface">
                        {formatCurrency(item.amount)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==================== TAB 2: DAILY SALES & RECEIPTS ==================== */}
      {activeTab === "sales" && (
        <div className="flex flex-col gap-4 animate-step-in">
          {/* Quick Cash vs Debt Snapshot — flat inline section */}
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-container-low p-3">
            <div>
              <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">Received from sales</p>
              <p className="font-number text-base font-bold text-success tabular-nums">
                {formatCurrency(cashReceivedFromSales)}
              </p>
            </div>
            <div>
              <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">Sold on credit</p>
              <p className="font-number text-base font-bold text-warning tabular-nums">
                {formatCurrency(totalCreditSales)}
              </p>
            </div>
          </div>

          {selectedDayTab && (
            <div className="flex items-center justify-between rounded-xl bg-brand-container/40 px-3 py-2 text-xs">
              <span className="font-semibold text-brand-accent">
                Filtering by: {selectedDayTab}
              </span>
              <button
                type="button"
                onClick={() => setSelectedDayTab(null)}
                className="font-bold text-brand-accent hover:underline"
              >
                Clear filter
              </button>
            </div>
          )}

          {/* Grouped Daily Summaries: clean 1-col mobile, 2-col desktop grid */}
          {filteredDailySummaries.length === 0 ? (
            <EmptyState
              scene="records"
              title="No sales recorded for this period."
              description="Change the date range to check for earlier sales."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 lg:items-start">
            {filteredDailySummaries.map((day) => {
              const isExpanded = expandedDays.has(day.dateIso);
              const isProfitPositive = day.netProfit !== null && day.netProfit >= 0;

              return (
                <div
                  key={day.dateIso}
                  className="rounded-3xl bg-surface-container overflow-hidden"
                >
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Calendar size={16} className="text-brand-accent" />
                        <h4 className="text-sm font-bold text-on-surface">{day.dayName}</h4>
                      </div>
                      <PerformancePill
                        tone={day.netProfit === null ? "neutral" : isProfitPositive ? "success" : "danger"}
                        icon={day.netProfit === null ? undefined : isProfitPositive ? TrendingUp : TrendingDown}
                        label={day.netProfit === null ? "Cost unavailable" : isProfitPositive ? "Profit" : "Deficit"}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-container-high/60 p-3 text-xs">
                      <div>
                        <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">Sales Recorded</span>
                        <p className="font-number font-bold text-on-surface text-sm tabular-nums">
                          {formatCurrency(day.totalSales)}
                        </p>
                        <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                          {day.saleCount} {day.saleCount === 1 ? "sale" : "sales"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">Net profit</span>
                        <p
                          className={`font-number font-bold text-sm tabular-nums ${
                            day.netProfit === null ? "text-on-surface-muted" : isProfitPositive ? "text-success" : "text-danger"
                          }`}
                        >
                          {day.netProfit === null ? "Unavailable" : formatCurrency(day.netProfit)}
                        </p>
                        <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                          Expenses: -{formatCurrency(day.expensesTotal)}
                        </span>
                      </div>
                    </div>

                    {day.sales.length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleDayExpanded(day.dateIso)}
                        className="mt-3 flex w-full items-center justify-between rounded-xl bg-surface-container-high/40 px-3 py-2 text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors"
                        aria-expanded={isExpanded}
                      >
                        <span className="flex items-center gap-1.5">
                          <Receipt size={14} className="text-brand-accent" />
                          {isExpanded ? "Hide receipts" : `View ${day.sales.length} receipts`}
                        </span>
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    )}
                  </div>

                  {/* Expanded Individual Sales Receipts */}
                  {isExpanded && day.sales.length > 0 && (
                    <div className="border-t border-border/30 bg-surface-container-low px-4 py-3 divide-y divide-border/20 animate-step-in">
                      {day.sales.map((sale) => {
                        const saleTime = new Date(
                          sale.createdAtLocal || sale.createdAt
                        ).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
                        const primaryPayment = sale.payments?.[0]?.method || "cash";
                        const itemCount = sale.items?.reduce((c, i) => c + i.quantity, 0) || 0;

                        return (
                          <RippleLink
                            key={sale.id}
                            href={`/sales/${sale.id}`}
                            className="flex items-center justify-between py-2.5 hover:bg-surface-container transition-colors rounded-xl px-2 -mx-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-on-surface">
                                  {saleTime}
                                </span>
                                <span className="rounded-full bg-brand-container px-2 py-0.5 text-[length:var(--font-size-caption)] font-semibold text-on-brand-container">
                                  {PAYMENT_METHOD_LABELS[primaryPayment] ?? primaryPayment}
                                </span>
                              </div>
                              <p className="text-[length:var(--font-size-caption)] text-on-surface-muted truncate mt-0.5">
                                {itemCount} {itemCount === 1 ? "item" : "items"}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-number font-bold text-on-surface tabular-nums">
                                {formatCurrency(sale.total)}
                              </span>
                              <ArrowRight size={14} className="text-on-surface-muted" />
                            </div>
                          </RippleLink>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: STOCK & SHELVES ==================== */}
      {activeTab === "inventory" && (
        <div className="flex flex-col gap-4 animate-step-in">
          {/* Money on Shelves (Store Valuation Card) */}
          <section className="rounded-3xl bg-surface-container p-4 shadow-elevation-1 sm:p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-base font-bold text-on-surface">
                    <span>Stock value</span>
                    <InfoTooltip text="Selling Value is what you expect to make when sold; Cost Value is what you spent buying the items from suppliers." />
                  </h3>
                  <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-medium text-on-surface-muted">
                    Right now
                  </span>
                </div>
                <p className="mt-0.5 text-[length:var(--font-size-caption)] text-on-surface-muted">
                  Total value of all items currently sitting in your shop
                </p>
              </div>
              <ReportIllustration kind="stock" />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 rounded-2xl bg-surface-container-high/60 p-3.5">
              <div>
                <span className="text-[length:var(--font-size-caption)] text-on-surface-muted font-medium">
                  Selling Value
                </span>
                <p className="font-number text-lg font-bold text-on-surface tabular-nums mt-0.5">
                  {formatCurrency(stockRetailValue)}
                </p>
              </div>

              <div>
                <span className="text-[length:var(--font-size-caption)] text-on-surface-muted font-medium">
                  Cost Value
                </span>
                <p className="font-number text-lg font-bold text-on-surface-muted tabular-nums mt-0.5">
                  {formatCurrency(stockCostValue)}
                </p>
              </div>

              <div className="col-span-2 sm:col-span-1 border-t border-border/20 pt-2 sm:border-t-0 sm:border-l sm:pl-3 sm:pt-0">
                <span className="text-[length:var(--font-size-caption)] text-on-surface-muted font-medium">
                  Potential Margin
                </span>
                <p className="font-number text-lg font-bold text-success tabular-nums mt-0.5">
                  +{formatCurrency(Math.max(0, stockRetailValue - stockCostValue))}
                </p>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-border/20">
              <RippleLink
                href="/products"
                className="flex items-center justify-between text-xs font-semibold text-brand-accent hover:underline"
              >
                <span>View full product catalog</span>
                <ArrowRight size={14} />
              </RippleLink>
            </div>
          </section>

          {/* 2-column exception & velocity grid on desktop */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          {/* Running Low Warnings — secondary section */}
          <section className="rounded-3xl bg-surface-container-low p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-muted inline-flex items-center gap-1.5">
                <span>Running Low ({lowStockProducts.length})</span>
                <InfoTooltip text="Products whose on-shelf count has dropped to or below their re-order alert threshold." />
              </h3>
              {lowStockProducts.length > 0 && (
                <RippleLink
                  href="/purchases"
                  className="text-[length:var(--font-size-caption)] font-semibold text-brand-accent hover:underline flex items-center gap-1"
                >
                  <span>Restock</span>
                  <ArrowRight size={12} />
                </RippleLink>
              )}
            </div>

            {lowStockProducts.length === 0 ? (
              <p className="text-xs text-on-surface-muted py-2">
                All product stock levels are healthy right now.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 mt-2">
                {lowStockProducts.slice(0, 8).map((product) => {
                  const qty = stockByProduct?.get(product.id) ?? 0;
                  return (
                    <li
                      key={product.id}
                      className="flex items-center justify-between gap-2 rounded-2xl bg-surface-container-high/50 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-medium text-on-surface truncate min-w-0">
                        {product.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-number font-bold text-danger tabular-nums">
                          {qty} left
                        </span>
                        <RippleLink
                          href="/purchases"
                          className="rounded-lg bg-brand-container px-2 py-1 text-[length:var(--font-size-caption)] font-bold text-on-brand-container hover:opacity-90"
                        >
                          Restock
                        </RippleLink>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Fast-Moving Goods (Best Sellers) — secondary section */}
          <section className="rounded-3xl bg-surface-container-low p-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-on-surface-muted inline-flex items-center gap-1.5">
              <span>Fast-Moving Goods (Top Sellers)</span>
              <InfoTooltip text="Top items ranked by the total number of units sold during this time period." />
            </h3>
            {bestSellers.length === 0 ? (
              <p className="text-xs text-on-surface-muted py-2">
                No product sales recorded yet for this period.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {bestSellers.map(({ product, quantity }, idx) => (
                  <li
                    key={product?.id ?? quantity}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container-high/50 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <PerformancePill
                        tone={idx === 0 ? "brand" : "neutral"}
                        icon={idx === 0 ? Sparkles : undefined}
                        label={idx === 0 ? "Top Seller" : `#${idx + 1}`}
                      />
                      <span className="truncate text-xs font-medium text-on-surface">
                        {product?.name ?? "Unknown item"}
                      </span>
                    </div>
                    <span className="shrink-0 font-number text-xs font-semibold tabular-nums text-on-surface-muted">
                      {quantity} sold
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 pt-3 border-t border-border/20">
              <RippleLink
                href="/products"
                className="flex items-center justify-between text-xs font-semibold text-brand-accent hover:underline"
              >
                <span>Manage all inventory & items</span>
                <ArrowRight size={14} />
              </RippleLink>
            </div>
          </section>
          </div>
        </div>
      )}
    </div>
  );
}

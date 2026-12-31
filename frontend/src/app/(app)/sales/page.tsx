"use client";

import { Suspense, useState, useEffect, useRef, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import { Receipt, Camera, BarChart3, ArrowDownLeft, XCircle, Smartphone, CreditCard, Layers } from "lucide-react";
import dynamic from "next/dynamic";
import { db } from "@/lib/db";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { FilterDropdownBar, type FilterGroup } from "@/components/ui/FilterDropdownBar";
import { NoResultsState } from "@/components/ui/NoResultsState";
import { MonthGroupHeader } from "@/components/ui/MonthGroupHeader";
import { TransactionItemRow, type TransactionStatus } from "@/components/ui/TransactionItemRow";
import { FAB } from "@/components/ui/FAB";
import { useMediaQuery } from "@/hooks/use-media-query";
import { getPeriodStartIso, formatTransactionTimestamp, getMonthYearKey, formatMonthYear, localDayBounds } from "@/lib/date";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import type { PaymentMethod, Sale } from "@/types/sale";
import { tenantArray } from "@/lib/local-tenant";
import { useNavigation } from "@/components/ui/NavigationContext";
import { ScannerModePicker, type ScannerMode } from "@/components/ui/ScannerModePicker";

const SaleDetailPanel = dynamic(
  () => import("@/features/pos/components/SaleDetailPanel").then((m) => m.SaleDetailPanel),
  { ssr: false },
);

const ReceiptCaptureDialog = dynamic(
  () => import("@/features/inventory/components/ReceiptCaptureDialog").then((m) => m.ReceiptCaptureDialog),
  { ssr: false },
);

const BarcodeScanner = dynamic(() => import("@/components/ui/BarcodeScanner").then((module) => module.BarcodeScanner), { ssr: false });

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  transfer: "Transfer",
  pos_terminal: "POS",
  credit: "Credit",
};

type SalesPeriod = "day" | "today" | "week" | "month" | "all_time";
type SalesPaymentFilter = "all" | "cash" | "transfer" | "pos_terminal" | "credit";

export default function SalesPage() {
  return (
    <Suspense
      fallback={
        <>
          <ScreenHeader title="Sales history" hideBack />
          <SplitWorkspaceSkeleton variant="sales" />
        </>
      }
    >
      <SalesHistory />
    </Suspense>
  );
}

function SalesHistory() {
  const params = useSearchParams();
  const filterKey = `${params.get("date") ?? ""}|${params.get("branch") ?? ""}|${params.get("own") ?? ""}`;
  return <SalesHistoryContent key={filterKey} date={params.get("date")} branch={params.get("branch")} ownOnly={params.get("own") === "1"} initialSelectedId={params.get("selected")} />;
}

function SalesHistoryContent({ date, branch, ownOnly, initialSelectedId }: { date: string | null; branch: string | null; ownOnly: boolean; initialSelectedId: string | null }) {
  const router = useRouter();
  const user = useCurrentUser();
  const dayBounds = localDayBounds(date);
  const dayLabel = dayBounds?.date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const [period, setPeriod] = useState<SalesPeriod>(dayBounds ? "day" : "month");
  const [paymentFilter, setPaymentFilter] = useState<SalesPaymentFilter>("all");
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(initialSelectedId);
  const isSplitView = useMediaQuery("(min-width: 840px)");
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanModeOpen, setScanModeOpen] = useState(false);
  const [receiptCaptureOpen, setReceiptCaptureOpen] = useState(false);
  const [receiptCaptureMode, setReceiptCaptureMode] = useState<"receipt" | "purchase-document">("receipt");
  const { setSearchActive } = useNavigation();

  useEffect(() => {
    const onSearchInput = (event: Event) => setQuery((event as CustomEvent<string>).detail ?? "");
    const onSearchFocus = (event: Event) => setSearchActive(Boolean((event as CustomEvent<boolean>).detail));
    window.addEventListener("sales-search-input", onSearchInput);
    window.addEventListener("sales-search-focus", onSearchFocus);
    return () => {
      window.removeEventListener("sales-search-input", onSearchInput);
      window.removeEventListener("sales-search-focus", onSearchFocus);
      window.dispatchEvent(new CustomEvent("sales-search-display", { detail: "" }));
      setSearchActive(false);
    };
  }, [setSearchActive]);

  useEffect(() => {
    if (query.trim()) setSearchActive(true);
  }, [query, setSearchActive]);

  const result = useCachedLiveQuery(
    "sales-history",
    `${period}:${date ?? ""}`,
    async () => {
      try {
        const index = db.sales.where("createdAtLocal");
        const range = period === "day" && dayBounds
          ? index.between(dayBounds.start, dayBounds.end, true, false)
          : index.aboveOrEqual(getPeriodStartIso(period === "day" ? "month" : period));
        const sales = await tenantArray<Sale>(
          range.reverse()
        );
        return { sales, error: null as string | null };
      } catch (err) {
        return { sales: [], error: err instanceof Error ? err.message : "Could not load sales." };
      }
    },
    [period, date],
    user.businessId,
  );

  const canViewBranchSales = hasCapability(user, "VIEW_BRANCH_SALES");

  const visibleSales = useMemo(() => {
    return (
      result?.sales.filter((sale) => {
        if (branch && branch !== sale.branchId) return false;
        if (
          user.accountType === "WORKER" &&
          !(user.branchIds ?? []).includes(sale.branchId)
        ) {
          return false;
        }

        if (
          user.accountType === "WORKER" &&
          (ownOnly || !canViewBranchSales) &&
          sale.createdByUserId !== user.id
        ) {
          return false;
        }

        const normalizedQuery = query.trim().toLowerCase();
        if (normalizedQuery) {
          const searchable = [
            sale.id,
            sale.id.slice(0, 8),
            sale.clientId,
            sale.createdByName ?? "",
            ...sale.items.map((item) => item.productNameSnapshot ?? ""),
          ].join(" ").toLowerCase();
          if (!searchable.includes(normalizedQuery)) return false;
        }

        // Payment method filter
        if (paymentFilter !== "all") {
          const hasMethod = sale.payments.some((p) => p.method === paymentFilter);
          if (!hasMethod) return false;
        }

        return true;
      }) ?? []
    );
  }, [result?.sales, user.accountType, user.id, user.branchIds, paymentFilter, canViewBranchSales, query, branch, ownOnly]);

  const filterKey = `${query}\0${period}\0${paymentFilter}`;
  const [visibleState, setVisibleState] = useState({ key: filterKey, limit: 50 });
  const visibleLimit = visibleState.key === filterKey ? visibleState.limit : 50;
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && visibleLimit < visibleSales.length) {
          setVisibleState((prev) => ({
            key: filterKey,
            limit: (prev.key === filterKey ? prev.limit : 50) + 50,
          }));
        }
      },
      { threshold: 0.1 }
    );

    const el = loadMoreRef.current;
    if (el) observer.observe(el);

    return () => {
      if (el) observer.unobserve(el);
    };
  }, [filterKey, visibleLimit, visibleSales.length]);

  // Group sales by Month (YYYY-MM)
  const groupedSales = useMemo(() => {
    const map = new Map<string, Sale[]>();
    for (const sale of visibleSales.slice(0, visibleLimit)) {
      const key = getMonthYearKey(sale.createdAtLocal);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(sale);
    }
    return Array.from(map.entries()).map(([monthKey, sales]) => {
      const inflow = sales.filter((s) => !s.voidedAt).reduce((sum, s) => sum + s.total, 0);
      const outflow = sales.filter((s) => Boolean(s.voidedAt)).reduce((sum, s) => sum + s.total, 0);
      return {
        monthKey,
        monthName: formatMonthYear(monthKey),
        sales,
        inflow,
        outflow,
      };
    });
  }, [visibleSales, visibleLimit]);

  const reportsAction = hasCapability(user, "VIEW_REPORTS") ? (
    <Link
      href="/reports"
      className="relative flex h-[var(--filter-control-height)] min-h-[var(--filter-control-height)] shrink-0 items-center gap-1.5 rounded-full bg-brand-accent/10 px-[var(--filter-control-px)] text-xs font-semibold text-brand-accent-active transition-colors hover:bg-brand-accent/20 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
    >
      <BarChart3 size={15} aria-hidden />
      <span>Reports</span>
    </Link>
  ) : undefined;

  const filterGroups: FilterGroup[] = [
    {
      id: "period",
      label: "Date Range",
      options: [
        ...(dayLabel ? [{ value: "day", label: dayLabel }] : []),
        { value: "today", label: "Today" },
        { value: "week", label: "7 Days" },
        { value: "month", label: "30 Days" },
        { value: "all_time", label: "All Time" },
      ],
      selectedValue: period,
      onChange: (val) => setPeriod(val as SalesPeriod),
      renderTriggerLabel: (val) => {
        if (val === "day" && dayLabel) return dayLabel;
        if (val === "today") return "Today";
        if (val === "week") return "7 Days";
        if (val === "month") return "30 Days";
        return "All Dates";
      },
    },
    {
      id: "payment",
      label: "All Payment Methods",
      options: [
        { value: "all", label: "All Payment Methods" },
        { value: "cash", label: "Cash" },
        { value: "transfer", label: "Bank Transfer" },
        { value: "pos_terminal", label: "POS" },
        { value: "credit", label: "Credit (Owing)" },
      ],
      selectedValue: paymentFilter,
      onChange: (val) => setPaymentFilter(val as SalesPaymentFilter),
      renderTriggerLabel: (val, options) => val === "all" ? "All payments" : options.find((option) => option.value === val)?.label ?? "Payments",
    },
  ];

  if (!hasCapability(user, "VIEW_OWN_SALES") && !canViewBranchSales) {
    return (
      <div>
        <ScreenHeader title="Sales history" />
        <PermissionDenied requiredCapabilities={["VIEW_OWN_SALES", "VIEW_BRANCH_SALES"]} />
      </div>
    );
  }

  if (result === undefined) {
    return (
      <>
        <ScreenHeader title="Sales history" hideBack action={reportsAction} />
        <SplitWorkspaceSkeleton variant="sales" />
      </>
    );
  }

  if (result.error) {
    return (
      <div>
        <ScreenHeader title="Sales history" hideBack action={reportsAction} />
        <ErrorState message="Couldn't load sales." onRetry={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="financial-surfaces flex flex-1 min-h-0 flex-col gap-3 pb-12 lg:pb-0">
      <ScreenHeader title="Sales history" hideBack />

      <div data-sticky-filter-bar="" className="sticky top-0 z-20 -mx-gutter flex items-center gap-[var(--filter-control-gap)] bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg">
        <FilterDropdownBar
          filters={filterGroups}
          ariaLabel="Filter sales by date and payment method"
          size="compact"
          className="min-w-0 flex-1"
        />
        {reportsAction}
      </div>

      {scanning && (
        <BarcodeScanner
          backLabel="Back to sales"
          onCancel={() => setScanning(false)}
          onResult={(barcode) => {
            setScanning(false);
            void tenantArray(db.products).then((products) => {
              const product = products.find((item) => item.barcode?.trim() === barcode.trim());
              if (product) {
                router.push(`/pos?add=${encodeURIComponent(product.id)}`);
              } else {
                setQuery(barcode);
                window.dispatchEvent(new CustomEvent("sales-search-display", { detail: barcode }));
              }
            });
          }}
        />
      )}

      {scanModeOpen && (
        <ScannerModePicker
          allowDocuments={hasCapability(user, "RECEIVE_STOCK")}
          onClose={() => setScanModeOpen(false)}
          onSelect={(mode: ScannerMode) => {
            setScanModeOpen(false);
            if (mode === "code") setScanning(true);
            else {
              setReceiptCaptureMode(mode);
              setReceiptCaptureOpen(true);
            }
          }}
        />
      )}
      {receiptCaptureOpen && (
        <ReceiptCaptureDialog
          mode={receiptCaptureMode}
          onClose={() => setReceiptCaptureOpen(false)}
          onSwitchToScanner={() => setScanning(true)}
          onDecodedCode={(barcode) => {
            void tenantArray(db.products).then((products) => {
              const product = products.find((item) => item.barcode?.trim() === barcode.trim());
              if (product) {
                router.push(`/pos?add=${encodeURIComponent(product.id)}`);
              } else {
                setQuery(barcode);
                window.dispatchEvent(new CustomEvent("sales-search-display", { detail: barcode }));
              }
            });
          }}
        />
      )}

      <div className="split-list-detail" data-split-workspace="">
        <div className="split-list-pane flex min-w-0 flex-col gap-6">
          {visibleSales.length === 0 ? (
            <div className="py-12">
              {query.trim() ? (
                <NoResultsState query={query.trim()} entityLabel="sales" onClear={() => {
                  setQuery("");
                  setSearchActive(false);
                  window.dispatchEvent(new CustomEvent("sales-search-display", { detail: "" }));
                }} />
              ) : (
                <EmptyState
                  scene="records"
                  title={period === "all_time" && paymentFilter === "all" ? "No sales yet" : "No sales match these filters"}
                  description={period === "all_time" && paymentFilter === "all"
                    ? "Receipts for this view will appear here when a sale is recorded."
                    : "Try a wider date range or show every payment method."}
                  action={
                    period !== "all_time" || paymentFilter !== "all"
                      ? { label: "Show all dates and payments", onClick: () => {
                          setPeriod("all_time");
                          setPaymentFilter("all");
                        } }
                      : hasCapability(user, "POS_SELL") ? { label: "Make a sale", href: "/pos" } : undefined
                  }
                />
              )}
            </div>
          ) : (
            groupedSales.map((group) => (
              <section key={group.monthKey} className="flex flex-col gap-2">
                {/* Month Group Header with In/Out and Analysis Action */}
                <MonthGroupHeader
                  title={group.monthName}
                  inflow={group.inflow}
                  outflow={group.outflow > 0 ? group.outflow : undefined}
                />

                {/* Transactions List */}
                <ul className="flex flex-col gap-2">
                  {group.sales.map((sale) => {
                    const isVoided = Boolean(sale.voidedAt);
                    const isCredit = sale.payments.some((p) => p.method === "credit");
                    const isSplit = sale.payments.length > 1;
                    const primaryMethod = sale.payments[0]?.method;
                    const itemCount = sale.items.reduce((sum, item) => sum + item.quantity, 0);
                    const methodSummary =
                      sale.payments.length === 1
                        ? PAYMENT_LABELS[sale.payments[0].method] || "Payment"
                        : `${sale.payments.length} methods`;
                    const isSelected = (selectedSaleId ?? visibleSales[0]?.id) === sale.id;

                    let status: TransactionStatus = "completed";
                    if (isVoided) status = "cancelled";
                    else if (isCredit) status = "owing";

                    let icon = <Receipt size={18} />;
                    let iconBgClass = "bg-brand-container text-on-brand-container";

                    if (isVoided) {
                      icon = <XCircle size={18} />;
                      iconBgClass = "bg-danger-container text-on-danger-container";
                    } else if (isCredit) {
                      icon = <ArrowDownLeft size={18} />;
                      iconBgClass = "bg-credit-container text-on-credit-container";
                    } else if (isSplit) {
                      icon = <Layers size={18} />;
                      iconBgClass = "bg-split-container text-on-split-container";
                    } else if (primaryMethod === "transfer") {
                      icon = <Smartphone size={18} />;
                      iconBgClass = "bg-info-container text-on-info-container";
                    } else if (primaryMethod === "pos_terminal") {
                      icon = <CreditCard size={18} />;
                      iconBgClass = "bg-terminal-container text-on-terminal-container";
                    }

                    return (
                      <li
                        key={sale.id}
                        onClickCapture={(event) => {
                          if (typeof window === "undefined" || window.innerWidth < 840) return;
                          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                          event.preventDefault();
                          setSelectedSaleId(sale.id);
                          const url = new URL(window.location.href);
                          url.searchParams.set("selected", sale.id);
                          window.history.replaceState(null, "", url.toString());
                        }}
                      >
                        <TransactionItemRow
                          href={`/sales/${sale.id}`}
                          icon={icon}
                          iconBgClass={iconBgClass}
                          title={`Sale · ${itemCount} ${itemCount === 1 ? "item" : "items"}`}
                          subtitle={`${formatTransactionTimestamp(sale.createdAtLocal)} · ${methodSummary}`}
                          amount={sale.total}
                          amountPrefix={isVoided ? "−" : ""}
                          status={status}
                          className={isSelected ? "lg:ring-2 lg:ring-brand-accent/40" : ""}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}

          {visibleSales.length > visibleLimit && (
            <div ref={loadMoreRef} className="py-4 text-center text-xs text-on-surface-muted">
              Loading more sales...
            </div>
          )}
        </div>

        {/* Tablet/desktop persistent receipt detail pane */}
        {isSplitView && (() => {
          const activeSale = visibleSales.find((sale) => sale.id === selectedSaleId) ?? visibleSales[0] ?? null;
          return (
            <aside aria-label="Selected sale receipt" className="split-detail-pane gap-4 rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1">
              {activeSale ? (
                <SaleDetailPanel sale={activeSale} />
              ) : (
                <div className="my-auto flex flex-col items-center justify-center py-12 text-center">
                  <p className="text-sm font-medium text-on-surface-muted">Select a sale to view its receipt.</p>
                  {hasCapability(user, "POS_SELL") && (
                    <Link
                      href="/pos"
                      className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast hover:brightness-105"
                    >
                      <span>Make a sale</span>
                    </Link>
                  )}
                </div>
              )}
            </aside>
          );
        })()}
      </div>

      {hasCapability(user, "POS_SELL") && (
        <FAB
          label="Scan product barcode or QR code"
          onClick={() => {
            if (hasCapability(user, "RECEIVE_STOCK")) setScanModeOpen(true);
            else setScanning(true);
          }}
          autoHideOnScroll
        >
          <Camera size={22} aria-hidden />
        </FAB>
      )}
    </div>
  );
}


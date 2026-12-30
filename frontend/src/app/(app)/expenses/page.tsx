"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Wallet, Trash2, Fuel, Car, Lightbulb, Wrench, Package, Building2 } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatCurrency } from "@/lib/format";
import { db } from "@/lib/db";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { FilterDropdownBar, type FilterGroup } from "@/components/ui/FilterDropdownBar";
import { MonthGroupHeader } from "@/components/ui/MonthGroupHeader";
import { TransactionItemRow } from "@/components/ui/TransactionItemRow";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FAB } from "@/components/ui/FAB";
import { useToast } from "@/components/ui/Toast";
import { getPeriodStartIso, formatTransactionTimestamp, getMonthYearKey, formatMonthYear } from "@/lib/date";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { deleteExpense } from "@/features/expenses/add-expense";
import { AddExpenseSheet } from "@/features/expenses/components/AddExpenseSheet";
import { tenantArray } from "@/lib/local-tenant";
import type { LocalBranch, LocalUser } from "@/lib/db";
import type { Expense } from "@/types/expense";

type Period = "today" | "week" | "month" | "all_time";

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  Fuel: <Fuel size={18} />,
  Transport: <Car size={18} />,
  Utilities: <Lightbulb size={18} />,
  Maintenance: <Wrench size={18} />,
  Packaging: <Package size={18} />,
  Rent: <Building2 size={18} />,
};

export default function ExpensesPage() {
  const user = useCurrentUser();
  const { showToast } = useToast();
  const [period, setPeriod] = useState<Period>("month");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [isAddSheetOpen, setIsAddSheetOpen] = useState(false);
  const [selectedExpenseId, setSelectedExpenseId] = useState<string | null>(null);
  const isSplitView = useMediaQuery("(min-width: 840px)");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; category: string } | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(50);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const result = useLiveQuery(async () => {
    try {
      const periodStart = getPeriodStartIso(period);
      const [branches, users, expenses] = await Promise.all([
        tenantArray<LocalBranch>(db.branches),
        tenantArray<LocalUser>(db.localUsers),
        tenantArray<Expense>(
          db.expenses.where("createdAtLocal").aboveOrEqual(periodStart).reverse()
        ),
      ]);
      return { expenses, branches, users, error: false };
    } catch {
      return { expenses: [] as Expense[], branches: [] as LocalBranch[], users: [] as LocalUser[], error: true };
    }
  }, [period]);

  const accessibleBranches = useMemo(
    () => (result?.branches ?? []).filter((b) => user.accountType !== "WORKER" || user.branchIds?.includes(b.id)),
    [result?.branches, user.accountType, user.branchIds],
  );
  const rawExpenses = useMemo(() => {
    const rows = result?.expenses ?? [];
    if (user.accountType !== "WORKER") return rows;
    const allowed = new Set(user.branchIds ?? []);
    return rows.filter((e) => Boolean(e.branchId && allowed.has(e.branchId)));
  }, [result?.expenses, user.accountType, user.branchIds]);

  // Distinct categories from actual expense data
  const distinctCategories = useMemo(() => {
    const set = new Set<string>();
    for (const e of rawExpenses) {
      if (e.category) set.add(e.category);
    }
    return Array.from(set).sort();
  }, [rawExpenses]);

  // Filtered expenses
  const filteredExpenses = useMemo(() => {
    return rawExpenses.filter((e) => {
      if (selectedCategory !== "all" && e.category !== selectedCategory) return false;
      if (selectedBranchId !== "all" && e.branchId !== selectedBranchId) return false;
      return true;
    });
  }, [rawExpenses, selectedCategory, selectedBranchId]);

  useEffect(() => {
    if (filteredExpenses.length <= visibleLimit) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setVisibleLimit((previous) => previous + 50);
      },
      { threshold: 0.1 }
    );

    const element = loadMoreRef.current;
    if (element) observer.observe(element);
    return () => {
      if (element) observer.unobserve(element);
    };
  }, [filteredExpenses.length, visibleLimit]);

  // Group by month (YYYY-MM)
  const groupedExpenses = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const expense of filteredExpenses.slice(0, visibleLimit)) {
      const key = getMonthYearKey(expense.createdAtLocal);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(expense);
    }
    return Array.from(map.entries()).map(([monthKey, expenses]) => {
      const outflow = expenses.filter((e) => !e.reversedAt).reduce((sum, e) => sum + e.amount, 0);
      return {
        monthKey,
        monthName: formatMonthYear(monthKey),
        expenses,
        outflow,
      };
    });
  }, [filteredExpenses, visibleLimit]);

  const totalPeriodSpend = useMemo(
    () => filteredExpenses.filter((e) => !e.reversedAt).reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses],
  );

  const canDelete = hasCapability(user, "MANAGE_EXPENSES");

  async function handleDelete(id: string) {
    try {
      const res = await deleteExpense(id, user);
      showToast(res.reversed ? "Expense reversed" : "Expense deleted", "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Couldn't delete expense.",
        "warning"
      );
    }
  }

  const filterGroups: FilterGroup[] = [
    {
      id: "period",
      label: "Date Range",
      options: [
        { value: "today", label: "Today" },
        { value: "week", label: "7 Days" },
        { value: "month", label: "30 Days" },
        { value: "all_time", label: "All Time" },
      ],
      selectedValue: period,
      onChange: (val) => setPeriod(val as Period),
      renderTriggerLabel: (val) => {
        if (val === "today") return "Today";
        if (val === "week") return "7 Days";
        if (val === "month") return "30 Days";
        return "All Dates";
      },
    },
    {
      id: "category",
      label: "All Categories",
      options: [
        { value: "all", label: "All Categories" },
        ...distinctCategories.map((cat) => ({ value: cat, label: cat })),
      ],
      selectedValue: selectedCategory,
      onChange: (val) => setSelectedCategory(val),
    },
    ...(accessibleBranches.length > 1
      ? [
          {
            id: "branch",
            label: "All Branches",
            options: [
              { value: "all", label: "All Branches" },
              ...accessibleBranches.map((b) => ({ value: b.id, label: b.name })),
            ],
            selectedValue: selectedBranchId,
            onChange: (val: string) => setSelectedBranchId(val),
          },
        ]
      : []),
  ];

  if (!hasCapability(user, "MANAGE_EXPENSES")) {
    return (
      <div>
        <ScreenHeader title="Expenses" />
        <PermissionDenied requiredCapabilities={["MANAGE_EXPENSES"]} />
      </div>
    );
  }

  if (result === undefined) {
    return (
      <div className="flex flex-col gap-4">
        <ScreenHeader title="Expenses" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-12 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (result.error) {
    return (
      <div>
        <ScreenHeader title="Expenses" />
        <ErrorState message="Couldn't load your expenses." onRetry={() => window.location.reload()} />
      </div>
    );
  }

  const isFiltered = period !== "all_time" || selectedCategory !== "all" || selectedBranchId !== "all";
  const activeExpense = filteredExpenses.find((e) => e.id === selectedExpenseId) ?? filteredExpenses[0] ?? null;

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-3 pb-12 lg:pb-0">
      <ScreenHeader title="Expenses" />

      {/* Top Filter Dropdown Bar with Expanding Pill Tray */}
      <div data-sticky-filter-bar="" className="sticky top-0 z-20 -mx-gutter flex items-center gap-[var(--filter-control-gap)] bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg">
        <FilterDropdownBar filters={filterGroups} ariaLabel="Filter expenses by date and category" size="compact" className="min-w-0 flex-1" />
        {isSplitView && (
          <button
            type="button"
            onClick={() => setIsAddSheetOpen(true)}
            className="inline-flex h-[var(--control-compact-height)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-brand-accent px-3.5 text-xs font-semibold text-brand-accent-contrast transition-all hover:brightness-105 active:scale-[0.98]"
          >
            <Plus size={15} aria-hidden />
            <span>Add expense</span>
          </button>
        )}
      </div>

      <div className="split-list-detail" data-split-workspace="">
        <div className="split-list-pane flex min-w-0 flex-col gap-6">
          {filteredExpenses.length === 0 ? (
            <div className="py-12">
              <EmptyState
                scene="records"
                title={isFiltered ? "No expenses match these filters" : "No expenses yet"}
                description={isFiltered
                  ? "Show all dates, categories and branches to see other expenses."
                  : "Record an expense to include it in your reports."}
                action={isFiltered
                  ? { label: "Clear filters", onClick: () => {
                      setPeriod("all_time");
                      setSelectedCategory("all");
                      setSelectedBranchId("all");
                    } }
                  : { label: "Add an expense", onClick: () => setIsAddSheetOpen(true) }}
              />
            </div>
          ) : (
            groupedExpenses.map((group) => (
              <section key={group.monthKey} className="flex flex-col gap-2">
                {/* Month Group Header with In/Out and Analysis Action */}
                <MonthGroupHeader
                  title={group.monthName}
                  outflow={group.outflow}
                  analysisHref="/reports"
                />

                {/* Expenses List */}
                <ul className="flex flex-col gap-2">
                  {group.expenses.map((expense) => {
                    const branchName = result.branches.find((b) => b.id === expense.branchId)?.name ?? "Branch";
                    const icon = CATEGORY_ICONS[expense.category] || <Wallet size={18} />;
                    const isSelected = activeExpense?.id === expense.id;

                    return (
                      <li
                        key={expense.id}
                        className="relative group"
                        onClickCapture={() => {
                          if (typeof window !== "undefined" && window.innerWidth >= 840) {
                            setSelectedExpenseId(expense.id);
                          }
                        }}
                      >
                        <TransactionItemRow
                          icon={icon}
                          iconBgClass="bg-rose-500/15 text-rose-400"
                          title={expense.category}
                          subtitle={`${formatTransactionTimestamp(expense.createdAtLocal)} · ${branchName}${
                            expense.note ? ` · ${expense.note}` : ""
                          }`}
                          amount={expense.amount}
                          amountPrefix="−"
                          status={expense.reversedAt ? "cancelled" : "completed"}
                          statusLabel={expense.reversedAt ? "Reversed" : undefined}
                          className={isSelected ? "md:ring-2 md:ring-brand-accent/40" : ""}
                        />
                        {canDelete && !expense.reversedAt && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget({ id: expense.id, category: expense.category });
                            }}
                            className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 sm:opacity-100 p-2 rounded-full text-on-surface-muted hover:text-danger hover:bg-danger/10 transition-all"
                            aria-label={`Delete ${expense.category} expense`}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}

          {filteredExpenses.length > visibleLimit && (
            <div ref={loadMoreRef} className="py-4 text-center text-xs text-on-surface-muted">
              Loading more expenses...
            </div>
          )}
        </div>

        {isSplitView && (
          <aside aria-label="Selected expense details" className="split-detail-pane gap-4 rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1">
            {!activeExpense ? (
              <div className="my-auto flex flex-col items-center justify-center py-12 text-center">
                <p className="text-sm font-medium text-on-surface-muted">
                  {filteredExpenses.length === 0 ? "Expenses you record appear here." : "Select an expense to view details."}
                </p>
                <button
                  type="button"
                  onClick={() => setIsAddSheetOpen(true)}
                  className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast hover:brightness-105"
                >
                  <Plus size={15} aria-hidden />
                  <span>Add expense</span>
                </button>
              </div>
            ) : (
              <>
                <div className="border-b border-outline-variant/40 pb-3">
                  <p className="text-xs font-medium text-on-surface-muted">
                    Total in view ({filteredExpenses.length} {filteredExpenses.length === 1 ? "entry" : "entries"})
                  </p>
                  <p className="mt-0.5 font-number text-2xl font-bold tabular-nums text-on-surface">
                    {formatCurrency(totalPeriodSpend)}
                  </p>
                </div>

                <div className="rounded-[var(--radius-card)] bg-surface p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                    Selected entry
                  </p>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <h2 className="text-lg font-bold text-on-surface">{activeExpense.category}</h2>
                    <span className="font-number text-lg font-bold tabular-nums text-danger">
                      −{formatCurrency(activeExpense.amount)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-on-surface-muted">
                    {formatTransactionTimestamp(activeExpense.createdAtLocal)} ·{" "}
                    {result.branches.find((b) => b.id === activeExpense.branchId)?.name ?? "Branch"}
                  </p>
                  {activeExpense.note && (
                    <p className="mt-3 rounded-xl bg-surface-container px-3 py-2 text-sm text-on-surface">
                      {activeExpense.note}
                    </p>
                  )}
                </div>

                {canDelete && !activeExpense.reversedAt && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ id: activeExpense.id, category: activeExpense.category })}
                    className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-surface px-4 text-sm font-semibold text-danger hover:bg-danger/5 transition-colors"
                  >
                    <Trash2 size={16} aria-hidden />
                    <span>Delete expense</span>
                  </button>
                )}
              </>
            )}
          </aside>
        )}
      </div>

      <FAB onClick={() => setIsAddSheetOpen(true)} label="Add expense">
        <Plus size={26} aria-hidden />
      </FAB>

      <AddExpenseSheet isOpen={isAddSheetOpen} onClose={() => setIsAddSheetOpen(false)} />

      <ConfirmDialog
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const targetId = deleteTarget.id;
          setDeleteTarget(null);
          await handleDelete(targetId);
        }}
        title="Delete expense?"
        description={`Remove this ${deleteTarget?.category ? `"${deleteTarget.category}" ` : ""}expense entry? This will permanently update your expense records.`}
        confirmLabel="Delete expense"
        cancelLabel="Cancel"
        variant="danger"
      />
    </div>
  );
}


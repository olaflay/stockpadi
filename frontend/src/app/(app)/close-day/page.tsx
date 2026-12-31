"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { db, type LocalBranch } from "@/lib/db";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { OfflineNotice } from "@/components/ui/OnlineOnlyButton";
import { SelectInput } from "@/components/ui/SelectInput";
import { ReceiptDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ErrorState } from "@/components/ui/ErrorState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { RippleButton } from "@/components/ui/Ripple";
import { formatCurrency } from "@/lib/format";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { getStartOfTodayIso } from "@/lib/date";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { BalancedIllustration } from "@/components/illustrations";
import { computeGrossProfit, computeNetProfit } from "@/features/reports/compute-profit";
import type { PaymentMethod } from "@/types/sale";
import { BackendRequestError, serverGet } from "@/platform/api/backend-client";
import { fetchReconciliationHistory, submitReconciliation, type ReconciliationRecord } from "@/features/reconciliation/reconciliation-client";
import { runSyncCycle } from "@/features/sync/SyncEngine";
import { tenantArray } from "@/lib/local-tenant";
import { resolveDefaultBranch } from "@/features/branches/resolve-default-branch";
import type { Expense } from "@/types/expense";
import type { Product } from "@/types/product";
import type { Sale } from "@/types/sale";
import { Banknote, Smartphone, CreditCard, Check, AlertTriangle, ChevronDown } from "lucide-react";

export default function CloseDayPage() {
  const user = useCurrentUser();

  // Multi-channel inputs
  const [countedCashInput, setCountedCashInput] = useState("");
  const [verifiedTransferInput, setVerifiedTransferInput] = useState("");
  const [countedPosInput, setCountedPosInput] = useState("");

  const [reconciliationBusy, setReconciliationBusy] = useState(false);
  const [reconciliationMessage, setReconciliationMessage] = useState<string | null>(null);
  const [showOfflineNotice, setShowOfflineNotice] = useState(false);
  const [reconciliationOk, setReconciliationOk] = useState(false);
  const [history, setHistory] = useState<ReconciliationRecord[]>([]);
  const [closeBranchId, setCloseBranchId] = useState<string | null>(null);

  useEffect(() => {
    // Background fetch remote reconciliation history if available
    fetchReconciliationHistory()
      .then((result) => {
        if (result?.records) {
          setHistory(result.records);
        }
      })
      .catch(() => undefined);
  }, []);

  const todayIso = getStartOfTodayIso();

  // 100% local-first live query: runs in <5ms directly against IndexedDB without network stalls
  const result = useLiveQuery(async () => {
    try {
      const todayStart = getStartOfTodayIso();
      const [sales, products, expenses, profile, branches] = await Promise.all([
        tenantArray<Sale>(db.sales.where("createdAtLocal").aboveOrEqual(todayStart)).catch(() => tenantArray<Sale>(db.sales)),
        tenantArray<Product>(db.products).catch(() => []),
        tenantArray<Expense>(db.expenses.where("createdAtLocal").aboveOrEqual(todayStart)).catch(() => tenantArray<Expense>(db.expenses)).catch(() => []),
        getActiveBusinessProfile().catch(() => undefined),
        tenantArray<LocalBranch>(db.branches).catch(() => []),
      ]);
      return {
        sales: user.accountType === "WORKER" ? (sales ?? []).filter((sale) => sale.createdByUserId === user.id) : (sales ?? []),
        products: user.accountType === "WORKER" ? [] : (products ?? []),
        expenses: user.accountType === "WORKER" ? [] : (expenses ?? []).filter((e) => !e.reversedAt),
        branches: branches ?? [],
        profile,
        error: null as string | null,
      };
    } catch (err) {
      console.error("[CloseDay] Live query error:", err);
      return {
        sales: [],
        products: [],
        expenses: [],
        branches: [],
        profile: undefined,
        error: err instanceof Error ? err.message : "Could not load today's sales.",
      };
    }
  }, [user.id, user.accountType]);

  if (!hasCapability(user, "SUBMIT_RECONCILIATION")) {
    return (
      <div>
        <ScreenHeader title="Close day" backHref="/reports" />
        <PermissionDenied requiredCapabilities={["SUBMIT_RECONCILIATION"]} />
      </div>
    );
  }

  if (result === undefined) {
    return (
      <>
        <ScreenHeader title="Close day" backHref="/reports" />
        <ReceiptDetailSkeleton rows={3} />
      </>
    );
  }

  if (result.error) {
    return (
      <div>
        <ScreenHeader title="Close day" backHref="/reports" />
        <ErrorState
          title="Couldn't load today's sales"
          message={result.error}
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }

  const multiBranchOwner = user.accountType === "BUSINESS_OWNER" && (result.branches?.length ?? 0) > 1;
  const resolvedBranchId = closeBranchId ?? resolveDefaultBranch(result.branches, user);
  const selectedBranch = result.branches?.find((branch) => branch.id === resolvedBranchId);

  const todaySales = result.sales
    .filter((sale: Sale) => !sale.voidedAt && sale.createdAtLocal >= todayIso)
    .filter((sale: Sale) => !multiBranchOwner || sale.branchId === resolvedBranchId);
  const todaySalesTotal = todaySales.reduce((sum, sale) => sum + sale.total, 0);
  const todayExpenses = result.expenses
    .filter((expense: Expense) => expense.createdAtLocal >= todayIso)
    .filter((expense: Expense) => !multiBranchOwner || expense.branchId === resolvedBranchId);
  const todayExpensesTotal = todayExpenses.reduce((sum, expense) => sum + expense.amount, 0);

  const totalByMethod = (method: PaymentMethod) =>
    todaySales.reduce(
      (sum, sale) =>
        sum +
        (sale.payments ?? [])
          .filter((payment) => payment.method === method)
          .reduce((paymentSum, payment) => paymentSum + payment.amount, 0),
      0
    );

  const expectedCashSales = totalByMethod("cash");
  const expectedNetCash = Math.max(expectedCashSales - todayExpensesTotal, 0);
  const expectedTransfer = totalByMethod("transfer");
  const expectedPos = totalByMethod("pos_terminal");
  const creditTotal = totalByMethod("credit");

  const grossProfit = computeGrossProfit(todaySales ?? [], result.products ?? []);
  const netProfit = computeNetProfit(grossProfit, todayExpenses ?? []);
  const whatsappNumber = result.profile?.whatsappNumber;

  // Counts & Variances
  const countedCash = Number(countedCashInput);
  const hasCashCount = countedCashInput.trim() !== "" && !Number.isNaN(countedCash);
  const cashVariance = hasCashCount ? countedCash - expectedNetCash : 0;

  const verifiedTransfer = Number(verifiedTransferInput);
  const hasTransferCount = verifiedTransferInput.trim() !== "" && !Number.isNaN(verifiedTransfer);
  const transferVariance = hasTransferCount ? verifiedTransfer - expectedTransfer : 0;

  const countedPos = Number(countedPosInput);
  const hasPosCount = countedPosInput.trim() !== "" && !Number.isNaN(countedPos);
  const posVariance = hasPosCount ? countedPos - expectedPos : 0;

  const hasAnyCount = hasCashCount || hasTransferCount || hasPosCount;
  const totalNetVariance =
    (hasCashCount ? cashVariance : 0) +
    (hasTransferCount ? transferVariance : 0) +
    (hasPosCount ? posVariance : 0);
  const isFullyBalanced = hasAnyCount && Math.abs(totalNetVariance) < 1.0;

  async function submitCloseDay() {
    if (!hasAnyCount || reconciliationBusy) return;
    const branchId = resolvedBranchId;

    if (!branchId) {
      setReconciliationMessage("No branch is assigned to this account.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.onLine) {
      setShowOfflineNotice(true);
      return;
    }
    setReconciliationBusy(true);
    setReconciliationMessage(null);
    setReconciliationOk(false);
    try {
      const cycle = await runSyncCycle("manual");
      const queued = (await db.outbox.toArray()).filter((item) =>
        item.businessId === user.businessId && ["pending", "syncing", "blocked", "failed", "conflict", "needs_review"].includes(item.status),
      );
      if (!cycle || cycle.pushResult.pendingRemaining > 0 || queued.length > 0) {
        throw new Error("There are unsynced or unresolved changes. Sync them before closing the day.");
      }
      const pullState = user.businessId ? await db.syncPullState.get(`${user.businessId}:session`) : undefined;
      if (!cycle.pullResult.fullySynced || !pullState?.lastCompletePullAt) {
        throw new Error("The latest server totals are not fully available. Try again after sync completes.");
      }
      const from = new Date(todayIso);
      const to = new Date();
      const summary = await serverGet<{
        sales?: Array<{ payments?: Array<{ method: PaymentMethod; amount: number }> }>;
        expenses?: Array<{ amount: number }>;
      }>(`/api/reconciliation/summary?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}&branchId=${encodeURIComponent(branchId)}`);
      const authoritativeSales = summary.sales ?? [];
      const authoritativeExpenses = summary.expenses ?? [];
      const authoritativeTotal = (method: PaymentMethod) => authoritativeSales.reduce(
        (sum, sale) => sum + (sale.payments ?? []).filter((payment) => payment.method === method).reduce((total, payment) => total + Number(payment.amount), 0),
        0,
      );
      const authoritativeCash = Math.max(authoritativeTotal("cash") - authoritativeExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0), 0);
      const authoritativeTransfer = authoritativeTotal("transfer");
      const authoritativePos = authoritativeTotal("pos_terminal");
      const authoritativeCredit = authoritativeTotal("credit");
      const authoritativeVariance = (hasCashCount ? countedCash - authoritativeCash : 0)
        + (hasTransferCount ? verifiedTransfer - authoritativeTransfer : 0)
        + (hasPosCount ? countedPos - authoritativePos : 0);
      const record = await submitReconciliation({
        branchId,
        actualCash: hasCashCount ? countedCash : authoritativeCash,
        expectedCash: authoritativeCash,
        expectedTransfer: authoritativeTransfer,
        expectedPos: authoritativePos,
        expectedCredit: authoritativeCredit,
        discrepancy: authoritativeVariance,
        note: null,
      });
      setHistory((current) => {
        const next = [record, ...current.filter((r) => r.id !== record.id)];
        return next;
      });
      setReconciliationMessage("Close day saved.");
      setReconciliationOk(true);
    } catch (error) {
      if (error instanceof BackendRequestError && error.code === "CLOSE_DAY_ALREADY_SUBMITTED") {
        setReconciliationMessage("Today's close-day for this branch is already saved. See recent close days below.");
        fetchReconciliationHistory().then((result) => setHistory(result.records)).catch(() => undefined);
      } else {
        setReconciliationMessage(error instanceof Error ? error.message : "Close day could not be submitted. Check your connection and try again.");
        setReconciliationOk(false);
      }
    } finally {
      setReconciliationBusy(false);
    }
  }

  function shareOnWhatsApp() {
    const shareMessage =
      `*Close Day Summary: ${new Date().toLocaleDateString("en-NG")}*\n` +
      `Total Sales: ${formatCurrency(todaySalesTotal)} (${todaySales.length} sales)\n` +
      `------------------------\n` +
      `• Cash in Till: Expected ${formatCurrency(expectedNetCash)}` +
      (hasCashCount ? ` | Counted ${formatCurrency(countedCash)} (${cashVariance >= 0 ? `+${formatCurrency(cashVariance)}` : `-${formatCurrency(-cashVariance)}`})` : "") +
      `\n• Bank Transfer: Expected ${formatCurrency(expectedTransfer)}` +
      (hasTransferCount ? ` | Verified ${formatCurrency(verifiedTransfer)} (${transferVariance >= 0 ? `+${formatCurrency(transferVariance)}` : `-${formatCurrency(-transferVariance)}`})` : "") +
      `\n• POS Card Slip: Expected ${formatCurrency(expectedPos)}` +
      (hasPosCount ? ` | Slip ${formatCurrency(countedPos)} (${posVariance >= 0 ? `+${formatCurrency(posVariance)}` : `-${formatCurrency(-posVariance)}`})` : "") +
      `\n• Customer Credit (Owed): ${formatCurrency(creditTotal)}\n` +
      `• Expenses: ${formatCurrency(todayExpensesTotal)}\n` +
      `------------------------\n` +
      `Est. Net Profit: ${netProfit === null ? "Unavailable (historical cost snapshot missing)" : formatCurrency(netProfit)}\n` +
      `Status: ${isFullyBalanced ? "Fully Balanced" : Math.abs(totalNetVariance) > 0 ? `Variance ${totalNetVariance > 0 ? "+" : ""}${formatCurrency(totalNetVariance)} (Difference)` : "Pending Count"}`;

    window.open(buildWhatsAppUrl(whatsappNumber, shareMessage), "_blank");
  }

  return (
    <>
    <OfflineNotice isOpen={showOfflineNotice} onClose={() => setShowOfflineNotice(false)} />
    <div className="flex flex-col gap-4 pb-12">
      <ScreenHeader title="Close day" backHref="/dashboard" />

      {/* Top Sales & Profit Overview */}
      <div className="flex flex-col gap-3 rounded-2xl depth-card p-4.5 sm:p-5">
        {multiBranchOwner ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted uppercase tracking-wide">
              Closing branch
            </span>
            <SelectInput
              id="close-day-branch"
              value={resolvedBranchId ?? ""}
              onChange={(e) => setCloseBranchId(e.target.value || null)}
            >
              {(result.branches ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </SelectInput>
            <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
              Totals below cover {selectedBranch?.name ?? "the selected branch"} only. Close each branch separately.
            </span>
          </div>
        ) : (
          selectedBranch && (
            <p className="text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
              Closing {selectedBranch.name} today.
            </p>
          )
        )}
        <div className="flex justify-between items-center">
          <span className="text-on-surface-muted text-[length:var(--font-size-body)]">Today&apos;s total sales</span>
          <span className="font-number text-[length:var(--font-size-title)] font-bold tabular-nums text-on-surface">{formatCurrency(todaySalesTotal)}</span>
        </div>
        <div className="flex justify-between text-[length:var(--font-size-caption)] text-on-surface-muted">
          <span>Transactions: <span className="font-number tabular-nums">{todaySales.length}</span></span>
          <span>Expenses: −<span className="font-number tabular-nums">{formatCurrency(todayExpensesTotal)}</span></span>
        </div>
        <hr className="border-border/60" />
        <div className="flex justify-between items-center">
          <span className="text-[length:var(--font-size-body)] text-on-surface-muted">Estimated net profit</span>
          <span className={`font-number text-[length:var(--font-size-body-lg)] font-bold tabular-nums ${netProfit !== null && netProfit >= 0 ? "text-success" : "text-danger"}`}>
            {netProfit === null ? "Unavailable" : formatCurrency(netProfit)}
          </span>
        </div>
      </div>

      {/* Multi-Channel Balancing Section */}
      <h2 className="text-base sm:text-lg font-bold text-on-surface px-1">
        Balance your channels
      </h2>

      {/* 1. Cash in Till */}
      <div className="flex flex-col gap-2.5 rounded-2xl depth-card p-4 sm:p-4.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent depth-bubble">
              <Banknote className="h-4.5 w-4.5" />
            </div>
            <span className="text-sm font-semibold text-on-surface">
              Physical cash in drawer
            </span>
          </div>
          <span className="text-xs font-medium text-on-surface-muted">
            Expected: {formatCurrency(expectedNetCash)}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-2 mt-1">
          <input
            type="number"
            aria-label="Physical cash counted in drawer"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={countedCashInput}
            onChange={(e) => setCountedCashInput(e.target.value)}
            placeholder={`e.g. ${expectedNetCash}`}
            className="min-w-0 flex-1 min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-surface-container-low px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent/20"
          />
          <button
            type="button"
            onClick={() => setCountedCashInput(expectedNetCash.toString())}
            aria-label="Set physical cash matching expected total"
            className="shrink-0 whitespace-nowrap min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-brand-accent/10 px-3.5 text-xs font-semibold text-brand-accent hover:bg-brand-accent/20 transition-colors"
          >
            Matches
          </button>
        </div>

        {hasCashCount && (
          <div className="flex items-center gap-1.5 text-xs font-medium">
            {Math.abs(cashVariance) < 0.5 ? (
              <span className="text-success flex items-center gap-1">
                <Check className="h-3.5 w-3.5" /> Cash is balanced
              </span>
            ) : (
              <span className={cashVariance > 0 ? "text-warning" : "text-danger"}>
                {cashVariance > 0 ? `+${formatCurrency(cashVariance)} extra cash` : `${formatCurrency(cashVariance)} short`}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 2. Bank Transfers */}
      <div className="flex flex-col gap-2.5 rounded-2xl depth-card p-4 sm:p-4.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent depth-bubble">
              <Smartphone className="h-4.5 w-4.5" />
            </div>
            <span className="text-sm font-semibold text-on-surface">
              Bank transfers (OPay, PalmPay, bank)
            </span>
          </div>
          <span className="text-xs font-medium text-on-surface-muted">
            Expected: {formatCurrency(expectedTransfer)}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-2 mt-1">
          <input
            type="number"
            aria-label="Verified bank transfer alerts total"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={verifiedTransferInput}
            onChange={(e) => setVerifiedTransferInput(e.target.value)}
            placeholder={`e.g. ${expectedTransfer}`}
            className="min-w-0 flex-1 min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-surface-container-low px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent/20"
          />
          <button
            type="button"
            onClick={() => setVerifiedTransferInput(expectedTransfer.toString())}
            aria-label="Set bank transfers matching expected total"
            className="shrink-0 whitespace-nowrap min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-brand-accent/10 px-3.5 text-xs font-semibold text-brand-accent hover:bg-brand-accent/20 transition-colors"
          >
            Matches
          </button>
        </div>

        {hasTransferCount && (
          <div className="flex items-center gap-1.5 text-xs font-medium">
            {Math.abs(transferVariance) < 0.5 ? (
              <span className="text-success flex items-center gap-1">
                <Check className="h-3.5 w-3.5" /> Transfers verified
              </span>
            ) : (
              <span className={transferVariance > 0 ? "text-warning" : "text-danger"}>
                {transferVariance > 0 ? `+${formatCurrency(transferVariance)} extra transfer` : `${formatCurrency(transferVariance)} missing alert`}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 3. POS Card Terminal */}
      {expectedPos > 0 && (
        <div className="flex flex-col gap-2.5 rounded-2xl depth-card p-4 sm:p-4.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent depth-bubble">
                <CreditCard className="h-4.5 w-4.5" />
              </div>
              <span className="text-sm font-semibold text-on-surface">
                POS Terminal Slip Total
              </span>
            </div>
            <span className="text-xs font-medium text-on-surface-muted">
              Expected: {formatCurrency(expectedPos)}
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-2 mt-1">
            <input
              type="number"
              aria-label="Counted POS terminal slip total"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={countedPosInput}
              onChange={(e) => setCountedPosInput(e.target.value)}
              placeholder={`e.g. ${expectedPos}`}
              className="min-w-0 flex-1 min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-surface-container-low px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent/20"
            />
            <button
              type="button"
              onClick={() => setCountedPosInput(expectedPos.toString())}
              aria-label="Set POS card slip matching expected total"
              className="shrink-0 whitespace-nowrap min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-brand-accent/10 px-3.5 text-xs font-semibold text-brand-accent hover:bg-brand-accent/20 transition-colors"
            >
              Matches
            </button>
          </div>

          {hasPosCount && (
            <div className="flex items-center gap-1.5 text-xs font-medium">
              {Math.abs(posVariance) < 0.5 ? (
                <span className="text-success flex items-center gap-1">
                  <Check className="h-3.5 w-3.5" /> POS slip balanced
                </span>
              ) : (
                <span className={posVariance > 0 ? "text-warning" : "text-danger"}>
                  {posVariance > 0 ? `+${formatCurrency(posVariance)} extra` : `${formatCurrency(posVariance)} short`}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Overall Reconciliation Status Badge */}
      {hasAnyCount && (
        <div
          className={`flex items-center gap-3 rounded-[var(--radius-card)] p-4 border ${
            isFullyBalanced
              ? "bg-brand-accent/10 border-brand-accent/30 text-on-surface"
              : "bg-warning-container border-warning/30 text-on-warning-container"
          }`}
        >
          {isFullyBalanced ? (
            <BalancedIllustration className="h-10 w-10 shrink-0" />
          ) : (
            <AlertTriangle className="h-7 w-7 text-warning shrink-0" />
          )}
          <div>
            <p className="font-bold text-[length:var(--font-size-body)]">
              {isFullyBalanced ? "All payments balanced" : "Difference found"}
            </p>
            <p className="text-[length:var(--font-size-caption)] opacity-90">
              {isFullyBalanced
                ? "Cash in hand and bank transfers match your sales."
                : `Difference is ${totalNetVariance > 0 ? "+" : ""}${formatCurrency(totalNetVariance)}.`}
            </p>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col gap-3 pt-2">
        <RippleButton
          type="button"
          onClick={submitCloseDay}
          disabled={!hasAnyCount || reconciliationBusy}
          className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-brand-accent px-5 text-[length:var(--font-size-body-lg)] font-bold text-brand-accent-contrast disabled:opacity-50 hover:opacity-95 transition-opacity"
        >
          {reconciliationBusy ? "Saving close day..." : "Save Close Day"}
        </RippleButton>

        {reconciliationMessage && (
          <p className={`text-center text-[length:var(--font-size-caption)] font-medium ${reconciliationOk ? "text-success" : "text-danger"}`}>
            {reconciliationMessage}
          </p>
        )}

        <RippleButton
          type="button"
          onClick={shareOnWhatsApp}
          className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] border border-border bg-surface px-5 text-[length:var(--font-size-body)] font-semibold text-on-surface hover:bg-surface-container transition-colors"
        >
          Share Summary on WhatsApp
        </RippleButton>
      </div>

      {/* Compressible Recent Close Days History (Zero page drain & minimal cognitive load) */}
      {history.length > 0 && (
        <details className="group mt-2 rounded-2xl bg-surface-container-low p-3.5 transition-all">
          <summary className="flex items-center justify-between cursor-pointer list-none font-semibold text-xs text-on-surface select-none">
            <span>Recent close days ({history.length} on record)</span>
            <ChevronDown size={16} className="text-on-surface-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-3 flex flex-col gap-2 pt-2 border-t border-border/40">
            {history.slice(0, 5).map((record) => (
              <div
                key={record.id}
                className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5 text-xs border border-border/30"
              >
                <span className="font-semibold text-on-surface">{record.business_date}</span>
                <span className="text-on-surface-muted font-number tabular-nums">
                  Cash {formatCurrency(record.actual_cash)} · Diff {formatCurrency(record.discrepancy)}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
    </>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Ban, RotateCcw, Share2 } from "lucide-react";
import { db, type LocalCustomer, type LocalUser } from "@/lib/db";
import { tenantGet } from "@/lib/local-tenant";
import { formatCurrency } from "@/lib/format";
import { formatTransactionTimestamp } from "@/lib/date";
import { useCurrentUser, hasAccountType } from "@/features/auth/use-current-user";
import { BUSINESS_MANAGEMENT_ACCOUNT_TYPES } from "@/features/auth/authorization";
import { useOnlineStatus } from "@/lib/use-online-status";
import { voidSale, VoidSaleError } from "@/features/pos/void-sale";
import { refundSale, RefundSaleError } from "@/features/pos/refund-sale";
import { useToast } from "@/components/ui/Toast";
import { OnlineOnlyButton } from "@/components/ui/OnlineOnlyButton";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TextInput } from "@/components/ui/TextInput";
import type { PaymentMethod, Sale } from "@/types/sale";

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  transfer: "Transfer",
  pos_terminal: "POS",
  credit: "Credit",
};

/** Persistent desktop/tablet receipt pane supporting share, void, and refund inline. */
export function SaleDetailPanel({ sale }: { sale: Sale }) {
  const user = useCurrentUser();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();

  const [voiding, setVoiding] = useState(false);
  const [showVoidConfirm, setShowVoidConfirm] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [clientRefundId] = useState(() => crypto.randomUUID());

  const customer = useLiveQuery(
    async () => (sale.customerId ? tenantGet<LocalCustomer>(db.customers, sale.customerId) : undefined),
    [sale.customerId],
  );
  const seller = useLiveQuery(
    async () => (sale.createdByUserId ? tenantGet<LocalUser>(db.localUsers, sale.createdByUserId) : undefined),
    [sale.createdByUserId],
  );
  const outboxEntry = useLiveQuery(() => tenantGet<{ status?: string }>(db.outbox, sale.id), [sale.id]);

  const canManageSale = !sale.voidedAt && hasAccountType(user, BUSINESS_MANAGEMENT_ACCOUNT_TYPES);
  const syncLabel = !outboxEntry
    ? "Saved"
    : outboxEntry.status === "failed"
      ? "Needs attention"
      : "Saving…";

  async function executeVoid() {
    setVoiding(true);
    try {
      await voidSale({ saleId: sale.id, branchId: sale.branchId });
      showToast("Sale cancelled. Stock restored.", "success");
      setShowVoidConfirm(false);
    } catch (err) {
      showToast(err instanceof VoidSaleError ? err.message : "Couldn't void this sale.", "danger");
    } finally {
      setVoiding(false);
    }
  }

  async function handleRefund() {
    if (!refundReason.trim()) {
      showToast("Please enter a reason for the refund.", "danger");
      return;
    }
    setRefunding(true);
    try {
      await refundSale({
        clientRefundId,
        saleId: sale.id,
        branchId: sale.branchId,
        reason: refundReason.trim(),
        items: sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
        payments: sale.payments.map((p) => ({ method: p.method, amount: p.amount })),
      });
      setShowRefundModal(false);
      setRefundReason("");
      showToast("Refund processed. Stock restored.", "success");
    } catch (err) {
      showToast(err instanceof RefundSaleError ? err.message : "Couldn't process refund.", "danger");
    } finally {
      setRefunding(false);
    }
  }

  return (
    <>
      <div className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-on-surface-muted">
            Receipt #{sale.id.slice(0, 8)} · {syncLabel}
          </p>
          <h2 className="mt-0.5 font-number text-2xl font-bold tabular-nums text-on-surface">
            {formatCurrency(sale.total)}
          </h2>
          <p className="mt-0.5 text-xs text-on-surface-muted">
            {formatTransactionTimestamp(sale.createdAtLocal)} · Sold by{" "}
            {sale.createdByName ?? seller?.fullName ?? (sale.createdByUserId === user.id ? "you" : "staff")}
          </p>
        </div>
        {sale.voidedAt && (
          <span className="shrink-0 rounded-full bg-danger-container px-2.5 py-1 text-xs font-semibold text-on-danger-container">
            Voided
          </span>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-on-surface-muted">Items</h3>
        {sale.items.length > 0 ? (
          <ul className="divide-y divide-outline-variant/30">
            {sale.items.map((item, idx) => (
              <li key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <Link
                    href={`/products?selected=${encodeURIComponent(item.productId)}`}
                    className="block truncate font-medium text-on-surface hover:text-brand-accent hover:underline"
                  >
                    {item.productNameSnapshot || "Item"}
                  </Link>
                  <p className="font-number text-xs tabular-nums text-on-surface-muted">
                    {item.quantity} × {formatCurrency(item.unitPrice)}
                  </p>
                </div>
                <span className="shrink-0 font-number font-semibold tabular-nums text-on-surface">
                  {formatCurrency(item.quantity * item.unitPrice - item.discount)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-on-surface-muted">No item breakdown recorded.</p>
        )}
      </div>

      <div className="border-t border-outline-variant/40 pt-3 text-sm">
        <div className="flex justify-between text-on-surface-muted">
          <span>Subtotal</span>
          <span className="font-number tabular-nums">{formatCurrency(sale.subtotal)}</span>
        </div>
        {sale.discount > 0 && (
          <div className="mt-1 flex justify-between text-on-surface-muted">
            <span>Discount</span>
            <span className="font-number tabular-nums">−{formatCurrency(sale.discount)}</span>
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {sale.payments.map((payment, idx) => (
            <span key={`${payment.method}-${idx}`} className="rounded-full bg-surface-container px-2.5 py-1 text-xs font-medium text-on-surface">
              {PAYMENT_LABELS[payment.method] ?? payment.method}: {formatCurrency(payment.amount)}
            </span>
          ))}
        </div>
        {customer && (
          <p className="mt-2 text-xs text-on-surface-muted">
            Owed by{" "}
            <Link
              href={`/contacts?tab=debtors&selected=${encodeURIComponent(customer.id)}`}
              className="font-semibold text-on-surface hover:text-brand-accent hover:underline"
            >
              {customer.name}
            </Link>
          </p>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2 pt-2">
        <RippleLink
          href={`/sales/${sale.id}/share`}
          className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast hover:opacity-95"
        >
          <Share2 size={16} aria-hidden />
          <span>Share receipt</span>
        </RippleLink>
        {canManageSale && (
          <div className="grid grid-cols-2 gap-2">
            <OnlineOnlyButton
              type="button"
              onClick={() => setShowRefundModal(true)}
              disabled={refunding || voiding}
              title={!isOnline ? "Refunding requires internet" : undefined}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-warning-container px-3 text-xs font-semibold text-on-warning-container hover:brightness-95 disabled:opacity-50"
            >
              <RotateCcw size={14} aria-hidden />
              <span>{isOnline ? "Refund" : "Offline"}</span>
            </OnlineOnlyButton>
            <OnlineOnlyButton
              type="button"
              onClick={() => setShowVoidConfirm(true)}
              disabled={voiding || refunding}
              title={!isOnline ? "Voiding requires internet" : undefined}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-danger-container px-3 text-xs font-semibold text-on-danger-container hover:brightness-95 disabled:opacity-50"
            >
              <Ban size={14} aria-hidden />
              <span>{voiding ? "Voiding…" : isOnline ? "Void sale" : "Offline"}</span>
            </OnlineOnlyButton>
          </div>
        )}
      </div>

      {showRefundModal && (
        <Modal isOpen={showRefundModal} onClose={() => setShowRefundModal(false)} title="Refund sale">
          <div className="flex flex-col gap-4">
            <p className="text-sm text-on-surface-muted">
              Processing a refund will return all items to inventory stock and reverse{" "}
              <strong className="text-on-surface">{formatCurrency(sale.total)}</strong>.
            </p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="side-refund-reason" className="text-xs font-medium text-on-surface">
                Reason for refund <span className="text-danger">*</span>
              </label>
              <TextInput
                id="side-refund-reason"
                type="text"
                placeholder="e.g. Defective item, customer return"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </div>
            <div className="flex gap-2.5">
              <RippleButton
                type="button"
                onClick={() => setShowRefundModal(false)}
                className="min-h-11 flex-1 rounded-[var(--radius-control)] bg-surface-container-high text-sm font-semibold text-on-surface"
              >
                Cancel
              </RippleButton>
              <OnlineOnlyButton
                type="button"
                onClick={handleRefund}
                disabled={refunding || !refundReason.trim()}
                className="min-h-11 flex-1 rounded-[var(--radius-control)] bg-brand-accent text-sm font-semibold text-brand-accent-contrast disabled:opacity-50"
              >
                {refunding ? "Processing…" : "Confirm refund"}
              </OnlineOnlyButton>
            </div>
          </div>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={showVoidConfirm}
        onClose={() => setShowVoidConfirm(false)}
        onConfirm={executeVoid}
        isBusy={voiding}
        title="Void this sale?"
        description="All items will be returned to inventory and this sale will be marked void. This cannot be undone."
        confirmLabel="Void sale"
        cancelLabel="Keep sale"
        variant="danger"
      />
    </>
  );
}

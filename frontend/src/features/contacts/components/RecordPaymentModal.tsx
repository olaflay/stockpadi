"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { TextInput } from "@/components/ui/TextInput";
import { RippleButton } from "@/components/ui/Ripple";
import { useToast } from "@/components/ui/Toast";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { recordCreditPayment } from "@/features/customers/record-payment";
import { formatCurrency } from "@/lib/format";

export interface RecordPaymentModalProps {
  customerId: string;
  customerName: string;
  currentBalance: number;
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

function RecordPaymentForm({
  customerId,
  currentBalance,
  onClose,
  onSaved,
}: {
  customerId: string;
  currentBalance: number;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const user = useCurrentUser();
  const { showToast } = useToast();
  const safeBalance = Math.max(currentBalance, 0);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      showToast("Enter a valid amount.", "danger");
      return;
    }

    setBusy(true);
    try {
      await recordCreditPayment({
        customerId,
        amount: parsedAmount,
        note: note.trim() || null,
        createdByUserId: user.id,
        actor: user,
      });
      showToast("Payment recorded", "success");
      onSaved?.();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't record payment.", "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="rounded-2xl bg-credit-container p-4 text-center text-on-credit-container">
        <span className="text-[length:var(--font-size-caption)] font-medium opacity-80">
          Current balance owed
        </span>
        <p className="mt-0.5 font-number text-2xl font-bold tabular-nums">
          {formatCurrency(safeBalance)}
        </p>
      </div>

      {safeBalance > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAmount(String(safeBalance))}
            className="min-h-[var(--filter-control-height)] rounded-full bg-secondary-container px-3.5 text-xs font-semibold text-on-secondary-container transition-colors hover:brightness-95"
          >
            Pay full balance ({formatCurrency(safeBalance)})
          </button>
        </div>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-[length:var(--font-size-label)] font-medium text-on-surface-muted">
          Amount received *
        </span>
        <TextInput
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
          placeholder={safeBalance > 0 ? `e.g. ${safeBalance}` : "e.g. 5000"}
          inputMode="decimal"
          autoFocus
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[length:var(--font-size-label)] font-medium text-on-surface-muted">
          Note (optional)
        </span>
        <TextInput
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Cash or bank transfer"
        />
      </label>

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[var(--touch-target-min)] flex-1 rounded-[var(--radius-control)] bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
        >
          Cancel
        </button>
        <RippleButton
          type="submit"
          disabled={busy || !amount || Number(amount) <= 0}
          className="min-h-[var(--touch-target-min)] flex-1 rounded-[var(--radius-control)] bg-brand-accent px-5 text-sm font-semibold text-brand-accent-contrast transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          {busy ? "Saving..." : "Save payment"}
        </RippleButton>
      </div>
    </form>
  );
}

/**
 * Shared modal/bottom sheet for recording a debtor repayment against the append-only ledger.
 */
export function RecordPaymentModal({
  customerId,
  customerName,
  currentBalance,
  isOpen,
  onClose,
  onSaved,
}: RecordPaymentModalProps) {
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Record payment: ${customerName}`}
      variant="sheet"
    >
      <RecordPaymentForm
        key={`${customerId}-${currentBalance}`}
        customerId={customerId}
        currentBalance={currentBalance}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Modal>
  );
}

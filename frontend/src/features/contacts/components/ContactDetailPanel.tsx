"use client";

import Link from "next/link";
import {
  ChevronRight,
  Clock,
  MessageCircle,
  Phone,
  Share2,
  ShoppingCart,
} from "lucide-react";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";
import { getAgingBucket } from "@/features/customers/credit";
import type { CustomerCreditMovement } from "@/lib/db";
import { formatRelativeTime } from "@/lib/date";
import { formatCurrency } from "@/lib/format";
import { formatDisplayPhone } from "@/lib/phone";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import type { ContactRow } from "../contacts-filter";

interface ContactDetailPanelProps {
  contact: ContactRow;
  businessName: string;
  movements: CustomerCreditMovement[];
  canRecordPayment: boolean;
  canReceiveStock: boolean;
  onRecordPayment?: () => void;
  onSendReminder?: () => void;
  onShareStatement?: () => void;
  onNavigate?: () => void;
  showFullLedgerLink?: boolean;
  maxMovements?: number;
}

function formatMovementDate(iso: string): string {
  const dateObj = new Date(iso);
  if (!Number.isFinite(dateObj.getTime())) return formatRelativeTime(iso);
  return dateObj.toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Shared contact, debt balance, quick actions, and ledger history panel.
 * Rendered inside both the tablet/desktop split detail pane and the mobile contact sheet.
 */
export function ContactDetailPanel({
  contact,
  businessName,
  movements,
  canRecordPayment,
  canReceiveStock,
  onRecordPayment,
  onSendReminder,
  onShareStatement,
  onNavigate,
  showFullLedgerLink = true,
  maxMovements = 20,
}: ContactDetailPanelProps) {
  const isDebtor = contact.balance > 0;
  const isCustomer = contact.kinds.includes("customer");
  const isSupplier = contact.kinds.includes("supplier");
  const aging =
    isDebtor && (contact.debtAgeDays ?? 0) >= 0
      ? getAgingBucket(contact.debtAgeDays ?? 0)
      : null;
  const visibleMovements = movements.slice(0, maxMovements);

  function handleDirectWhatsApp() {
    if (!contact.phone) return;
    const message = isSupplier
      ? `Hello ${contact.name}, this is ${businessName} reaching out regarding inventory supply.`
      : `Hello ${contact.name}, thank you for choosing ${businessName}!`;
    window.open(buildWhatsAppUrl(contact.phone, message), "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Identity Header */}
      <div className="flex items-start gap-3.5">
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-bold ${
            isDebtor
              ? "bg-credit-container text-on-credit-container"
              : "bg-secondary-container text-on-secondary-container"
          }`}
        >
          {contact.name.charAt(0).toUpperCase()}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold tracking-tight text-on-surface">
            {contact.name}
          </h2>
          <p className="mt-0.5 font-number text-xs text-on-surface-muted">
            {contact.phone ? formatDisplayPhone(contact.phone) : "No phone number recorded"}
          </p>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {isCustomer && (
              <span className="inline-flex items-center rounded-full bg-surface-container-high px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-medium text-on-surface">
                Customer
              </span>
            )}
            {isSupplier && (
              <span className="inline-flex items-center rounded-full bg-info-container px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-semibold text-on-info-container">
                Supplier
              </span>
            )}
            {aging && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-semibold ${aging.colorClass}`}
              >
                <Clock size={11} aria-hidden />
                <span>{aging.label}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Balance Card & Direct Debtor Actions */}
      {contact.customerId && (
        <div
          className={`rounded-2xl p-4 ${
            isDebtor
              ? "bg-credit-container text-on-credit-container"
              : "bg-surface-container text-on-surface"
          }`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-medium opacity-80">
                {isDebtor ? "Balance owed to you" : "Account balance"}
              </p>
              <p className="mt-0.5 font-number text-2xl font-bold tabular-nums sm:text-[1.75rem]">
                {formatCurrency(Math.max(contact.balance, 0))}
              </p>
            </div>
            {!isDebtor && (
              <span className="rounded-full bg-success-container px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-semibold text-on-success-container">
                Cleared
              </span>
            )}
          </div>

          {(isDebtor || (onShareStatement && visibleMovements.length > 0)) && (
            <div className="mt-3.5 flex flex-col gap-2">
              {isDebtor && canRecordPayment && onRecordPayment && (
                <RippleButton
                  type="button"
                  onClick={onRecordPayment}
                  className="flex min-h-[var(--touch-target-min)] w-full items-center justify-center rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast transition-opacity hover:opacity-95"
                >
                  Record payment
                </RippleButton>
              )}
              {(isDebtor && onSendReminder) || (onShareStatement && (isDebtor || visibleMovements.length > 0)) ? (
                <div className="flex flex-wrap gap-2">
                  {isDebtor && onSendReminder && (
                    <RippleButton
                      type="button"
                      onClick={onSendReminder}
                      className="flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] bg-surface-container-lowest px-3.5 text-xs font-semibold text-on-surface shadow-2xs transition-colors hover:bg-surface-container-high"
                    >
                      <MessageCircle size={15} className="shrink-0" aria-hidden />
                      <span>Remind</span>
                    </RippleButton>
                  )}
                  {onShareStatement && (isDebtor || visibleMovements.length > 0) && (
                    <RippleButton
                      type="button"
                      onClick={onShareStatement}
                      aria-label={`Share debt statement for ${contact.name}`}
                      className="flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] bg-surface-container-high px-3.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
                    >
                      <Share2 size={15} className="shrink-0" aria-hidden />
                      <span>Statement</span>
                    </RippleButton>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}

      {/* Quick Phone / WhatsApp / Supplier Shortcuts */}
      {(contact.phone || (isSupplier && canReceiveStock)) && (
        <div className="flex flex-wrap gap-2">
          {contact.phone && !isDebtor && (
            <RippleButton
              type="button"
              onClick={handleDirectWhatsApp}
              className="flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] bg-success-container px-3.5 text-xs font-semibold text-on-success-container transition-colors hover:brightness-95"
            >
              <MessageCircle size={16} className="shrink-0" aria-hidden />
              <span>WhatsApp</span>
            </RippleButton>
          )}
          {contact.phone && (
            <a
              href={`tel:${contact.phone}`}
              className="flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] bg-surface-container-high px-3.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
            >
              <Phone size={15} className="shrink-0" aria-hidden />
              <span>Call</span>
            </a>
          )}
          {isSupplier && canReceiveStock && (
            <RippleLink
              href="/purchases/new"
              onClick={onNavigate}
              className="flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] bg-info-container px-3.5 text-xs font-semibold text-on-info-container transition-colors hover:brightness-95"
            >
              <ShoppingCart size={15} className="shrink-0" aria-hidden />
              <span>Record purchase</span>
            </RippleLink>
          )}
        </div>
      )}

      {/* Credit & Repayment History */}
      {contact.customerId && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
              Recent activity
            </h3>
            {showFullLedgerLink && (
              <Link
                href={`/customers/${contact.customerId}`}
                onClick={onNavigate}
                className="inline-flex min-h-8 items-center gap-0.5 text-xs font-semibold text-brand-accent hover:underline"
              >
                <span>Full ledger</span>
                <ChevronRight size={14} aria-hidden />
              </Link>
            )}
          </div>

          {visibleMovements.length === 0 ? (
            <div className="rounded-2xl bg-surface-container px-4 py-5 text-center text-xs text-on-surface-muted">
              No credit or repayment activity recorded yet.
            </div>
          ) : (
            <ul className="divide-y divide-outline-variant/30 overflow-hidden rounded-2xl bg-surface-container">
              {visibleMovements.map((move) => {
                const isDebtAdded = move.amountDelta > 0;
                const rowBody = (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-on-surface">
                        {isDebtAdded ? "Credit sale" : "Payment received"}
                      </p>
                      <p className="truncate text-[length:var(--font-size-caption)] text-on-surface-muted">
                        {formatMovementDate(move.createdAtLocal)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-number text-xs font-bold tabular-nums ${
                        isDebtAdded ? "text-credit" : "text-success"
                      }`}
                    >
                      {isDebtAdded ? "+" : "-"}
                      {formatCurrency(Math.abs(move.amountDelta))}
                    </span>
                  </>
                );

                if (isDebtAdded && move.sourceReferenceId) {
                  return (
                    <li key={move.id}>
                      <RippleLink
                        href={`/sales/${move.sourceReferenceId}`}
                        onClick={onNavigate}
                        className="flex min-h-[var(--touch-target-min)] items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface-container-high/50"
                      >
                        {rowBody}
                      </RippleLink>
                    </li>
                  );
                }

                return (
                  <li
                    key={move.id}
                    className="flex min-h-[var(--touch-target-min)] items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    {rowBody}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

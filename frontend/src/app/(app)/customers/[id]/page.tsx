"use client";

import { use, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Clock, MessageCircle, Phone, Share2 } from "lucide-react";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { db } from "@/lib/db";
import { getAgingBucket, getCustomerCreditBalance, getCustomerDebtAges } from "@/features/customers/credit";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { formatCurrency } from "@/lib/format";
import { formatDisplayPhone } from "@/lib/phone";
import { tenantArray, tenantGet } from "@/lib/local-tenant";
import { getBrandingConfig } from "@/config/branding";
import type { LocalCustomer, CustomerCreditMovement } from "@/lib/db";
import { RecordPaymentModal } from "@/features/contacts/components/RecordPaymentModal";
import { ShareStatementModal } from "@/features/contacts/components/ShareStatementModal";
import { SendDebtorReminderModal } from "@/features/contacts/components/SendDebtorReminderModal";
import { DebtorMessageModal } from "@/features/contacts/components/DebtorMessageModal";
import type { ContactRow } from "@/features/contacts/contacts-filter";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function CustomerDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const user = useCurrentUser();
  const canRecordPayment = hasCapability(user, "RECORD_REPAYMENT");

  const [recording, setRecording] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const result = useLiveQuery(async () => {
    try {
      const [customer, movements, balance, debtAges, profile] = await Promise.all([
        tenantGet<LocalCustomer>(db.customers, id),
        tenantArray<CustomerCreditMovement>(
          db.customerCreditMovements.where("customerId").equals(id),
        ),
        getCustomerCreditBalance(id),
        getCustomerDebtAges(),
        getActiveBusinessProfile(),
      ]);
      setLoadError(null);
      return {
        customer,
        movements,
        balance,
        debtAgeDays: debtAges.get(id) ?? 0,
        profile,
      };
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load this customer.");
      return undefined;
    }
  }, [id]);

  if (!hasCapability(user, "VIEW_CUSTOMERS")) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <ScreenHeader title="Customer ledger" backHref="/contacts" />
        <PermissionDenied requiredCapabilities={["VIEW_CUSTOMERS"]} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <ScreenHeader title="Customer ledger" backHref="/contacts" />
        <ErrorState
          message="Couldn't load this customer's ledger."
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }

  if (result === undefined) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        <ScreenHeader title="Customer ledger" backHref="/contacts" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
    );
  }

  const { customer, movements, balance, debtAgeDays, profile } = result;

  if (!customer) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <ScreenHeader title="Customer ledger" backHref="/contacts" />
        <EmptyState
          scene="contacts"
          title="Customer not found"
          description="This customer may have been removed or belongs to another business."
          action={{ label: "Back to contacts", href: "/contacts" }}
        />
      </div>
    );
  }

  const shopName = profile?.name?.trim() || getBrandingConfig().businessName;
  const safeBalance = Math.max(balance, 0);
  const isDebtor = safeBalance > 0;
  const aging = isDebtor && debtAgeDays >= 0 ? getAgingBucket(debtAgeDays) : null;
  const sortedMovements = [...movements].sort((a, b) =>
    b.createdAtLocal.localeCompare(a.createdAtLocal),
  );

  const contactRow: ContactRow = {
    id: `customer:${customer.id}`,
    customerId: customer.id,
    name: customer.name,
    phone: customer.phone,
    kinds: ["customer"],
    balance: safeBalance,
    debtAgeDays,
    updatedAt: customer.updatedAt,
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 pb-12">
      <ScreenHeader title={customer.name} backHref="/contacts" />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] md:items-start">
        {/* Left / Top Summary & Actions */}
        <div className="flex flex-col gap-4">
          <div
            className={`rounded-[var(--radius-focus-block)] p-5 ${
              isDebtor
                ? "bg-credit-container text-on-credit-container"
                : "bg-surface-container text-on-surface"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium opacity-80">
                {isDebtor ? "Balance owed" : "Account balance"}
              </p>
              {aging ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[length:var(--font-size-caption)] font-semibold ${aging.colorClass}`}
                >
                  <Clock size={11} aria-hidden />
                  <span>{aging.label}</span>
                </span>
              ) : (
                <span className="rounded-full bg-success-container px-2 py-0.5 text-[length:var(--font-size-caption)] font-semibold text-on-success-container">
                  Cleared
                </span>
              )}
            </div>

            <p className="mt-1 font-number text-[length:var(--font-size-display)] font-bold tabular-nums">
              {formatCurrency(safeBalance)}
            </p>

            {customer.phone && (
              <p className="mt-1 font-number text-xs opacity-80">
                {formatDisplayPhone(customer.phone)}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2 print:hidden">
            {canRecordPayment && isDebtor && (
              <RippleButton
                type="button"
                onClick={() => setRecording(true)}
                className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast transition-opacity hover:opacity-95"
              >
                Record payment
              </RippleButton>
            )}

            <div className="grid grid-cols-2 gap-2">
              <RippleButton
                type="button"
                onClick={() => setReminderOpen(true)}
                disabled={!customer.phone}
                aria-label={`Send payment reminder to ${customer.name}`}
                className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-secondary-container px-3 text-xs font-semibold text-on-secondary-container transition-colors hover:brightness-95 disabled:opacity-50"
              >
                <MessageCircle size={16} aria-hidden />
                <span>Remind</span>
              </RippleButton>

              {customer.phone ? (
                <a
                  href={`tel:${customer.phone}`}
                  className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-surface-container-high px-3 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
                >
                  <Phone size={15} aria-hidden />
                  <span>Call</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-surface-container px-3 text-xs font-semibold text-on-surface-muted opacity-50"
                >
                  <Phone size={15} aria-hidden />
                  <span>No phone</span>
                </button>
              )}
            </div>

            <RippleButton
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label={`Share debt statement for ${customer.name}`}
              className="flex min-h-[var(--touch-target-min)] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
            >
              <Share2 size={16} aria-hidden />
              <span>Share debt statement</span>
            </RippleButton>
          </div>
        </div>

        {/* Right / Bottom Ledger History */}
        <section aria-labelledby="customer-ledger-history" className="flex flex-col gap-2.5">
          <h2
            id="customer-ledger-history"
            className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted"
          >
            Ledger history ({sortedMovements.length})
          </h2>

          {sortedMovements.length === 0 ? (
            <div className="rounded-2xl bg-surface-container-low px-4 py-8 text-center text-sm text-on-surface-muted">
              No credit sales or repayments recorded yet.
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant/30 overflow-hidden rounded-2xl bg-surface-container-low">
              {sortedMovements.map((movement) => {
                const isDebtAdded = movement.amountDelta > 0;
                const formattedDate = new Date(movement.createdAtLocal).toLocaleString("en-NG", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                });

                const rowContent = (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-on-surface">
                        {isDebtAdded ? "Credit sale" : "Payment received"}
                      </p>
                      <p className="mt-0.5 truncate text-[length:var(--font-size-caption)] text-on-surface-muted">
                        {formattedDate}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-number text-sm font-bold tabular-nums ${
                        isDebtAdded ? "text-credit" : "text-success"
                      }`}
                    >
                      {isDebtAdded ? "+" : "-"}
                      {formatCurrency(Math.abs(movement.amountDelta))}
                    </span>
                  </>
                );

                if (isDebtAdded && movement.sourceReferenceId) {
                  return (
                    <li key={movement.id}>
                      <RippleLink
                        href={`/sales/${movement.sourceReferenceId}`}
                        className="flex min-h-[var(--touch-target-min)] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-container-high/50"
                      >
                        {rowContent}
                      </RippleLink>
                    </li>
                  );
                }

                return (
                  <li
                    key={movement.id}
                    className="flex min-h-[var(--touch-target-min)] items-center justify-between gap-3 px-4 py-3"
                  >
                    {rowContent}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <RecordPaymentModal
        customerId={customer.id}
        customerName={customer.name}
        currentBalance={safeBalance}
        isOpen={recording}
        onClose={() => setRecording(false)}
      />

      <ShareStatementModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        businessName={shopName}
        customerName={customer.name}
        customerPhone={customer.phone}
        balance={safeBalance}
        movements={movements}
      />

      <SendDebtorReminderModal
        contact={contactRow}
        isOpen={reminderOpen}
        onClose={() => setReminderOpen(false)}
        businessName={shopName}
        template={profile?.owingMessageTemplate}
        onOpenTemplateEditor={() => {
          setReminderOpen(false);
          setTemplateOpen(true);
        }}
      />

      <DebtorMessageModal
        isOpen={templateOpen}
        onClose={() => setTemplateOpen(false)}
        currentTemplate={profile?.owingMessageTemplate}
        businessName={shopName}
      />
    </div>
  );
}

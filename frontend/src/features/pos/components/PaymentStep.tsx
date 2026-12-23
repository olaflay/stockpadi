import { useId, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  Banknote,
  BookUser,
  CreditCard,
  Plus,
  UserCheck,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { RippleButton } from "@/components/ui/Ripple";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency } from "@/lib/format";
import { addCreditCustomer } from "@/features/pos/add-credit-customer";
import { AMOUNT_EPSILON } from "@/features/pos/use-split-payment";
import { PAYMENT_METHODS, type PaymentMethod, type SalePayment } from "@/types/sale";
import { db, type LocalCustomer } from "@/lib/db";
import { enqueueOutboxWrite } from "@/features/sync/enqueue-outbox-write";
import { isContactPickerSupported, openNativeContactPicker } from "@/lib/contact-picker";
import { useKeyboardOpen } from "@/hooks/use-keyboard-open";

const PAYMENT_META: Record<
  PaymentMethod,
  { label: string; sub?: string; icon: LucideIcon; activeClass: string }
> = {
  cash: {
    label: "Cash",
    icon: Banknote,
    activeClass: "bg-brand-accent text-on-brand",
  },
  transfer: {
    label: "Transfer",
    icon: ArrowLeftRight,
    activeClass: "bg-info-container text-on-info-container",
  },
  pos_terminal: {
    label: "POS",
    icon: CreditCard,
    activeClass: "bg-terminal text-on-terminal",
  },
  credit: {
    label: "Credit",
    sub: "Owing",
    icon: UserCheck,
    activeClass: "bg-credit text-on-credit",
  },
};

const TRANSFER_PROVIDERS = ["OPay", "Moniepoint", "PalmPay", "Kuda", "Other bank"];
const POS_TERMINAL_PROVIDERS = ["Moniepoint", "OPay", "PalmPay", "Counter POS"];

export function PaymentStep(props: {
  itemCount: number;
  subtotal?: number;
  discount?: number;
  total: number;
  effectivePayments: SalePayment[];
  remaining: number;
  hasCreditLine: boolean;
  creditAmount: number;
  customers: LocalCustomer[] | undefined;
  creditCustomerId: string | null;
  onSelectCreditCustomer: (id: string | null) => void;
  onUpdatePaymentMethod: (index: number, method: PaymentMethod) => void;
  onUpdatePaymentAmount: (index: number, amount: number) => void;
  onUpdatePaymentTendered: (index: number, tendered: number) => void;
  onUpdatePaymentNote: (index: number, note: string) => void;
  onAddPaymentLine: () => void;
  onRemovePaymentLine: (index: number) => void;
  onMatchPaymentTotal?: () => void;
  isSubmitting: boolean;
  isOnline: boolean;
  onBack: () => void;
  onCompleteSale: () => void;
  hideHeader?: boolean;
}) {
  const {
    itemCount,
    subtotal,
    discount,
    total,
    effectivePayments,
    remaining,
    hasCreditLine,
    creditAmount,
    customers,
    creditCustomerId,
    onSelectCreditCustomer,
    onUpdatePaymentMethod,
    onUpdatePaymentAmount,
    onUpdatePaymentTendered,
    onUpdatePaymentNote,
    onAddPaymentLine,
    onRemovePaymentLine,
    onMatchPaymentTotal,
    isSubmitting,
    isOnline,
    onBack,
    onCompleteSale,
    hideHeader = false,
  } = props;

  const { showToast } = useToast();
  const isKeyboardOpen = useKeyboardOpen();
  const [customerSearch, setCustomerSearch] = useState("");
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [missingPhoneInput, setMissingPhoneInput] = useState("");
  const [isSavingCustomerPhone, setIsSavingCustomerPhone] = useState(false);

  const [cashTendered, setCashTendered] = useState(() =>
    effectivePayments[0]?.tenderedAmount ? String(effectivePayments[0].tenderedAmount) : ""
  );
  const [transferMeta, setTransferMeta] = useState<Record<number, { provider?: string; sender?: string }>>(
    () => {
      const seed: Record<number, { provider?: string; sender?: string }> = {};
      effectivePayments.forEach((p, i) => {
        if (p.method === "transfer" && p.note) {
          const [provider, ...rest] = p.note.split(" · ");
          seed[i] = { provider: provider || undefined, sender: rest.join(" · ") || undefined };
        }
      });
      return seed;
    }
  );

  const [posMeta, setPosMeta] = useState<Record<number, { provider?: string; terminalLabel?: string }>>(
    () => {
      const seed: Record<number, { provider?: string; terminalLabel?: string }> = {};
      effectivePayments.forEach((p, i) => {
        if (p.method === "pos_terminal" && p.note) {
          const [provider, ...rest] = p.note.split(" · ");
          seed[i] = { provider: provider || undefined, terminalLabel: rest.join(" · ") || undefined };
        }
      });
      return seed;
    }
  );

  const selectedCreditCustomer = customers?.find((c) => c.id === creditCustomerId);
  const creditCustomerHasPhone = Boolean(selectedCreditCustomer?.phone?.trim());
  const isSplit = effectivePayments.length > 1;
  const isCashOnly = !isSplit && effectivePayments[0]?.method === "cash";
  const tenderedAmount = parseFloat(cashTendered) || 0;
  const changeDue = tenderedAmount - total;
  const insufficientCash = isCashOnly && tenderedAmount > 0 && tenderedAmount < total - AMOUNT_EPSILON;
  const cashTenderedInputId = useId();

  function commitPosNote(index: number, meta: { provider?: string; terminalLabel?: string }) {
    onUpdatePaymentNote(index, [meta.provider, meta.terminalLabel].filter(Boolean).join(" · "));
  }

  function togglePosProvider(index: number, provider: string) {
    const current = posMeta[index] ?? {};
    const meta = { ...current, provider: current.provider === provider ? "" : provider };
    setPosMeta((prev) => ({ ...prev, [index]: meta }));
    commitPosNote(index, meta);
  }

  function setPosTerminalLabel(index: number, terminalLabel: string) {
    const meta = { ...(posMeta[index] ?? {}), terminalLabel };
    setPosMeta((prev) => ({ ...prev, [index]: meta }));
    commitPosNote(index, meta);
  }

  async function handlePickContact() {
    const picked = await openNativeContactPicker();
    if (picked.status === "selected") {
      setNewCustomerName(picked.name);
      setNewCustomerPhone(picked.phone);
      if (!picked.name || !picked.phone) showToast("Fill in the missing contact details.", "neutral");
    } else if (picked.status === "empty") {
      showToast("No name or phone was shared. Type them below.", "neutral");
    } else if (picked.status !== "cancelled") {
      showToast("Phonebook isn't available here. Type the details below.", "neutral");
    }
  }

  async function handleAddCreditCustomer() {
    const name = newCustomerName.trim();
    const phone = newCustomerPhone.trim();
    if (!name) {
      showToast("Please enter customer name", "warning");
      return;
    }
    if (!phone) {
      showToast("Phone number is required for credit sales so you can follow up", "warning");
      return;
    }
    const customer = await addCreditCustomer(name, phone);
    onSelectCreditCustomer(customer.id);
    setNewCustomerName("");
    setNewCustomerPhone("");
    setShowNewCustomerForm(false);
    showToast(`${name} added for credit`, "success");
  }

  async function handleSavePhoneToCustomer() {
    if (!creditCustomerId || !missingPhoneInput.trim()) return;
    try {
      setIsSavingCustomerPhone(true);
      const cleanPhone = missingPhoneInput.trim();
      const now = new Date().toISOString();
      await db.customers.update(creditCustomerId, { phone: cleanPhone, updatedAt: now });
      const updated = await db.customers.get(creditCustomerId);
      if (updated) {
        await enqueueOutboxWrite(creditCustomerId, "customer", updated, now);
      }
      setMissingPhoneInput("");
      showToast("Phone number saved to customer profile", "success");
    } catch {
      showToast("Could not save phone number", "danger");
    } finally {
      setIsSavingCustomerPhone(false);
    }
  }

  const quickTenderChips = (() => {
    const roundUpThousand = Math.ceil(total / 1000) * 1000;
    return [
      { label: `Exact ${formatCurrency(total)}`, value: total },
      ...(roundUpThousand > total ? [{ label: formatCurrency(roundUpThousand), value: roundUpThousand }] : []),
      ...[5000, 10000]
        .filter((d) => d > total)
        .map((d) => ({ label: formatCurrency(d), value: d })),
    ];
  })();

  function applyTendered(value: number) {
    setCashTendered(String(value));
    onUpdatePaymentTendered(0, value);
  }

  function handleTenderedTyped(raw: string) {
    setCashTendered(raw);
    const numeric = parseFloat(raw);
    onUpdatePaymentTendered(0, Number.isFinite(numeric) && numeric > 0 ? numeric : 0);
  }

  function commitTransferNote(index: number, meta: { provider?: string; sender?: string }) {
    onUpdatePaymentNote(index, [meta.provider, meta.sender].filter(Boolean).join(" · "));
  }

  function toggleTransferProvider(index: number, provider: string) {
    const current = transferMeta[index] ?? {};
    const meta = { ...current, provider: current.provider === provider ? "" : provider };
    setTransferMeta((prev) => ({ ...prev, [index]: meta }));
    commitTransferNote(index, meta);
  }

  function setTransferSender(index: number, sender: string) {
    const meta = { ...(transferMeta[index] ?? {}), sender };
    setTransferMeta((prev) => ({ ...prev, [index]: meta }));
    commitTransferNote(index, meta);
  }

  const isAddingCreditCustomer = hasCreditLine && !creditCustomerId && showNewCustomerForm;
  const visibleCustomers = (() => {
    const sorted = [...(customers ?? [])].sort((a, b) => {
      const timeDiff = (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
      if (timeDiff !== 0) return timeDiff;
      return a.name.localeCompare(b.name);
    });
    const q = customerSearch.trim().toLowerCase();
    if (!q) return sorted.slice(0, 8);
    return sorted
      .filter((c) => `${c.name} ${c.phone ?? ""}`.toLowerCase().includes(q))
      .slice(0, 10);
  })();

  return (
    <div key="payment" className="flex h-full min-h-0 min-w-0 flex-col gap-3 animate-step-in">
      {!hideHeader && <ScreenHeader title="Payment" onBack={onBack} />}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pb-2">
        {/* Compact sale summary (collapsed into the credit header while adding a customer) */}
        {isAddingCreditCustomer ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-surface-container px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-credit px-2.5 py-0.5 text-xs font-bold text-on-credit">
                Credit
              </span>
              <span className="truncate font-number text-base font-bold tabular-nums text-on-surface">
                {formatCurrency(creditAmount)}
              </span>
              {isSplit && (
                <span className="shrink-0 text-xs text-on-surface-muted">
                  of {formatCurrency(total)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowNewCustomerForm(false)}
              className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-surface-container-high px-3 text-xs font-semibold text-on-surface hover:bg-surface-container-highest"
            >
              Change
            </button>
          </div>
        ) : (
        <>
        <div className="flex flex-col gap-1.5 rounded-2xl bg-surface-container px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-on-surface-muted">
              {itemCount} item{itemCount === 1 ? "" : "s"}
            </span>
            <span className="font-number text-2xl font-bold leading-none tabular-nums text-on-surface">
              {formatCurrency(total)}
            </span>
          </div>
          {discount !== undefined && discount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/25 pt-1.5 text-xs text-on-surface-muted">
              <span>
                Subtotal <span className="font-number font-medium tabular-nums">{formatCurrency(subtotal ?? total)}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap font-number font-semibold tabular-nums text-brand-accent">
                −{formatCurrency(discount)} discount
              </span>
            </div>
          )}
        </div>

        {/* Method selection */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-on-surface-muted">
              {isSplit ? "Split payment" : "How is the customer paying?"}
            </span>
            {effectivePayments.length < PAYMENT_METHODS.length && (
              <button
                type="button"
                onClick={onAddPaymentLine}
                className="inline-flex min-h-9 items-center gap-1 rounded-full bg-surface-container-high px-3 text-xs font-semibold text-brand-accent transition-colors hover:bg-surface-container-highest active:scale-95 touch-manipulation"
              >
                <Plus size={13} aria-hidden />
                <span>Split</span>
              </button>
            )}
          </div>

          {effectivePayments.map((payment, index) => (
            <div key={index} className="flex flex-col gap-2.5 rounded-2xl bg-surface-container p-3">
              <div className="flex items-start justify-between gap-2">
                <div
                  className="grid min-w-0 flex-1 grid-cols-2 gap-2"
                  role="group"
                  aria-label={`Payment method ${index + 1}`}
                >
                  {PAYMENT_METHODS.map((method) => {
                    const meta = PAYMENT_META[method];
                    const Icon = meta.icon;
                    const isSelected = payment.method === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => onUpdatePaymentMethod(index, method)}
                        aria-pressed={isSelected}
                        className={`flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-3 py-2 text-sm transition-all active:scale-[0.97] touch-manipulation select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent ${
                          isSelected
                            ? `${meta.activeClass} font-bold`
                            : "bg-surface-container-high font-semibold text-on-surface hover:bg-surface-container-highest"
                        }`}
                      >
                        <Icon size={17} className="shrink-0" aria-hidden />
                        <span className="flex flex-col items-start leading-tight">
                          <span>{meta.label}</span>
                          {meta.sub && (
                            <span className={`text-[10px] font-medium ${isSelected ? "opacity-85" : "text-on-surface-muted"}`}>
                              {meta.sub}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {isSplit && (
                  <button
                    type="button"
                    onClick={() => onRemovePaymentLine(index)}
                    aria-label="Remove this payment method"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-container/70 text-on-danger-container transition-colors hover:bg-danger-container"
                  >
                    <X size={16} aria-hidden />
                  </button>
                )}
              </div>

              {/* Reveal amount input only when splitting across multiple methods */}
              {isSplit && (
                <div className="flex items-center gap-2.5 pt-0.5">
                  <label htmlFor={`payment-amount-${index}`} className="shrink-0 text-xs font-medium text-on-surface-muted">
                    Amount
                  </label>
                  <input
                    id={`payment-amount-${index}`}
                    type="number"
                    inputMode="decimal"
                    aria-label={`Payment amount ${index + 1}`}
                    min="0"
                    step="0.01"
                    value={payment.amount}
                    onChange={(event) => {
                      const nextAmount = Number(event.target.value);
                      onUpdatePaymentAmount(
                        index,
                        event.target.value === "" || !Number.isFinite(nextAmount) ? 0 : nextAmount
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLElement).blur();
                    }}
                    className="min-h-11 min-w-0 flex-1 rounded-xl bg-surface-container-high px-3.5 font-number text-base font-bold tabular-nums text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              )}

              {/* Step reveal: Transfer details */}
              {payment.method === "transfer" && (
                <div className="flex flex-col gap-2 border-t border-outline-variant/25 pt-2.5">
                  <p className="text-xs text-on-surface-muted">
                    Confirm the transfer in your bank app first.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {TRANSFER_PROVIDERS.map((provider) => {
                      const active = transferMeta[index]?.provider === provider;
                      return (
                        <button
                          key={provider}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleTransferProvider(index, provider)}
                          className={`inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold transition-all active:scale-95 ${
                            active
                              ? "bg-info-container text-on-info-container"
                              : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                          }`}
                        >
                          {provider}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    aria-label={`Sender name / session ID for payment ${index + 1}`}
                    placeholder="Sender name (optional)"
                    value={transferMeta[index]?.sender ?? ""}
                    onChange={(e) => setTransferSender(index, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLElement).blur();
                    }}
                    className="min-h-11 w-full rounded-xl bg-surface-container-high px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              )}

              {/* Step reveal: POS terminal details */}
              {payment.method === "pos_terminal" && (
                <div className="flex flex-col gap-2 border-t border-outline-variant/25 pt-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {POS_TERMINAL_PROVIDERS.map((provider) => {
                      const active = posMeta[index]?.provider === provider;
                      return (
                        <button
                          key={provider}
                          type="button"
                          aria-pressed={active}
                          onClick={() => togglePosProvider(index, provider)}
                          className={`inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold transition-all active:scale-95 ${
                            active
                              ? "bg-terminal text-on-terminal"
                              : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                          }`}
                        >
                          {provider}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    aria-label={`Terminal name / account for payment ${index + 1}`}
                    placeholder="Terminal label (optional)"
                    value={posMeta[index]?.terminalLabel ?? ""}
                    onChange={(e) => setPosTerminalLabel(index, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLElement).blur();
                    }}
                    className="min-h-11 w-full rounded-xl bg-surface-container-high px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
                  />
                </div>
              )}
            </div>
          ))}

          {Math.abs(remaining) > AMOUNT_EPSILON && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-container px-3.5 py-2.5">
              <span className={`text-xs font-semibold ${remaining > 0 ? "text-warning" : "text-danger"}`}>
                {remaining > 0 ? (
                  <>
                    Remaining <span className="font-number font-bold tabular-nums">{formatCurrency(remaining)}</span>
                  </>
                ) : (
                  <>
                    Over by <span className="font-number font-bold tabular-nums">{formatCurrency(-remaining)}</span>
                  </>
                )}
              </span>
              {onMatchPaymentTotal && (
                <button
                  type="button"
                  onClick={onMatchPaymentTotal}
                  className="inline-flex min-h-9 items-center rounded-full bg-surface-container-high px-3 text-xs font-semibold text-brand-accent hover:bg-surface-container-highest"
                >
                  Match total
                </button>
              )}
            </div>
          )}
        </section>
        </>
        )}

        {/* Step reveal: Cash received & change */}
        {isCashOnly && (
          <section className="flex flex-col gap-2.5 rounded-2xl bg-surface-container p-3.5">
            <label htmlFor={cashTenderedInputId} className="text-xs font-medium text-on-surface-muted">
              Cash received (optional)
            </label>

            <div className="flex flex-wrap gap-1.5">
              {quickTenderChips.map((chip) => {
                const active = tenderedAmount === chip.value;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyTendered(chip.value)}
                    className={`inline-flex min-h-10 items-center rounded-full px-3.5 font-number text-xs font-semibold tabular-nums transition-all active:scale-95 touch-manipulation ${
                      active
                        ? "bg-brand-accent text-brand-accent-contrast"
                        : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
              {tenderedAmount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => applyTendered(tenderedAmount + 500)}
                    className="inline-flex min-h-10 items-center rounded-full bg-surface-container-high px-3 font-number text-xs font-semibold tabular-nums text-on-surface hover:bg-surface-container-highest active:scale-95"
                  >
                    +{formatCurrency(500)}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTendered(tenderedAmount + 1000)}
                    className="inline-flex min-h-10 items-center rounded-full bg-surface-container-high px-3 font-number text-xs font-semibold tabular-nums text-on-surface hover:bg-surface-container-highest active:scale-95"
                  >
                    +{formatCurrency(1000)}
                  </button>
                </>
              )}
            </div>

            <input
              id={cashTenderedInputId}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="Amount given"
              value={cashTendered}
              onChange={(e) => handleTenderedTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLElement).blur();
              }}
              className="min-h-12 w-full rounded-xl bg-surface-container-high px-3.5 font-number text-base font-bold tabular-nums text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
            />

            {tenderedAmount > 0 && (
              insufficientCash ? (
                <p className="text-sm font-medium text-danger">
                  Need <span className="font-number font-bold tabular-nums">{formatCurrency(total - tenderedAmount)}</span> more.
                </p>
              ) : changeDue > 0 ? (
                <div className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-success-container px-3 py-3 text-on-success-container">
                  <span className="text-xs font-semibold opacity-85">Change to return</span>
                  <span className="break-all font-number text-[clamp(1.375rem,6vw,1.875rem)] font-black tabular-nums">
                    {formatCurrency(changeDue)}
                  </span>
                </div>
              ) : (
                <p className="text-xs font-medium text-on-surface-muted">Exact amount</p>
              )
            )}
          </section>
        )}

        {/* Step reveal: Credit customer selection */}
        {hasCreditLine && (
          <section className="flex flex-col gap-2.5 rounded-2xl bg-surface-container p-3.5">
            {isAddingCreditCustomer ? (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-on-surface">New customer</h3>
                  {isContactPickerSupported() && (
                    <button
                      type="button"
                      onClick={() => void handlePickContact()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container-high px-3 text-xs font-semibold text-brand-accent transition-colors hover:bg-surface-container-highest"
                    >
                      <BookUser size={14} aria-hidden />
                      <span>Phonebook</span>
                    </button>
                  )}
                </div>
                <input
                  aria-label="Customer name"
                  autoFocus={!isContactPickerSupported()}
                  value={newCustomerName}
                  onChange={(event) => setNewCustomerName(event.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLElement).blur();
                  }}
                  placeholder="Customer name"
                  className="min-h-11 w-full rounded-xl bg-surface-container-high px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
                />
                <input
                  aria-label="Phone (required for credit)"
                  type="tel"
                  value={newCustomerPhone}
                  onChange={(event) => setNewCustomerPhone(event.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLElement).blur();
                  }}
                  placeholder="Phone number"
                  className="min-h-11 w-full rounded-xl bg-surface-container-high px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
                />
                <div className="flex gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowNewCustomerForm(false)}
                    className="min-h-11 flex-1 rounded-full bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
                  >
                    Cancel
                  </button>
                  <RippleButton
                    type="button"
                    onClick={() => void handleAddCreditCustomer()}
                    disabled={!newCustomerName.trim() || !newCustomerPhone.trim()}
                    className="min-h-11 flex-1 rounded-full bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast disabled:opacity-50"
                  >
                    Add &amp; select
                  </RippleButton>
                </div>
              </div>
            ) : creditCustomerId ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-credit">Customer owing</span>
                  <span className="font-number text-sm font-bold tabular-nums text-on-surface">
                    {formatCurrency(creditAmount)}
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-high px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-on-surface">
                        {selectedCreditCustomer?.name}
                      </p>
                      {selectedCreditCustomer?.phone && (
                        <p className="text-xs text-on-surface-muted">
                          {selectedCreditCustomer.phone}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectCreditCustomer(null)}
                      aria-label="Change credit customer"
                      className="inline-flex min-h-9 items-center rounded-full bg-surface-container-highest px-3 text-xs font-semibold text-brand-accent"
                    >
                      Change
                    </button>
                  </div>

                  {!creditCustomerHasPhone && selectedCreditCustomer && (
                    <div className="flex flex-col gap-2 rounded-xl bg-warning-container/75 p-3 text-on-warning-container">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <AlertCircle size={15} aria-hidden />
                        <span>Phone number required</span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="tel"
                          aria-label="Add customer phone number"
                          value={missingPhoneInput}
                          onChange={(e) => setMissingPhoneInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLElement).blur();
                          }}
                          placeholder="e.g. 0803 123 4567"
                          className="min-h-11 flex-1 rounded-xl bg-surface px-3 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
                        />
                        <button
                          type="button"
                          disabled={isSavingCustomerPhone || !missingPhoneInput.trim()}
                          onClick={handleSavePhoneToCustomer}
                          className="min-h-11 rounded-full bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast disabled:opacity-50"
                        >
                          {isSavingCustomerPhone ? "Saving…" : "Save"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-xs font-semibold text-credit">Customer owing</span>
                    <span className="font-number text-xs font-bold tabular-nums text-on-surface">
                      {formatCurrency(creditAmount)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewCustomerForm(true)}
                    aria-label="Add new debtor for credit"
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-surface-container-high px-3 text-xs font-semibold text-brand-accent transition-colors hover:bg-surface-container-highest"
                  >
                    <UserPlus size={14} aria-hidden />
                    <span>Add new</span>
                  </button>
                </div>

                <input
                  type="search"
                  aria-label="Search customer by name or phone"
                  value={customerSearch}
                  onChange={(event) => setCustomerSearch(event.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLElement).blur();
                  }}
                  placeholder="Search customer"
                  className="min-h-11 w-full rounded-xl bg-surface-container-high px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
                />

                {visibleCustomers.length > 0 ? (
                  <ul className="max-h-52 divide-y divide-outline-variant/25 overflow-y-auto rounded-xl bg-surface-container-high/70">
                    {visibleCustomers.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCreditCustomer(c.id);
                            setCustomerSearch("");
                          }}
                          className="flex min-h-12 w-full items-center justify-between gap-2 px-3.5 text-left text-sm text-on-surface transition-colors hover:bg-surface-container-highest active:scale-[0.99]"
                        >
                          <span className="truncate font-medium">{c.name}</span>
                          {c.phone && (
                            <span className="shrink-0 font-number text-xs tabular-nums text-on-surface-muted">
                              {c.phone}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-2 text-center text-xs text-on-surface-muted">
                    {customerSearch.trim()
                      ? `No match for "${customerSearch.trim()}". Tap Add new.`
                      : "No saved customers yet. Tap Add new."}
                  </p>
                )}
              </>
            )}
          </section>
        )}
      </div>

      {/* Pinned bottom CTA (hidden while adding a customer so Add & select has full room) */}
      {!isAddingCreditCustomer && (
      <div className="mt-auto flex shrink-0 flex-col gap-1.5 border-t border-outline-variant/25 bg-surface pt-3 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,0px)+1rem))]">
        {isKeyboardOpen ? (
          <button
            type="button"
            onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
            className="min-h-[52px] w-full rounded-full bg-surface-container-high px-4 text-sm font-semibold text-on-surface hover:bg-surface-container-highest"
          >
            Done typing
          </button>
        ) : (
          <RippleButton
            id="tour-pos-checkout"
            type="button"
            onClick={onCompleteSale}
            disabled={
              isSubmitting ||
              Math.abs(remaining) > AMOUNT_EPSILON ||
              (hasCreditLine && (!creditCustomerId || !creditCustomerHasPhone)) ||
              insufficientCash
            }
            className="min-h-[52px] w-full rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50 touch-manipulation"
          >
            {isSubmitting ? "Completing sale…" : "Complete sale"}
          </RippleButton>
        )}

        {hasCreditLine && creditCustomerId && !creditCustomerHasPhone && (
          <p className="text-center text-xs font-medium text-warning">
            Save a phone number for {selectedCreditCustomer?.name} to finish.
          </p>
        )}

        {!isOnline && (
          <p className="text-center text-xs text-on-surface-muted">
            Offline · Saved on this device and synced later.
          </p>
        )}
      </div>
      )}
    </div>
  );
}

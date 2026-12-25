"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import dynamic from "next/dynamic";
import {
  Plus,
  Users,
  MessageCircle,
  Clock,
  UserCheck,
  MessageSquare,
} from "lucide-react";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { NoResultsState } from "@/components/ui/NoResultsState";
import { RippleButton } from "@/components/ui/Ripple";
import { FAB } from "@/components/ui/FAB";
import { SearchBar } from "@/components/ui/SearchBar";
import { formatCurrency } from "@/lib/format";
import { formatRelativeTime } from "@/lib/date";
import { formatDisplayPhone } from "@/lib/phone";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { getAgingBucket } from "@/features/customers/credit";
import { db } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";
import { getBrandingConfig } from "@/config/branding";
import { useDebounce } from "@/hooks/use-debounce";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  computeCounts,
  filterContacts,
  type ContactKind,
  type ContactRow,
} from "../contacts-filter";
import { loadContactsHubRows } from "../contacts-view";

const AddContactModal = dynamic(() => import("./AddContactModal").then((module) => module.AddContactModal), { ssr: false });
const ContactDetailModal = dynamic(() => import("./ContactDetailModal").then((module) => module.ContactDetailModal), { ssr: false });
const DebtorMessageModal = dynamic(() => import("./DebtorMessageModal").then((module) => module.DebtorMessageModal), { ssr: false });
const SendDebtorReminderModal = dynamic(
  () => import("./SendDebtorReminderModal").then((module) => module.SendDebtorReminderModal),
  { ssr: false },
);

interface ContactsHubViewProps {
  initialKind?: ContactKind;
  backHref?: string;
}

export function ContactsHubView({
  initialKind = "debtors",
  backHref,
}: ContactsHubViewProps) {
  const [kind, setKind] = useState<ContactKind>(initialKind);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebounce(searchQuery, 120);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<ContactRow | null>(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [reminderDebtor, setReminderDebtor] = useState<ContactRow | null>(null);
  const [splitContactId, setSplitContactId] = useState<string | null>(null);
  const isSplitView = useMediaQuery("(min-width: 840px)");
  const [visibleLimit, setVisibleLimit] = useState(50);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const branding = getBrandingConfig();

  const businessProfile = useLiveQuery(
    () => getActiveBusinessProfile(),
    []
  );
  const shopName = businessProfile?.name?.trim() || branding.businessName;

  const contactsData = useLiveQuery(() => loadContactsHubRows(), []);
  const activeSplitId = useMemo(() => {
    const rows = filterContacts(contactsData ?? [], kind, debouncedQuery);
    return splitContactId ?? rows[0]?.id ?? null;
  }, [contactsData, kind, debouncedQuery, splitContactId]);
  const splitMovements = useLiveQuery(async () => {
    if (!isSplitView || !activeSplitId) return [];
    const rows = await tenantArray(
      db.customerCreditMovements.where("customerId").equals(activeSplitId),
    );
    return rows
      .sort((a, b) => b.createdAtLocal.localeCompare(a.createdAtLocal))
      .slice(0, 20);
  }, [isSplitView, activeSplitId], []);

  const counts = useMemo(() => {
    return computeCounts(contactsData ?? []);
  }, [contactsData]);

  const filteredContacts = useMemo(() => {
    return filterContacts(contactsData ?? [], kind, debouncedQuery);
  }, [contactsData, kind, debouncedQuery]);

  useEffect(() => {
    if (filteredContacts.length <= visibleLimit) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) setVisibleLimit((current) => current + 50);
    }, { threshold: 0.1 });
    const target = loadMoreRef.current;
    if (target) observer.observe(target);
    return () => observer.disconnect();
  }, [filteredContacts.length, visibleLimit]);

  const totalOwed = useMemo(() => {
    return (contactsData ?? []).reduce(
      (sum, c) => sum + Math.max(c.balance, 0),
      0
    );
  }, [contactsData]);

  function handleNonDebtorWhatsApp(e: React.MouseEvent, contact: ContactRow) {
    e.stopPropagation();
    if (!contact.phone) return;

    let message: string;
    if (contact.kinds.includes("supplier")) {
      message = `Hello ${contact.name}, this is ${shopName} reaching out regarding inventory supply.`;
    } else {
      message = `Hello ${contact.name}, thank you for shopping at ${shopName}!`;
    }

    window.open(buildWhatsAppUrl(contact.phone, message), "_blank", "noopener,noreferrer");
  }

  if (contactsData === undefined) {
    return (
      <div className="flex flex-col gap-4 pb-20">
        <ScreenHeader title="Contacts & debtors" backHref={backHref} />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14 rounded-2xl" />
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      </div>
    );
  }

  // Prioritize "Who Owes You" as the primary retention action tab
  const chips: { key: ContactKind; label: string; count: number }[] = [
    { key: "debtors", label: "Who owes you", count: counts.debtors },
    { key: "customers", label: "Customers", count: counts.customers },
    { key: "suppliers", label: "Suppliers", count: counts.suppliers },
    { key: "all", label: "All contacts", count: counts.all },
  ];

  return (
    <div className="contacts-split-shell flex flex-col gap-3 pt-2 pb-28 sm:pt-2.5 lg:pb-3">
      <ScreenHeader title="Contacts & debtors" backHref={backHref} />

      {/* Total Owed Highlight Banner & Template Shortcut */}
      {(kind === "debtors" || counts.debtors > 0) && totalOwed > 0 && (
        <div className="flex flex-col gap-2.5 rounded-2xl bg-credit-container p-4 border border-credit/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-on-credit-container/80">
                Money outside (customer debt)
              </p>
              <p className="mt-0.5 font-number text-2xl font-bold tabular-nums text-on-credit-container">
                {formatCurrency(totalOwed)}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-container px-2.5 py-1 text-xs font-semibold text-credit">
                <Users size={14} />
                <span>{counts.debtors} owing</span>
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-credit/20 flex items-center justify-between gap-2">
            <span className="text-[length:var(--font-size-caption)] text-on-credit-container/80 truncate">
              Debtor reminder template:
            </span>
            <button
              type="button"
              onClick={() => setTemplateModalOpen(true)}
              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-credit hover:bg-surface/90 transition-colors shadow-2xs"
            >
              <MessageSquare size={13} />
              <span>Edit reminder message</span>
            </button>
          </div>
        </div>
      )}

      {/* Search and filter chips stick flush under the app header once the owing card scrolls away. */}
      <div
        data-sticky-filter-bar=""
        className="sticky top-0 z-20 -mx-gutter flex flex-col gap-[var(--filter-bar-py)] bg-surface py-[var(--filter-bar-py)] sm:-mx-gutter-lg"
      >
        <div className="px-gutter sm:px-gutter-lg">
          <SearchBar
            value={searchQuery}
            onChange={(value) => {
              setSearchQuery(value);
              setVisibleLimit(50);
            }}
            placeholder="Search by name or phone number..."
            ariaLabel="Search contacts by name or phone"
          />
        </div>

        {/* Segmented Filter Chips */}
        <div className="flex gap-[var(--filter-control-gap)] overflow-x-auto px-gutter scrollbar-none sm:px-gutter-lg">
        {chips.map((chip) => {
          const isSelected = kind === chip.key;
          return (
            <button
              key={chip.key}
              type="button"
              onClick={() => {
                setKind(chip.key);
                setVisibleLimit(50);
              }}
              aria-pressed={isSelected}
              className={`flex h-[var(--filter-control-height)] min-h-[var(--filter-control-height)] shrink-0 touch-manipulation items-center gap-1.5 rounded-full px-[var(--filter-control-px)] text-xs font-semibold transition-colors duration-[var(--motion-duration-short)] ${
                isSelected
                  ? "bg-brand-accent text-brand-accent-contrast shadow-xs"
                  : "bg-surface-container text-on-surface hover:bg-surface-container-high"
              }`}
            >
              <span>{chip.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[length:var(--font-size-caption)] ${
                  isSelected
                    ? "bg-on-brand/15 text-on-brand"
                    : "bg-surface-container-highest text-on-surface-muted"
                }`}
              >
                {chip.count}
              </span>
            </button>
          );
        })}
        </div>
      </div>

      {/* Contacts List / Empty States */}
      {contactsData.length === 0 ? (
        <EmptyState
          scene="contacts"
          title="No contacts yet"
          description="Save your regular customers, debtors, and wholesale suppliers to keep all relationships in one place."
          action={{
            label: "Add First Contact",
            onClick: () => setAddModalOpen(true),
          }}
        />
      ) : filteredContacts.length === 0 ? (
        <NoResultsState
          query={debouncedQuery}
          entityLabel="contacts"
          action={{ label: "Add contact", onClick: () => setAddModalOpen(true) }}
          onClear={() => setSearchQuery("")}
        />
      ) : (
        <div className="split-list-detail" data-split-workspace="">
          <div className="split-list-pane min-w-0">
          <ul className="min-w-0 divide-y divide-outline-variant/30 rounded-3xl bg-surface-container overflow-hidden shadow-xs">
            {filteredContacts.slice(0, visibleLimit).map((contact) => {
              const isDebtor = contact.balance > 0;
              const aging =
                isDebtor && (contact.debtAgeDays ?? 0) >= 0
                  ? getAgingBucket(contact.debtAgeDays ?? 0)
                  : null;
              const isSplitSelected = (splitContactId ?? filteredContacts[0]?.id) === contact.id;

              return (
                <li key={contact.id} className={`transition-colors hover:bg-surface-container-high/40 ${isSplitSelected ? "lg:bg-surface-container-high/55" : ""}`}>
                  <RippleButton
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined" && window.innerWidth >= 840) {
                        setSplitContactId(contact.id);
                      } else {
                        setSelectedContact(contact);
                      }
                    }}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors"
                  >
                  {/* Left: Avatar & Info */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-on-surface font-bold text-sm">
                      {contact.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-on-surface">
                          {contact.name}
                        </p>
                        {/* Kind Badges */}
                        {contact.kinds.includes("supplier") && (
                          <span className="shrink-0 inline-flex items-center rounded-full bg-info-container px-1.5 py-0.2 text-[length:var(--font-size-caption)] font-semibold text-on-info-container">
                            Supplier
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-on-surface-muted font-number mt-0.5">
                        {contact.phone
                          ? formatDisplayPhone(contact.phone)
                          : "No phone recorded"}
                      </p>
                    </div>
                  </div>

                  {/* Right: Debt amount or action */}
                  <div className="flex shrink-0 items-center gap-2">
                    {isDebtor ? (
                      <div className="flex flex-col items-end">
                        <span className="font-number text-sm font-bold tabular-nums text-credit">
                          {formatCurrency(contact.balance)}
                        </span>
                        {aging && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.2 text-[length:var(--font-size-caption)] font-medium ${aging.colorClass}`}
                          >
                            <Clock size={10} />
                            <span>{aging.label}</span>
                          </span>
                        )}
                      </div>
                    ) : contact.kinds.includes("supplier") ? (
                      <span className="text-xs text-on-surface-muted">
                        Supplier
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[length:var(--font-size-caption)] text-brand-accent">
                        <UserCheck size={14} />
                        <span>Customer</span>
                      </span>
                    )}

                    {/* WhatsApp Action: opens reminder modal for debtors, direct WhatsApp for others */}
                    {(isDebtor || contact.phone) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isDebtor) {
                            setReminderDebtor(contact);
                          } else {
                            handleNonDebtorWhatsApp(e, contact);
                          }
                        }}
                        aria-label={isDebtor ? `Send payment reminder to ${contact.name}` : `Message ${contact.name} on WhatsApp`}
                        title={
                          isDebtor
                            ? contact.phone
                              ? `Send payment reminder to ${contact.name}`
                              : `Add a phone number before sending a payment reminder to ${contact.name}`
                            : `Message ${contact.name} on WhatsApp`
                        }
                        className="flex h-[var(--touch-target-min)] w-[var(--touch-target-min)] items-center justify-center rounded-full text-success transition-colors duration-[var(--motion-duration-short)] hover:bg-success-container active:bg-success-container focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
                      >
                        <MessageCircle size={18} />
                      </button>
                    )}
                  </div>
                </RippleButton>
              </li>
            );
          })}
        </ul>
          </div>

          {/* Tablet/desktop persistent contact, balance & dated debt history pane */}
          {isSplitView && (() => {
            const activeContact = filteredContacts.find((c) => c.id === activeSplitId) ?? filteredContacts[0];
            if (!activeContact) return null;
            const isDebtor = activeContact.balance > 0;
            const aging = isDebtor && (activeContact.debtAgeDays ?? 0) >= 0 ? getAgingBucket(activeContact.debtAgeDays ?? 0) : null;
            return (
              <aside aria-label="Selected contact details" className="split-detail-pane gap-4 rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1">
                <div className="shrink-0 flex items-center gap-3.5 border-b border-outline-variant/40 pb-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-base font-bold text-on-surface">
                    {activeContact.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg font-bold text-on-surface">{activeContact.name}</h2>
                    <p className="font-number text-xs text-on-surface-muted">
                      {activeContact.phone ? formatDisplayPhone(activeContact.phone) : "No phone recorded"}
                    </p>
                  </div>
                  {aging && (
                    <span className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${aging.colorClass}`}>
                      <Clock size={12} aria-hidden />
                      {aging.label}
                    </span>
                  )}
                </div>

                <div className="shrink-0 rounded-xl bg-surface-container p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-on-surface-muted">{isDebtor ? "Balance owed to you" : "Account balance"}</p>
                    <p className={`mt-1 font-number text-2xl font-bold tabular-nums ${isDebtor ? "text-credit" : "text-on-surface"}`}>
                      {formatCurrency(activeContact.balance)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {isDebtor && (
                      <button
                        type="button"
                        onClick={() => setReminderDebtor(activeContact)}
                        className="flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-secondary-container px-3.5 text-xs font-semibold text-on-secondary-container hover:brightness-95"
                      >
                        <MessageCircle size={15} aria-hidden />
                        <span>Remind</span>
                      </button>
                    )}
                    <Link
                      href={`/customers/${activeContact.id}`}
                      className="flex min-h-10 items-center justify-center rounded-full bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast hover:opacity-95"
                    >
                      Full ledger
                    </Link>
                  </div>
                </div>

                <div className="min-h-0 flex-1 flex flex-col gap-2 overflow-hidden">
                  <h3 className="shrink-0 text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                    Recent activity
                  </h3>
                  {splitMovements.length === 0 ? (
                    <div className="rounded-xl bg-surface-container px-4 py-6 text-center text-xs text-on-surface-muted">
                      No credit or repayment history recorded yet.
                    </div>
                  ) : (
                    <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain divide-y divide-outline-variant/30 rounded-xl bg-surface-container pr-0.5">
                      {splitMovements.map((move) => {
                        const isDebtAdded = move.amountDelta > 0;
                        const dateObj = new Date(move.createdAtLocal);
                        const dateStr = Number.isFinite(dateObj.getTime())
                          ? dateObj.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })
                          : "";
                        return (
                          <li key={move.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-on-surface">
                                {isDebtAdded ? "Credit sale" : "Payment received"}
                              </p>
                              <p className="text-[11px] text-on-surface-muted">
                                {dateStr || formatRelativeTime(move.createdAtLocal)}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-number text-xs font-bold tabular-nums ${
                                isDebtAdded ? "text-credit" : "text-success"
                              }`}
                            >
                              {isDebtAdded ? "+" : "-"}{formatCurrency(Math.abs(move.amountDelta))}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </aside>
            );
          })()}
        </div>
      )}

      {filteredContacts.length > visibleLimit && (
        <div ref={loadMoreRef} className="py-3 text-center text-[length:var(--font-size-caption)] text-on-surface-muted">
          Loading more contacts…
        </div>
      )}

      <FAB onClick={() => setAddModalOpen(true)} label="Add contact">
        <Plus size={24} aria-hidden />
      </FAB>

      {/* Modals */}
      {addModalOpen && (
        <AddContactModal
          isOpen
          onClose={() => setAddModalOpen(false)}
          onSaved={() => {
            // Dexie live query will update automatically
          }}
          defaultKind={kind === "suppliers" ? "supplier" : "customer"}
        />
      )}

      {selectedContact && (
        <ContactDetailModal
          contact={selectedContact}
          isOpen
          onClose={() => setSelectedContact(null)}
          businessName={shopName}
          owingMessageTemplate={businessProfile?.owingMessageTemplate}
          onSendDebtorReminder={(contact) => {
            setSelectedContact(null);
            setReminderDebtor(contact);
          }}
        />
      )}

      {templateModalOpen && (
        <DebtorMessageModal
          isOpen
          onClose={() => setTemplateModalOpen(false)}
          currentTemplate={businessProfile?.owingMessageTemplate}
          businessName={shopName}
        />
      )}

      {reminderDebtor && (
        <SendDebtorReminderModal
          contact={reminderDebtor}
          isOpen
          onClose={() => setReminderDebtor(null)}
          businessName={shopName}
          template={businessProfile?.owingMessageTemplate}
          onOpenTemplateEditor={() => {
            setReminderDebtor(null);
            setTemplateModalOpen(true);
          }}
        />
      )}
    </div>
  );
}

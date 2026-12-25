"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { RippleButton } from "@/components/ui/Ripple";
import { FAB } from "@/components/ui/FAB";
import { SearchBar } from "@/components/ui/SearchBar";
import { formatCurrency } from "@/lib/format";
import { formatDisplayPhone } from "@/lib/phone";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { getAgingBucket } from "@/features/customers/credit";
import { db } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";
import { getBrandingConfig } from "@/config/branding";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { useDebounce } from "@/hooks/use-debounce";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  computeCounts,
  filterContacts,
  type ContactKind,
  type ContactRow,
} from "../contacts-filter";
import { loadContactsHubRows } from "../contacts-view";
import { ContactDetailPanel } from "./ContactDetailPanel";

const AddContactModal = dynamic(
  () => import("./AddContactModal").then((module) => module.AddContactModal),
  { ssr: false },
);
const ContactDetailModal = dynamic(
  () => import("./ContactDetailModal").then((module) => module.ContactDetailModal),
  { ssr: false },
);
const DebtorMessageModal = dynamic(
  () => import("./DebtorMessageModal").then((module) => module.DebtorMessageModal),
  { ssr: false },
);
const SendDebtorReminderModal = dynamic(
  () => import("./SendDebtorReminderModal").then((module) => module.SendDebtorReminderModal),
  { ssr: false },
);
const RecordPaymentModal = dynamic(
  () => import("./RecordPaymentModal").then((module) => module.RecordPaymentModal),
  { ssr: false },
);
const ShareStatementModal = dynamic(
  () => import("./ShareStatementModal").then((module) => module.ShareStatementModal),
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
  const user = useCurrentUser();
  const canViewContacts = hasCapability(user, "VIEW_CUSTOMERS");
  const canCreateContact =
    hasCapability(user, "CREATE_CUSTOMERS") || hasCapability(user, "RECEIVE_STOCK");
  const canRecordPayment = hasCapability(user, "RECORD_REPAYMENT");
  const canReceiveStock = hasCapability(user, "RECEIVE_STOCK");

  const [kind, setKind] = useState<ContactKind>(initialKind);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebounce(searchQuery, 120);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<ContactRow | null>(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [reminderDebtor, setReminderDebtor] = useState<ContactRow | null>(null);
  const [paymentContact, setPaymentContact] = useState<ContactRow | null>(null);
  const [shareContact, setShareContact] = useState<ContactRow | null>(null);
  const [splitContactId, setSplitContactId] = useState<string | null>(null);

  const isSplitView = useMediaQuery("(min-width: 840px)");
  const [visibleLimit, setVisibleLimit] = useState(50);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const branding = getBrandingConfig();
  const businessProfile = useLiveQuery(() => getActiveBusinessProfile(), []);
  const shopName = businessProfile?.name?.trim() || branding.businessName;

  const contactsData = useLiveQuery(
    () => (canViewContacts ? loadContactsHubRows() : Promise.resolve([])),
    [canViewContacts],
  );

  const counts = useMemo(() => computeCounts(contactsData ?? []), [contactsData]);
  const filteredContacts = useMemo(
    () => filterContacts(contactsData ?? [], kind, debouncedQuery),
    [contactsData, kind, debouncedQuery],
  );

  const activeSplitContact = useMemo(() => {
    if (filteredContacts.length === 0) return null;
    return filteredContacts.find((c) => c.id === splitContactId) ?? filteredContacts[0];
  }, [filteredContacts, splitContactId]);

  const activeCustomerId = activeSplitContact?.customerId ?? null;
  const activeModalCustomerId =
    selectedContact?.customerId ?? shareContact?.customerId ?? null;
  const movementCustomerId = isSplitView
    ? (shareContact?.customerId ?? activeCustomerId)
    : activeModalCustomerId;

  const activeMovements = useLiveQuery(async () => {
    if (!movementCustomerId) return [];
    const rows = await tenantArray(
      db.customerCreditMovements.where("customerId").equals(movementCustomerId),
    );
    return rows.sort((a, b) => b.createdAtLocal.localeCompare(a.createdAtLocal));
  }, [movementCustomerId], []);

  useEffect(() => {
    if (filteredContacts.length <= visibleLimit) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setVisibleLimit((current) => current + 50);
      },
      { threshold: 0.1 },
    );
    const target = loadMoreRef.current;
    if (target) observer.observe(target);
    return () => observer.disconnect();
  }, [filteredContacts.length, visibleLimit]);

  const totalOwed = useMemo(
    () => (contactsData ?? []).reduce((sum, c) => sum + Math.max(c.balance, 0), 0),
    [contactsData],
  );

  function openQuickWhatsApp(contact: ContactRow) {
    if (!contact.phone) return;
    const message = contact.kinds.includes("supplier")
      ? `Hello ${contact.name}, this is ${shopName} reaching out regarding inventory supply.`
      : `Hello ${contact.name}, thank you for shopping at ${shopName}!`;
    window.open(buildWhatsAppUrl(contact.phone, message), "_blank", "noopener,noreferrer");
  }

  if (!canViewContacts) {
    return (
      <div>
        <ScreenHeader title="Contacts & debtors" backHref={backHref} />
        <PermissionDenied requiredCapabilities={["VIEW_CUSTOMERS"]} />
      </div>
    );
  }

  if (contactsData === undefined) {
    return (
      <div className="flex flex-col gap-3 pb-20">
        <ScreenHeader title="Contacts & debtors" backHref={backHref} />
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-12 rounded-full" />
        <Skeleton className="h-16 rounded-2xl" />
        <Skeleton className="h-16 rounded-2xl" />
        <Skeleton className="h-16 rounded-2xl" />
      </div>
    );
  }

  const chips: { key: ContactKind; label: string; count: number }[] = [
    { key: "debtors", label: "Who owes you", count: counts.debtors },
    { key: "customers", label: "Customers", count: counts.customers },
    { key: "suppliers", label: "Suppliers", count: counts.suppliers },
    { key: "all", label: "All contacts", count: counts.all },
  ];

  const trimmedSearch = searchQuery.trim();
  const searchLooksLikePhone = trimmedSearch.length >= 3 && /^[+\d\s()-]+$/.test(trimmedSearch);

  return (
    <div className="contacts-split-shell flex flex-1 min-h-0 flex-col gap-2.5 pb-24 min-[840px]:pb-2">
      <ScreenHeader title="Contacts & debtors" backHref={backHref} />

      {/* Debt summary banner: scrolls cleanly away on mobile so search & filters stick under the app header */}
      {(kind === "debtors" || counts.debtors > 0) && totalOwed > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-credit-container px-4 py-3 text-on-credit-container sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <p className="text-xs font-medium opacity-80">
              Money outside (customer debt)
            </p>
            <p className="mt-0.5 font-number text-2xl font-bold tabular-nums sm:text-[1.75rem]">
              {formatCurrency(totalOwed)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-lowest/85 px-2.5 py-1 text-xs font-semibold text-on-surface">
              <Users size={13} aria-hidden />
              <span className="tabular-nums">{counts.debtors} owing</span>
            </span>
            <button
              type="button"
              onClick={() => setTemplateModalOpen(true)}
              className="inline-flex min-h-[var(--filter-control-height)] items-center gap-1.5 rounded-full bg-surface-container-lowest px-3 text-xs font-semibold text-on-surface shadow-2xs transition-colors hover:bg-surface-container"
            >
              <MessageSquare size={13} aria-hidden />
              <span>Reminder template</span>
            </button>
          </div>
        </div>
      )}

      {/* Search and filter chips stick flush under TopStoreHeader while list scrolls */}
      <div
        data-sticky-filter-bar=""
        className="sticky top-0 z-20 -mx-gutter flex flex-col gap-2 bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg"
      >
        <SearchBar
          value={searchQuery}
          onChange={(value) => {
            setSearchQuery(value);
            setVisibleLimit(50);
          }}
          placeholder="Search by name or phone"
          ariaLabel="Search contacts by name or phone"
        />

        <div className="flex gap-[var(--filter-control-gap)] overflow-x-auto no-scrollbar">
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
                className={`flex h-[var(--filter-control-height)] min-h-[var(--filter-control-height)] shrink-0 touch-manipulation items-center gap-1.5 rounded-full px-[var(--filter-control-px)] text-xs transition-colors duration-[var(--motion-duration-short)] ${
                  isSelected
                    ? "bg-secondary-container font-semibold text-on-secondary-container"
                    : "bg-surface-container font-medium text-on-surface hover:bg-surface-container-high"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[length:var(--font-size-caption)] leading-none tabular-nums ${
                    isSelected
                      ? "bg-on-secondary-container/15 text-on-secondary-container"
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

      {/* Contacts List / Empty States / Split Workspace */}
      {contactsData.length === 0 ? (
        <EmptyState
          scene="contacts"
          title="No contacts yet"
          description="Save regular customers, debtors, and wholesale suppliers in one place."
          action={
            canCreateContact
              ? {
                  label: "Add first contact",
                  onClick: () => setAddModalOpen(true),
                }
              : undefined
          }
        />
      ) : filteredContacts.length === 0 ? (
        <NoResultsState
          query={debouncedQuery}
          entityLabel="contacts"
          action={
            canCreateContact
              ? { label: "Add contact", onClick: () => setAddModalOpen(true) }
              : undefined
          }
          onClear={() => setSearchQuery("")}
        />
      ) : (
        <div className="split-list-detail" data-split-workspace="">
          <div className="split-list-pane min-w-0">
            <ul className="min-w-0 divide-y divide-outline-variant/30 overflow-hidden rounded-[var(--radius-card)] bg-surface-container-low">
              {filteredContacts.slice(0, visibleLimit).map((contact) => {
                const isDebtor = contact.balance > 0;
                const aging =
                  isDebtor && (contact.debtAgeDays ?? 0) >= 0
                    ? getAgingBucket(contact.debtAgeDays ?? 0)
                    : null;
                const isSplitSelected = activeSplitContact?.id === contact.id;

                return (
                  <li
                    key={contact.id}
                    className={`flex items-center transition-colors hover:bg-surface-container-high/40 ${
                      isSplitSelected ? "min-[840px]:bg-secondary-container/45" : ""
                    }`}
                  >
                    <RippleButton
                      type="button"
                      onClick={() => {
                        if (isSplitView) {
                          setSplitContactId(contact.id);
                        } else {
                          setSelectedContact(contact);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 py-3 pl-3.5 pr-2 text-left"
                    >
                      {/* Avatar & Identity */}
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold sm:h-11 sm:w-11 ${
                            isDebtor
                              ? "bg-credit-container text-on-credit-container"
                              : "bg-surface-container-high text-on-surface"
                          }`}
                        >
                          {contact.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-on-surface">
                              {contact.name}
                            </p>
                            {contact.kinds.includes("customer") && contact.kinds.includes("supplier") && (
                              <span className="inline-flex shrink-0 items-center rounded-full bg-info-container px-1.5 py-0.5 text-[length:var(--font-size-caption)] font-semibold leading-none text-on-info-container">
                                Supplier
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate font-number text-xs text-on-surface-muted">
                            {contact.phone
                              ? formatDisplayPhone(contact.phone)
                              : "No phone recorded"}
                          </p>
                        </div>
                      </div>

                      {/* Balance or Single Role Summary */}
                      <div className="flex shrink-0 flex-col items-end">
                        {isDebtor ? (
                          <>
                            <span className="font-number text-sm font-bold tabular-nums text-credit">
                              {formatCurrency(contact.balance)}
                            </span>
                            {aging && (
                              <span
                                className={`mt-0.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[length:var(--font-size-caption)] font-medium leading-none ${aging.colorClass}`}
                              >
                                <Clock size={10} className="shrink-0" aria-hidden />
                                <span>{aging.label}</span>
                              </span>
                            )}
                          </>
                        ) : contact.kinds.includes("supplier") ? (
                          <span className="inline-flex items-center rounded-full bg-info-container px-2 py-0.5 text-[length:var(--font-size-caption)] font-semibold leading-none text-on-info-container">
                            Supplier
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[length:var(--font-size-caption)] font-medium text-brand-accent">
                            <UserCheck size={13} className="shrink-0" aria-hidden />
                            <span>Customer</span>
                          </span>
                        )}
                      </div>
                    </RippleButton>

                    {/* Sibling Quick Action Button (Valid DOM: never nested inside row button) */}
                    {(isDebtor || contact.phone) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isDebtor) {
                            setReminderDebtor(contact);
                          } else {
                            openQuickWhatsApp(contact);
                          }
                        }}
                        aria-label={
                          isDebtor
                            ? `Send payment reminder to ${contact.name}`
                            : `Message ${contact.name} on WhatsApp`
                        }
                        title={
                          isDebtor
                            ? contact.phone
                              ? `Send payment reminder to ${contact.name}`
                              : `Add a phone number before sending a reminder to ${contact.name}`
                            : `Message ${contact.name} on WhatsApp`
                        }
                        className="mr-1.5 flex h-[var(--touch-target-min)] w-[var(--touch-target-min)] shrink-0 items-center justify-center rounded-full text-success transition-colors duration-[var(--motion-duration-short)] hover:bg-success-container active:bg-success-container focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
                      >
                        <MessageCircle size={18} aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Tablet/desktop persistent contact, payment, statement & dated history pane */}
          {isSplitView && activeSplitContact && (
            <aside
              aria-label="Selected contact details"
              className="split-detail-pane rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1"
            >
              <ContactDetailPanel
                contact={activeSplitContact}
                businessName={shopName}
                movements={activeMovements}
                canRecordPayment={canRecordPayment}
                canReceiveStock={canReceiveStock}
                onRecordPayment={() => setPaymentContact(activeSplitContact)}
                onSendReminder={() => setReminderDebtor(activeSplitContact)}
                onShareStatement={() => setShareContact(activeSplitContact)}
              />
            </aside>
          )}
        </div>
      )}

      {filteredContacts.length > visibleLimit && (
        <div
          ref={loadMoreRef}
          className="py-3 text-center text-[length:var(--font-size-caption)] text-on-surface-muted"
        >
          Loading more contacts...
        </div>
      )}

      {canCreateContact && (
        <FAB onClick={() => setAddModalOpen(true)} label="Add contact">
          <Plus size={24} aria-hidden />
        </FAB>
      )}

      {/* Modals */}
      {addModalOpen && (
        <AddContactModal
          isOpen
          onClose={() => setAddModalOpen(false)}
          onSaved={() => {
            // LiveQuery updates automatically
          }}
          defaultKind={kind === "suppliers" ? "supplier" : "customer"}
          initialName={!searchLooksLikePhone ? trimmedSearch : ""}
          initialPhone={searchLooksLikePhone ? trimmedSearch : ""}
        />
      )}

      {selectedContact && (
        <ContactDetailModal
          contact={selectedContact}
          isOpen
          onClose={() => setSelectedContact(null)}
          businessName={shopName}
          movements={activeMovements}
          canRecordPayment={canRecordPayment}
          canReceiveStock={canReceiveStock}
          onRecordPayment={(contact) => {
            setSelectedContact(null);
            setPaymentContact(contact);
          }}
          onSendDebtorReminder={(contact) => {
            setSelectedContact(null);
            setReminderDebtor(contact);
          }}
          onShareStatement={(contact) => {
            setSelectedContact(null);
            setShareContact(contact);
          }}
        />
      )}

      {paymentContact && paymentContact.customerId && (
        <RecordPaymentModal
          customerId={paymentContact.customerId}
          customerName={paymentContact.name}
          currentBalance={paymentContact.balance}
          isOpen
          onClose={() => setPaymentContact(null)}
        />
      )}

      {shareContact && (
        <ShareStatementModal
          isOpen
          onClose={() => setShareContact(null)}
          businessName={shopName}
          customerName={shareContact.name}
          customerPhone={shareContact.phone}
          balance={shareContact.balance}
          movements={activeMovements}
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

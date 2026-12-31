"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Users,
  Wallet,
  Truck,
  ClipboardCheck,
  CalendarCheck,
  Settings,
  LogOut,
  ChevronRight,
  Store,
  FileSpreadsheet,
  ReceiptText,
  Plus,
} from "lucide-react";

import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { getBrandingConfig } from "@/config/branding";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SettingsRow } from "@/components/ui/SettingsRow";
import { RippleLink } from "@/components/ui/Ripple";
import { useCurrentUser, hasAccountType } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { signOut } from "@/features/auth/logout";

const AddExpenseSheet = dynamic(
  () => import("@/features/expenses/components/AddExpenseSheet").then((m) => m.AddExpenseSheet),
  { ssr: false },
);

const ImportProductsModal = dynamic(
  () => import("@/features/inventory/components/ImportProductsModal").then((m) => m.ImportProductsModal),
  { ssr: false },
);

/**
 * The More Page — Streamlined operations & store management cockpit.
 * Dedicated to high-frequency shop floor workflows:
 * 1. Store Profile & User Card
 * 2. Daily Cash & Relationships (Contacts, Sales, Expenses, Close Day)
 * 3. Inventory & Stock Tools (Purchases, Stock Count, Import/Export)
 * 4. Store & System (Single entry point to Settings)
 * 5. Sign Out
 */
export default function MorePage() {
  const router = useRouter();
  const user = useCurrentUser();
  const branding = getBrandingConfig();
  const isOwnerOrAdmin = hasAccountType(user, ["BUSINESS_OWNER", "ADMIN"]);
  const [isOutflowOpen, setIsOutflowOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const businessProfile = useLiveQuery(
    () => getActiveBusinessProfile(),
    []
  );
  const storeName = businessProfile?.name?.trim() || branding.businessName;

  async function handleLogout() {
    await signOut();
    router.replace("/login?force=true");
  }

  const roleLabel =
    user.accountType === "BUSINESS_OWNER"
      ? "Owner"
      : user.accountType === "ADMIN"
        ? "Admin"
        : "Staff";

  return (
    <div className="flex flex-col gap-6 pb-24">
      <ScreenHeader title="More" hideBack={true} />

      {(hasCapability(user, "MANAGE_EXPENSES") || hasCapability(user, "RECEIVE_STOCK")) && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[length:var(--font-size-label)] font-semibold text-on-surface-muted">
            Quick actions
          </h2>
          <button
            type="button"
            onClick={() => setIsOutflowOpen(true)}
            className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-brand-accent px-4 text-[length:var(--font-size-body)] font-semibold text-brand-accent-contrast transition-opacity hover:opacity-95"
          >
            <Plus size={18} aria-hidden />
            Record expense or delivery
          </button>
        </section>
      )}

      {/* Store Identity & Profile Card */}
      <RippleLink
        href="/profile"
        prefetch={false}
        className="flex items-center justify-between gap-3.5 rounded-2xl bg-surface-container px-4 py-3.5 text-left hover:bg-surface-container-high transition-colors active:scale-[0.99]"
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-container text-on-brand-container">
          <Store size={22} aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-base font-bold text-on-surface">{storeName}</p>
            <span className="shrink-0 inline-flex items-center rounded-full bg-brand-container px-2 py-0.5 text-[length:var(--font-size-caption)] font-semibold text-on-brand-container uppercase tracking-wider">
              {roleLabel}
            </span>
          </div>
          <p className="truncate text-xs text-on-surface-muted mt-0.5" title={user.fullName || "My Account"}>
            {user.fullName ? `${user.fullName} · Profile & details` : "Manage store profile & account"}
          </p>
        </div>
        <ChevronRight size={18} className="shrink-0 text-on-surface-muted" aria-hidden />
      </RippleLink>

      {/* 1. Daily Cash & Relationships */}
      <section className="flex flex-col">
        <h2 className="px-1 pb-2 text-[12px] font-semibold uppercase tracking-wider text-on-surface-muted">
          Money and contacts
        </h2>
        <div className="flex flex-col divide-y divide-border/20 rounded-2xl bg-surface-container overflow-hidden">
          {hasCapability(user, "VIEW_CUSTOMERS") && (
            <SettingsRow
              icon={Users}
              tone="brand"
              label="Contacts and debtors"
              description="Customers, debtors owing you money, and wholesale suppliers"
              href="/contacts"
              prefetch={false}
            />
          )}

          {(hasCapability(user, "VIEW_OWN_SALES") || hasCapability(user, "VIEW_BRANCH_SALES")) && (
            <SettingsRow
              icon={ReceiptText}
              tone="brand"
              label="Sales and receipts"
              description="Past sales history and receipt reprinting"
              href="/sales"
              prefetch={false}
            />
          )}

          {hasCapability(user, "MANAGE_EXPENSES") && (
            <SettingsRow
              icon={Wallet}
              tone="warning"
              label="Expenses"
              description="Record daily shop spending, bills, transport, and cash payouts"
              href="/expenses"
              prefetch={false}
            />
          )}

          {hasCapability(user, "SUBMIT_RECONCILIATION") && (
            <SettingsRow
              icon={CalendarCheck}
              tone="brand"
              label="Close day"
              description="End-of-day register settlement and cash drawer tally"
              href="/close-day"
              prefetch={false}
            />
          )}
        </div>
      </section>

      {/* 2. Inventory & Stock Tools */}
      <section className="flex flex-col">
        <h2 className="px-1 pb-2 text-[12px] font-semibold uppercase tracking-wider text-on-surface-muted">
          Inventory tools
        </h2>
        <div className="flex flex-col divide-y divide-border/20 rounded-2xl bg-surface-container overflow-hidden">
          {(hasCapability(user, "RECEIVE_STOCK") || hasCapability(user, "SUBMIT_STOCK_COUNT")) && (
            <SettingsRow
              icon={hasCapability(user, "RECEIVE_STOCK") ? Truck : ClipboardCheck}
              tone="neutral"
              label="Stock"
              description="Receive deliveries and count stock on your shelves"
              href={hasCapability(user, "RECEIVE_STOCK") ? "/purchases" : "/stock-count"}
              prefetch={false}
            />
          )}

          {(isOwnerOrAdmin || hasCapability(user, "MANAGE_PRODUCTS")) && (
            <SettingsRow
              icon={FileSpreadsheet}
              tone="neutral"
              label="Product imports"
              description="Bulk upload or download products via Excel / CSV"
              onClick={() => setIsImportOpen(true)}
            />
          )}
        </div>
      </section>

      {/* 3. Store Management & System */}
      <section className="flex flex-col">
        <h2 className="px-1 pb-2 text-[12px] font-semibold uppercase tracking-wider text-on-surface-muted">
          Store settings
        </h2>
        <div className="flex flex-col rounded-2xl bg-surface-container overflow-hidden">
          {isOwnerOrAdmin ? (
            <SettingsRow
              icon={Settings}
              tone="neutral"
              label="Store and staff settings"
              description="Receipt details, branches, staff accounts & system backup"
              href="/settings"
              prefetch={false}
            />
          ) : (
            <SettingsRow
              icon={Settings}
              tone="neutral"
              label="App settings"
              description="Display theme, help guides & about"
              href="/settings"
              prefetch={false}
            />
          )}
        </div>
      </section>

      {/* Sign Out Button */}
      <button
        type="button"
        onClick={handleLogout}
        className="flex min-h-[var(--touch-target-min)] w-full items-center justify-center gap-2 rounded-2xl bg-danger/10 px-4 py-3 text-sm font-semibold text-danger hover:bg-danger/15 active:scale-[0.99] transition-all"
        title="Sign out"
      >
        <LogOut size={16} aria-hidden />
        <span>Sign out</span>
      </button>

      {isOutflowOpen ? (
        <AddExpenseSheet isOpen={isOutflowOpen} onClose={() => setIsOutflowOpen(false)} />
      ) : null}
      {isImportOpen ? (
        <ImportProductsModal
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          onImported={() => router.push("/products")}
        />
      ) : null}
    </div>
  );
}

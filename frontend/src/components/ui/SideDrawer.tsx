"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Truck,
  Store,
  Users,
  FileSpreadsheet,
  HelpCircle,
  CalendarCheck,
  Settings,
  X,
  ReceiptText,
  TrendingDown,
} from "lucide-react";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { getBrandingConfig } from "@/config/branding";
import { useSideDrawer } from "@/components/ui/DrawerContext";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import type { WorkerCapability } from "@/features/auth/authorization";
import { useIsStandalone, openInstallPrompt } from "@/lib/pwa-install";
import { Download } from "lucide-react";
import { acquireOverlayScrollLock } from "@/components/ui/overlay-scroll-lock";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  capability?: WorkerCapability;
}

interface DrawerSection {
  title: string;
  items: NavItem[];
}

export function SideDrawer() {
  const { isOpen, closeDrawer } = useSideDrawer();
  const pathname = usePathname();
  const user = useCurrentUser();

  // Dynamic store name from local business profile
  const businessProfile = useLiveQuery(
    () => getActiveBusinessProfile(),
    []
  );
  const branding = getBrandingConfig();
  const storeName = businessProfile?.name?.trim() || branding.businessName;

  const drawerRef = React.useRef<HTMLElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const isStandalone = useIsStandalone();

  // Close on path change
  useEffect(() => {
    closeDrawer();
  }, [pathname, closeDrawer]);

  // Handle escape key and focus trap
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!isOpen) return;
      if (e.key === "Escape") {
        closeDrawer();
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeDrawer]);

  // Lock body scroll when drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement;
    closeButtonRef.current?.focus({ preventScroll: true });
    const release = acquireOverlayScrollLock();
    return () => {
      release();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [isOpen]);

  /**
   * Material UI / M3 standard grouped drawer navigation:
   * Categorized into concise, non-overwhelming sections with clear hierarchy.
   */
  const sections: DrawerSection[] = [
    {
      title: "Daily operations",
      items: [
        {
          label: "Sales history",
          href: "/sales",
          icon: ReceiptText,
          capability: "VIEW_OWN_SALES",
        },
        {
          label: "Expenses",
          href: "/expenses",
          icon: TrendingDown,
          capability: "MANAGE_EXPENSES",
        },
        {
          label: "Restock history",
          href: "/purchases",
          icon: Truck,
          capability: "RECEIVE_STOCK",
        },
        {
          label: "Close day",
          href: "/close-day",
          icon: CalendarCheck,
          capability: "SUBMIT_RECONCILIATION",
        },
      ],
    },
    {
      title: "People",
      items: [
        {
          label: "Contacts and debtors",
          href: "/contacts",
          icon: Users,
          capability: "VIEW_CUSTOMERS",
        },
      ],
    },
    {
      title: "Business tools",
      items: [
        {
          label: "Import catalog",
          href: "/more/import-catalog",
          icon: FileSpreadsheet,
          capability: "MANAGE_PRODUCTS",
        },
        {
          label: "Settings",
          href: "/settings",
          icon: Settings,
        },
      ],
    },
  ];

  return (
    <>
      {/* Backdrop overlay */}
      <div
        className={`fixed inset-0 z-[var(--z-drawer)] bg-[var(--color-scrim)] transition-opacity duration-[var(--motion-duration-medium)] motion-reduce:transition-none ease-out ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={closeDrawer}
        aria-hidden="true"
      />

      {/* Slide-out Drawer Panel (M3 / Material UI specification, 60fps GPU accelerated) */}
      <aside
        ref={drawerRef}
        className={`fixed inset-y-0 top-0 bottom-0 left-0 z-[var(--z-drawer)] flex h-dvh max-h-dvh min-h-0 w-[310px] max-w-[85vw] flex-col bg-surface shadow-2xl transition-transform duration-[var(--motion-duration-medium)] motion-reduce:transition-none ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{
          transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
        }}
        aria-label="Navigation drawer"
        aria-hidden={!isOpen}
        inert={!isOpen || undefined}
      >
        {/* Drawer Header: Clean Identity Banner */}
        <div className="flex shrink-0 items-center justify-between px-4 pt-5 pb-4 bg-surface-container-low text-on-surface select-none">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-container text-on-brand-container">
              <Store size={20} aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <p className="truncate text-base font-semibold text-on-surface tracking-tight" title={storeName}>
                  {storeName}
                </p>
                <span className="shrink-0 inline-flex items-center rounded-full bg-surface-container-high px-2 py-0.5 text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
                  {user.accountType === "ADMIN"
                    ? "Admin"
                    : user.accountType === "BUSINESS_OWNER"
                    ? "Owner"
                    : "Staff"}
                </span>
              </div>
              <p className="truncate text-xs text-on-surface-muted font-medium mt-0.5" title={user.fullName || "User"}>
                {user.fullName || "User"}
              </p>
            </div>
          </div>
          <button
            type="button"
            ref={closeButtonRef}
            onClick={closeDrawer}
            aria-label="Close navigation drawer"
            className="flex min-h-[var(--touch-target-min)] min-w-[var(--touch-target-min)] items-center justify-center rounded-lg bg-white/10 text-white hover:bg-surface-container-high active:scale-95 transition-all shrink-0 ml-2"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        {/* Grouped Navigation Items (Material UI standard) */}
        <nav aria-label="Shop workflows" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4">
          {sections.map((section, sIdx) => {
            const visibleItems = section.items.filter(
              (item) => !item.capability || hasCapability(user, item.capability)
            );

            if (visibleItems.length === 0) return null;

            return (
              <div key={section.title} className="space-y-1">
                {sIdx > 0 && <div className="h-px bg-outline-variant/30 my-2.5 mx-2" />}
                <p className="px-3 pb-1 text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
                  {section.title}
                </p>
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`));

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={closeDrawer}
                      prefetch={false}
                      className={`flex min-h-[var(--touch-target-min)] items-center gap-3 rounded-xl px-3.5 py-2 text-[length:var(--font-size-body)] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 transition-colors ${
                        isActive
                          ? "bg-brand-accent/15 text-brand-accent-active font-semibold shadow-xs"
                          : "text-on-surface hover:bg-surface-container active:scale-[0.99]"
                      }`}
                      aria-current={isActive ? "page" : undefined}
                    >
                      <Icon
                        size={19}
                        className={isActive ? "text-brand-accent-active" : "text-on-surface-muted"}
                        aria-hidden
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Keep installation and support reachable without opening Settings. */}
        <div className="shrink-0 space-y-2 border-t border-border/40 bg-surface-container-low px-3.5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))]">
          {!isStandalone && (
            <button
              type="button"
              onClick={() => {
                closeDrawer();
                openInstallPrompt();
              }}
              className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-brand-accent bg-brand-accent/10 hover:bg-brand-accent/15 active:scale-[0.99] transition-all w-full text-left"
            >
              <Download size={16} className="text-brand-accent shrink-0" aria-hidden />
              <span>Install app on this device</span>
            </button>
          )}

          <Link
            href="/settings/help"
            onClick={closeDrawer}
            className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium text-on-surface hover:bg-surface-container transition-colors"
          >
            <HelpCircle size={16} className="text-on-surface-muted" aria-hidden />
            <span>Help and support</span>
          </Link>

        </div>
      </aside>
    </>
  );
}

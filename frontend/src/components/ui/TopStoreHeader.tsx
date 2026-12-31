"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, ChevronLeft, Bell } from "lucide-react";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import { useCurrentUserOptional } from "@/features/auth/use-current-user";
import { useSideDrawer } from "@/components/ui/DrawerContext";
import { useAlertBadgeCount } from "@/features/alerts/use-alert-center";
import { SyncIndicator } from "@/components/ui/SyncIndicator";
import { db, type LocalBranch } from "@/lib/db";
import { getBrandingConfig } from "@/config/branding";
import { tenantArray } from "@/lib/local-tenant";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { SearchBar } from "@/components/ui/SearchBar";
import { hasAppBackHistory } from "@/lib/app-history";
import { useAppScreenHeader } from "./ScreenHeaderContext";

const EMPTY_BRANCHES: LocalBranch[] = [];

const TITLE_PATTERNS: readonly [string, string][] = [
  ["/pos", "Sell"],
  ["/products/new", "Add product"],
  ["/products/import", "Import products"],
  ["/more/import-catalog", "Import products"],
  ["/products", "Products"],
  ["/reports", "Reports"],
  ["/more", "More"],
  ["/settings/help", "Help & support"],
  ["/settings/sharing", "Sharing"],
  ["/settings/branches", "Branches"],
  ["/settings/business", "Business profile"],
  ["/settings/data/reconciliation", "Review saved changes"],
  ["/settings/data", "Backup & data"],
  ["/settings/sync-health", "Cloud backup"],
  ["/settings", "Settings"],
  ["/contacts", "Contacts & debtors"],
  ["/customers", "Contacts & debtors"],
  ["/sales", "Sales & receipts"],
  ["/stock-count", "Stock count"],
  ["/purchases/new", "Receive delivery"],
  ["/purchases/update-stock", "Adjust stock"],
  ["/purchases", "Restock history"],
  ["/expenses/new", "Record expense"],
  ["/expenses", "Expenses"],
  ["/alerts", "Alerts"],
  ["/close-day", "Close day"],
  ["/staff/new", "Add staff"],
  ["/staff/audit", "Audit log"],
  ["/staff", "Staff & access"],
  ["/profile", "Profile"],
  ["/admin", "Super admin"],
  ["/offline", "Offline mode"],
  ["/welcome", "First product"],
] as const;

const PARENT_FALLBACKS: readonly [string, string][] = [
  ["/products/", "/products"],
  ["/more/", "/more"],
  ["/purchases/", "/purchases"],
  ["/expenses/", "/expenses"],
  ["/sales/", "/sales"],
  ["/staff/", "/staff"],
  ["/settings/", "/settings"],
  ["/contacts/", "/contacts"],
  ["/customers/", "/contacts"],
] as const;

export function getPageTitle(pathname: string): string {
  if (!pathname || pathname === "/" || pathname === "/dashboard" || pathname === "/business" || pathname === "/work") {
    return "Home";
  }
  const match = TITLE_PATTERNS.find(([pattern]) => pathname.includes(pattern));
  if (match) return match[1];

  const clean = pathname.replace(/^\/(business|work)\//, "").replace(/^\//, "").split("/")[0];
  if (!clean) return "Home";
  return clean.charAt(0).toUpperCase() + clean.slice(1).replace(/-/g, " ");
}

const ROOT_DESTINATIONS = new Set([
  "/",
  "/dashboard",
  "/pos",
  "/products",
  "/reports",
  "/more",
  "/settings",
  "/business",
  "/work",
]);

function isSubPage(pathname: string): boolean {
  if (!pathname) return false;
  const canonicalPath = pathname.replace(/^\/(business|work)(?=\/|$)/, "") || "/dashboard";
  return !ROOT_DESTINATIONS.has(canonicalPath);
}

/**
 * TopStoreHeader — Shared neutral top app bar.
 * Houses navigation, the page title, and a compact save/connection indicator.
 * Unifies mobile navigation hierarchy and eliminates redundant secondary headers.
 */
export function TopStoreHeader() {
  const currentUser = useCurrentUserOptional();
  const { openDrawer } = useSideDrawer();
  const pathname = usePathname();
  const router = useRouter();
  const alertCount = useAlertBadgeCount();
  const screen = useAppScreenHeader(pathname);
  const shellPrefix = pathname.match(/^\/(business|work)(?=\/|$)/)?.[0] ?? "";
  const route = pathname.slice(shellPrefix.length) || "/dashboard";
  const isDashboard = route === "/dashboard" || route === "/";
  const isProductList = route === "/products";
  const isSell = route === "/pos";
  const isSalesList = route === "/sales";
  const [productSearchValue, setProductSearchValue] = useState("");
  const [salesSearchValue, setSalesSearchValue] = useState("");
  const [selectedDashboardBranchId, setSelectedDashboardBranchId] = useState<string | null>(null);
  useEffect(() => {
    const onBranchChange = (event: Event) => {
      setSelectedDashboardBranchId((event as CustomEvent<string | null>).detail ?? null);
    };
    window.addEventListener("dashboard-branch-change", onBranchChange);
    return () => window.removeEventListener("dashboard-branch-change", onBranchChange);
  }, []);
  useEffect(() => {
    const onSearchDisplay = (event: Event) => {
      setSalesSearchValue((event as CustomEvent<string>).detail ?? "");
    };
    window.addEventListener("sales-search-display", onSearchDisplay);
    window.addEventListener("sell-search-display", onSearchDisplay);
    return () => { window.removeEventListener("sales-search-display", onSearchDisplay); window.removeEventListener("sell-search-display", onSearchDisplay); };
  }, []);
  useEffect(() => {
    const onSearchDisplay = (event: Event) => {
      setProductSearchValue((event as CustomEvent<string>).detail ?? "");
    };
    window.addEventListener("products-search-display", onSearchDisplay);
    return () => window.removeEventListener("products-search-display", onSearchDisplay);
  }, []);
  const businessProfile = useCachedLiveQuery(
    "header-business-profile",
    isDashboard ? "active" : "inactive",
    async () => isDashboard ? getActiveBusinessProfile() : undefined,
    [isDashboard],
    currentUser?.businessId,
  );
  const dashboardBranches = useCachedLiveQuery(
    "header-branches",
    isDashboard ? "active" : "inactive",
    () => isDashboard ? tenantArray(db.branches) : Promise.resolve(EMPTY_BRANCHES),
    [isDashboard],
    currentUser?.businessId,
    EMPTY_BRANCHES,
  ) ?? EMPTY_BRANCHES;
  const selectedBranchName = Array.isArray(dashboardBranches)
    ? dashboardBranches.find((branch) => branch.id === selectedDashboardBranchId)?.name
    : undefined;
  const pageTitle = screen?.title ?? (isDashboard
    ? selectedBranchName?.trim() || businessProfile?.name?.trim() || getBrandingConfig().businessName
    : getPageTitle(pathname));
  const showBack = isSubPage(route) || Boolean(screen?.onBack);

  const handleBack = () => {
    if (screen?.onBack) {
      screen.onBack();
      return;
    }
    if (hasAppBackHistory()) {
      router.back();
      return;
    }
    const match = PARENT_FALLBACKS.find(([prefix]) => route.startsWith(prefix));
    const destination = screen?.fallbackHref ?? match?.[1] ?? "/dashboard";
    router.replace(shellPrefix && destination.startsWith("/") ? (destination === "/dashboard" ? shellPrefix : `${shellPrefix}${destination}`) : destination);
  };

  return (
    <header
      className="sticky top-0 z-40 flex w-full flex-col bg-[var(--color-app-header)] text-[var(--color-on-app-header)] select-none"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      role="banner"
      aria-label="Application header"
    >
      <div className={`w-full flex ${isProductList || isSalesList || isSell ? "app-search-header" : "min-h-16"} items-center justify-between gap-3 px-4 sm:px-6 max-w-[var(--shell-content-max)] mx-auto`}>
        {/* Left: Navigation Affordance (Back Chevron on subpages, Hamburger Drawer on root tabs) + Page Name */}
        <div className="app-header-leading flex items-center gap-3 min-w-0 flex-1">
          {showBack ? (
            <button
              type="button"
              onClick={handleBack}
              aria-label="Go back"
              className="app-header-back-btn touch-hitbox flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-on-surface hover:bg-secondary-container active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
            >
              <ChevronLeft size={22} aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              onClick={openDrawer}
              aria-label="Open navigation menu"
              className="app-header-drawer-btn touch-hitbox flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-on-surface hover:bg-secondary-container active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
            >
              <Menu size={20} aria-hidden />
            </button>
          )}

          {isProductList || isSalesList || isSell ? (
            <div className="app-header-search min-w-0 flex-1">
              <h1 className="sr-only">{pageTitle}</h1>
              <SearchBar
                value={isProductList ? productSearchValue : salesSearchValue}
                onChange={(value) => {
                  if (isProductList) {
                    setProductSearchValue(value);
                    window.dispatchEvent(new CustomEvent("products-search-input", { detail: value }));
                    window.dispatchEvent(new CustomEvent("products-search-focus", { detail: Boolean(value.trim()) }));
                  } else {
                    setSalesSearchValue(value);
                    window.dispatchEvent(new CustomEvent(isSell ? "sell-search-input" : "sales-search-input", { detail: value }));
                    window.dispatchEvent(new CustomEvent(isSell ? "sell-search-focus" : "sales-search-focus", { detail: Boolean(value.trim()) }));
                  }
                }}
                onFocus={() => window.dispatchEvent(new CustomEvent(isProductList ? "products-search-focus" : isSell ? "sell-search-focus" : "sales-search-focus", { detail: true }))}
                onBlur={() => {
                  const activeValue = isProductList ? productSearchValue : salesSearchValue;
                  if (!activeValue.trim()) window.dispatchEvent(new CustomEvent(isProductList ? "products-search-focus" : isSell ? "sell-search-focus" : "sales-search-focus", { detail: false }));
                }}
                placeholder={isProductList || isSell ? "Search for products" : "Search sales"}
                ariaLabel={isProductList || isSell ? "Search products by name, SKU, or barcode" : "Search sales by receipt, product, or cashier"}
                shape="standalone"
              />
            </div>
          ) : (
            <h1
              className="truncate text-base sm:text-lg font-bold tracking-tight text-on-surface leading-tight"
              title={pageTitle}
            >
              {pageTitle}
            </h1>
          )}
        </div>

        <div className="app-header-utilities flex items-center gap-1 sm:gap-2 shrink-0">
          <SyncIndicator compact iconOnly />
          <Link
            href={`${shellPrefix}/alerts`}
            aria-label={alertCount > 0 ? `${alertCount} unread alerts` : "No unread alerts"}
            className="touch-hitbox relative flex h-12 w-12 items-center justify-center rounded-full text-on-surface-muted hover:text-on-surface hover:bg-secondary-container transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
          >
            <Bell size={22} className="sm:h-[22px] sm:w-[22px]" aria-hidden />
            {alertCount > 0 && (
              <span
                aria-hidden
                className="absolute top-1.5 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-badge-alert-bg px-1 text-[10px] font-bold leading-none tabular-nums text-badge-alert-fg ring-2 ring-[var(--color-app-header)]"
              >
                {alertCount > 99 ? "99+" : alertCount}
              </span>
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}

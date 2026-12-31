import {
  BarChart3,
  CalendarCheck,
  ClipboardCheck,
  FileSpreadsheet,
  HelpCircle,
  House,
  Menu,
  Package,
  Receipt,
  ReceiptText,
  Settings,
  ShoppingCart,
  TrendingDown,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

import { hasCapability, type WorkerCapability } from "@/features/auth/authorization";
import type { CurrentUser } from "@/features/auth/use-current-user";

export interface NavDestination {
  key: string;
  href: string;
  label: string;
  icon: LucideIcon;
  capability?: WorkerCapability;
  isMore?: boolean;
}

export interface NavSection {
  title: string;
  items: NavDestination[];
}

export const SECONDARY_ROUTES_PREFIXES = [
  "/more",
  "/contacts",
  "/customers",
  "/sales",
  "/expenses",
  "/purchases",
  "/settings",
  "/profile",
  "/staff",
  "/alerts",
] as const;

export const DELICATE_FORM_FLOWS = [
  "/products/new",
  "/settings/business",
  "/expenses/new",
  "/purchases/new",
  "/staff/new",
  "/close-day",
  "/welcome",
  "/onboarding",
] as const;

/** Extract `/business` or `/work` shell prefix so one registry serves every route alias. */
export function getShellPrefix(pathname: string | null | undefined): "" | "/business" | "/work" {
  if (!pathname) return "";
  if (pathname === "/business" || pathname.startsWith("/business/")) return "/business";
  if (pathname === "/work" || pathname.startsWith("/work/")) return "/work";
  return "";
}

/** Strip `/business` or `/work` prefix to match routes consistently. */
export function stripShellPrefix(pathname: string | null | undefined): string {
  if (!pathname) return "/";
  const prefix = getShellPrefix(pathname);
  if (!prefix) return pathname;
  return pathname.slice(prefix.length) || "/dashboard";
}

function prefixHref(href: string, shellPrefix: "" | "/business" | "/work"): string {
  if (!shellPrefix) return href;
  if (href === "/dashboard") return shellPrefix;
  if (href === "/settings" && shellPrefix === "/work") return "/work/profile";
  return `${shellPrefix}${href}`;
}

export function isDelicateFormRoute(pathname: string | null | undefined): boolean {
  const canonical = stripShellPrefix(pathname);
  if (!canonical) return false;
  if (/^\/products\/[^/]+$/.test(canonical) && canonical !== "/products/import") return true;
  return DELICATE_FORM_FLOWS.some((flow) => canonical === flow || canonical.startsWith(`${flow}/`));
}

export function isSecondaryDestination(pathname: string | null | undefined): boolean {
  const canonical = stripShellPrefix(pathname);
  if (!canonical) return false;
  return SECONDARY_ROUTES_PREFIXES.some(
    (prefix) => canonical === prefix || canonical.startsWith(`${prefix}/`),
  );
}

const OWNER_PRIMARY: readonly NavDestination[] = [
  { key: "home", href: "/dashboard", label: "Home", icon: House },
  { key: "products", href: "/products", label: "Products", icon: Package, capability: "VIEW_PRODUCTS" },
  { key: "sell", href: "/pos", label: "Sell", icon: Receipt, capability: "POS_SELL" },
  { key: "reports", href: "/reports", label: "Reports", icon: BarChart3, capability: "VIEW_REPORTS" },
  { key: "more", href: "/more", label: "More", icon: Menu, isMore: true },
];

const TABLET_OWNER_PRIMARY: readonly NavDestination[] = [
  { key: "home", href: "/dashboard", label: "Home", icon: House },
  { key: "products", href: "/products", label: "Products", icon: Package, capability: "VIEW_PRODUCTS" },
  { key: "sell", href: "/pos", label: "Sell", icon: Receipt, capability: "POS_SELL" },
  { key: "debtors", href: "/contacts", label: "Debtors", icon: Users, capability: "VIEW_CUSTOMERS" },
  { key: "reports", href: "/reports", label: "Reports", icon: BarChart3, capability: "VIEW_REPORTS" },
  { key: "settings", href: "/settings", label: "Settings", icon: Settings },
];

const DESKTOP_OWNER_PRIMARY: readonly NavDestination[] = [
  { key: "home", href: "/dashboard", label: "Home", icon: House },
  { key: "products", href: "/products", label: "Products", icon: Package, capability: "VIEW_PRODUCTS" },
  { key: "sell", href: "/pos", label: "Sell", icon: Receipt, capability: "POS_SELL" },
  { key: "debtors", href: "/contacts", label: "Debtors", icon: Users, capability: "VIEW_CUSTOMERS" },
  { key: "reports", href: "/reports", label: "Reports", icon: BarChart3, capability: "VIEW_REPORTS" },
  { key: "settings", href: "/settings", label: "Settings", icon: Settings },
  { key: "more", href: "/more", label: "More", icon: Menu, isMore: true },
];

const WORKER_PRIMARY: readonly NavDestination[] = [
  { key: "home", href: "/dashboard", label: "Home", icon: House },
  { key: "products", href: "/products", label: "Products", icon: Package, capability: "VIEW_PRODUCTS" },
  { key: "sell", href: "/pos", label: "Sell", icon: Receipt, capability: "POS_SELL" },
  { key: "stock", href: "/stock-count", label: "Stock", icon: ClipboardCheck, capability: "SUBMIT_STOCK_COUNT" },
  { key: "more", href: "/more", label: "More", icon: Menu, isMore: true },
];

const SIDEBAR_WORKER_PRIMARY: readonly NavDestination[] = [
  { key: "home", href: "/dashboard", label: "Home", icon: House },
  { key: "products", href: "/products", label: "Products", icon: Package, capability: "VIEW_PRODUCTS" },
  { key: "sell", href: "/pos", label: "Sell", icon: Receipt, capability: "POS_SELL" },
  { key: "stock", href: "/stock-count", label: "Stock", icon: ClipboardCheck, capability: "SUBMIT_STOCK_COUNT" },
  { key: "settings", href: "/settings", label: "Settings", icon: Settings },
];

/** Single capability-filtered primary navigation list shared by bottom bar, tablet rail, and desktop sidebar. */
export function getPrimaryNavItems(
  user: CurrentUser,
  shellPrefix: "" | "/business" | "/work" = "",
  variant: "compact" | "tablet" | "desktop" = "compact",
): NavDestination[] {
  const isOwnerOrAdmin = user.accountType === "BUSINESS_OWNER" || user.accountType === "ADMIN";
  const base = isOwnerOrAdmin
    ? variant === "desktop"
      ? DESKTOP_OWNER_PRIMARY
      : variant === "tablet"
        ? TABLET_OWNER_PRIMARY
        : OWNER_PRIMARY
    : variant === "tablet"
      ? SIDEBAR_WORKER_PRIMARY
      : WORKER_PRIMARY;
  return base
    .filter((item) => !item.capability || hasCapability(user, item.capability))
    .map((item) => ({ ...item, href: prefixHref(item.href, shellPrefix) }));
}

const SECONDARY_SECTIONS: readonly NavSection[] = [
  {
    title: "Daily operations",
    items: [
      { key: "sales", href: "/sales", label: "Sales history", icon: ReceiptText, capability: "VIEW_OWN_SALES" },
      { key: "expenses", href: "/expenses", label: "Expenses", icon: TrendingDown, capability: "MANAGE_EXPENSES" },
      { key: "purchases", href: "/purchases", label: "Restock history", icon: Truck, capability: "RECEIVE_STOCK" },
      { key: "close-day", href: "/close-day", label: "Close day", icon: CalendarCheck, capability: "SUBMIT_RECONCILIATION" },
    ],
  },
  {
    title: "People",
    items: [
      { key: "contacts", href: "/contacts", label: "Contacts and debtors", icon: Users, capability: "VIEW_CUSTOMERS" },
    ],
  },
  {
    title: "Business tools",
    items: [
      { key: "import-catalog", href: "/more/import-catalog", label: "Import catalog", icon: FileSpreadsheet, capability: "MANAGE_PRODUCTS" },
      { key: "settings", href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

/** Single capability-filtered secondary navigation groups shared by SideDrawer and expanded sidebars. */
export function getSecondaryNavSections(
  user: CurrentUser,
  shellPrefix: "" | "/business" | "/work" = "",
): NavSection[] {
  return SECONDARY_SECTIONS.map((section) => ({
    title: section.title,
    items: section.items
      .filter((item) => !item.capability || hasCapability(user, item.capability))
      .map((item) => ({ ...item, href: prefixHref(item.href, shellPrefix) })),
  })).filter((section) => section.items.length > 0);
}

export function getSecondaryFooterLinks(shellPrefix: "" | "/business" | "/work" = ""): NavDestination[] {
  return [
    { key: "help", href: prefixHref("/settings/help", shellPrefix), label: "Help and support", icon: HelpCircle },
  ];
}

const SECONDARY_DISPLAY: readonly { prefix: string; label: string; icon: LucideIcon }[] = [
  { prefix: "/sales", label: "Sales", icon: Receipt },
  { prefix: "/expenses", label: "Expenses", icon: TrendingDown },
  { prefix: "/purchases", label: "Stock", icon: ShoppingCart },
  { prefix: "/contacts", label: "Contacts", icon: Users },
  { prefix: "/customers", label: "Contacts", icon: Users },
  { prefix: "/settings", label: "Settings", icon: Settings },
  { prefix: "/close-day", label: "Close day", icon: CalendarCheck },
];

export function getSecondaryDisplayMeta(pathname: string | null | undefined) {
  const canonical = stripShellPrefix(pathname);
  return SECONDARY_DISPLAY.find((item) => canonical === item.prefix || canonical.startsWith(`${item.prefix}/`));
}

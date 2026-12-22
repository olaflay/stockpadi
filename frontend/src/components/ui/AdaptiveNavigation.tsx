"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  CalendarCheck,
  ClipboardCheck,
  House,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import { acquireOverlayScrollLock } from "@/components/ui/overlay-scroll-lock";
import { AlertBadge } from "@/components/ui/AlertBadge";

type Shell = "business" | "work";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: boolean;
}

const SECONDARY_PATHS: Record<Shell, NavItem[]> = {
  business: [
    { href: "/business/sales", label: "sales", icon: Receipt },
    { href: "/business/purchases", label: "stock in", icon: ShoppingCart },
    { href: "/business/customers", label: "customers", icon: Users },
    { href: "/business/stock-count", label: "stock count", icon: ClipboardCheck },
    { href: "/business/close-day", label: "close day", icon: CalendarCheck },
    { href: "/business/inventory", label: "inventory", icon: Boxes },
    { href: "/business/settings", label: "settings", icon: Settings },
  ],
  work: [
    { href: "/work/sales", label: "sales", icon: Receipt },
    { href: "/work/customers", label: "customers", icon: Users },
    { href: "/work/stock-count", label: "stock count", icon: ClipboardCheck },
    { href: "/work/close-day", label: "close day", icon: CalendarCheck },
    { href: "/work/inventory", label: "inventory", icon: Boxes },
    { href: "/work/profile", label: "profile", icon: Settings },
  ],
};

function primaryItems(shell: Shell): NavItem[] {
  const root = `/${shell}`;
  return [
    { href: root, label: "Home", icon: House, badge: true },
    { href: `${root}/pos`, label: "Sell", icon: Receipt },
    { href: `${root}/products`, label: "products", icon: Package },
    ...(shell === "business"
      ? [{ href: `${root}/reports`, label: "reports", icon: BarChart3 }]
      : [{ href: `${root}/stock-count`, label: "stock", icon: ClipboardCheck }]),
  ];
}

function pathMatches(pathname: string, href: string, root: string) {
  return pathname === href || (href !== root && pathname.startsWith(`${href}/`));
}

export function AdaptiveNavigation({ shell }: { shell: Shell }) {
  const pathname = usePathname();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const root = `/${shell}`;
  const primary = useMemo(() => primaryItems(shell), [shell]);
  const secondary = SECONDARY_PATHS[shell].filter((item) => !primary.some((tab) => tab.href === item.href));
  const selectedSecondary = secondary.find((item) => pathMatches(pathname, item.href, root));
  const MoreIcon = isMoreOpen ? X : selectedSecondary?.icon ?? Menu;

  useEffect(() => {
    if (!isMoreOpen) return;
    const returnFocusTo = moreButtonRef.current;
    const release = acquireOverlayScrollLock();
    const main = document.querySelector("main");
    const wasInert = main?.hasAttribute("inert");
    main?.setAttribute("inert", "");
    document.querySelector<HTMLElement>("#more-navigation-menu a")?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMoreOpen(false);
        returnFocusTo?.focus();
      }
    };
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("keydown", close); release(); if (!wasInert) main?.removeAttribute("inert"); returnFocusTo?.focus(); };
  }, [isMoreOpen]);

  return (
    <>
      <button
        type="button"
        aria-label="Close more menu"
        tabIndex={isMoreOpen ? 0 : -1}
        onClick={() => setIsMoreOpen(false)}
        className={`fixed inset-0 z-[var(--z-sticky)] bg-scrim backdrop-blur-[2px] transition-opacity duration-[var(--motion-duration-exit)] ease-[var(--easing-standard)] motion-reduce:backdrop-blur-none ${
          isMoreOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <section
        id="more-navigation-menu"
        aria-label="More navigation"
        aria-hidden={!isMoreOpen}
        inert={!isMoreOpen}
        className={`fixed bottom-[calc(var(--nav-dock-height)+env(safe-area-inset-bottom,0px)+var(--space-4))] left-[var(--space-3)] right-[var(--space-3)] z-[var(--z-drawer)] max-h-[min(62dvh,32rem)] overflow-y-auto rounded-[var(--radius-focus-block)] bg-surface/95 p-3 shadow-elevation-4 backdrop-blur-md transition-[opacity,transform] md:bottom-auto md:left-[calc(var(--nav-rail-width)+var(--space-4))] md:right-auto md:top-1/2 md:w-[22rem] md:-translate-y-1/2 ${
          isMoreOpen
            ? "pointer-events-auto translate-y-0 scale-100 opacity-100 md:-translate-y-1/2"
            : "pointer-events-none translate-y-3 scale-[0.96] opacity-0 md:-translate-x-2 md:-translate-y-1/2"
        } duration-[var(--motion-duration-enter)] ease-[var(--easing-emphasized-decelerate)]`}
      >
        <div className="flex items-center justify-between px-2 pb-2 pt-1">
          <h2 className="text-[length:var(--font-size-title)] font-semibold text-on-surface">more</h2>
          <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">quick access</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {secondary.map((item) => {
            const Icon = item.icon;
            const active = pathMatches(pathname, item.href, root);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => setIsMoreOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] px-2 py-3 text-center transition-[background-color,color,transform] duration-[var(--motion-duration-short)] active:scale-[0.96] ${
                  active
                    ? "bg-brand-container text-on-brand-container"
                    : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                }`}
              >
                <Icon size={22} aria-hidden />
                <span className="w-full truncate text-[length:var(--font-size-caption)] font-medium">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </section>

      <nav
        data-adaptive-navigation
        aria-label={`${shell} navigation`}
        className="fixed bottom-[max(var(--space-2),env(safe-area-inset-bottom,0px))] left-[var(--space-3)] right-[var(--space-3)] z-[var(--z-bottom-nav)] flex h-[var(--nav-dock-height)] items-stretch rounded-[var(--radius-focus-block)] bg-surface/95 p-1 shadow-elevation-3 backdrop-blur-md md:bottom-[var(--space-4)] md:left-[var(--space-4)] md:right-auto md:top-[var(--space-4)] md:h-auto md:w-[var(--nav-rail-width)] md:flex-col md:justify-center md:rounded-[var(--radius-focus-block)]"
      >
        {primary.map((item) => {
          const Icon = item.icon;
          const active = pathMatches(pathname, item.href, root);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-lg)] text-[length:var(--font-size-caption)] transition-colors duration-[var(--motion-duration-short)] md:min-h-16 md:flex-none ${
                active ? "bg-brand-container font-semibold text-on-brand-container" : "text-on-surface-muted hover:bg-surface-container-low"
              }`}
            >
              <Icon size={20} strokeWidth={active ? 2.3 : 1.8} aria-hidden />
              <span className="w-full truncate px-1 text-center">{item.label}</span>
              {item.badge ? <AlertBadge /> : null}
            </Link>
          );
        })}
        <button
          ref={moreButtonRef}
          type="button"
          aria-label={isMoreOpen ? "Close more options" : "Open more options"}
          aria-expanded={isMoreOpen}
          aria-controls="more-navigation-menu"
          onClick={() => setIsMoreOpen((open) => !open)}
          className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-lg)] text-[length:var(--font-size-caption)] transition-colors duration-[var(--motion-duration-short)] md:min-h-16 md:flex-none ${
            isMoreOpen || selectedSecondary
              ? "bg-brand-container font-semibold text-on-brand-container"
              : "text-on-surface-muted hover:bg-surface-container-low"
          }`}
        >
          <span className="relative h-5 w-5" aria-hidden>
            <MoreIcon
              size={20}
              className="absolute inset-0 animate-nav-icon-morph"
              strokeWidth={isMoreOpen || selectedSecondary ? 2.3 : 1.8}
            />
          </span>
          <span className="w-full truncate px-1 text-center">{selectedSecondary?.label ?? "more"}</span>
        </button>
      </nav>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";

import { useCurrentUser } from "@/features/auth/use-current-user";
import { isNavAllowedOnRoute, useNavigation } from "@/components/ui/NavigationContext";
import { MoreSheetModal } from "@/components/ui/MoreSheetModal";
import { useOnlineStatus } from "@/lib/use-online-status";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  getPrimaryNavItems,
  getSecondaryDisplayMeta,
  getSecondaryFooterLinks,
  getSecondaryNavSections,
  getShellPrefix,
  isDelicateFormRoute,
  isSecondaryDestination,
  stripShellPrefix,
} from "@/components/ui/navigation-registry";

/**
 * Single adaptive navigation tree (mobile bottom bar, landscape slim rail,
 * collapsible tablet icon rail with expandable labels, and laptop/desktop sidebar).
 * CSS controls placement and expansion from one DOM tree so SSR paints cleanly
 * with zero hydration flash and minimal memory overhead on 2GB Android devices.
 */
export function BottomNav() {
  const pathname = usePathname();
  const user = useCurrentUser();
  const { isNavVisible, isKeyboardVisible, isSearchActive } = useNavigation();
  const isOnline = useOnlineStatus();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isRailExpanded, setIsRailExpanded] = useState(false);
  const isSideRail = useMediaQuery("(min-width: 600px), ((max-height: 479px) and (pointer: coarse))");
  const isLaptopSidebar = useMediaQuery("(min-width: 1200px)");
  // A persistent rail stays available during a POS cart flow, but search,
  // keyboard and routes that intentionally suppress navigation still hide it.
  const effectiveNavVisible = isSideRail
    ? isNavAllowedOnRoute(pathname) && !isKeyboardVisible && !isSearchActive
    : isNavVisible;

  // Sync rail expansion state to root so CSS can push content inline at >=1024px
  // and overlay below 1024px without duplicating DOM nodes.
  useEffect(() => {
    const root = document.documentElement;
    if (isRailExpanded) root.dataset.navExpanded = "true";
    else delete root.dataset.navExpanded;
    return () => {
      delete root.dataset.navExpanded;
    };
  }, [isRailExpanded]);

  useEffect(() => {
    if (!isRailExpanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsRailExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isRailExpanded]);

  // Delicate exclusion: hide navigation only on full-screen creation forms and wizards.
  if (isDelicateFormRoute(pathname)) {
    return null;
  }

  const shellPrefix = getShellPrefix(pathname);
  const canonicalPath = stripShellPrefix(pathname);
  const items = getPrimaryNavItems(user, shellPrefix);
  const secondarySections = getSecondaryNavSections(user, shellPrefix);
  const footerLinks = getSecondaryFooterLinks(shellPrefix);
  const isSecondary = isSecondaryDestination(pathname);
  const secondary = getSecondaryDisplayMeta(pathname);

  const connection = typeof navigator === "undefined" ? undefined :
    (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const canPrefetch = isOnline && !connection?.saveData && !connection?.effectiveType?.endsWith("2g");

  const closeOverlayOnNavigate = () => {
    setIsMoreOpen(false);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setIsRailExpanded(false);
    }
  };

  return (
    <>
      {isRailExpanded && (
        <button
          type="button"
          aria-label="Collapse navigation menu"
          onClick={() => setIsRailExpanded(false)}
          className="app-nav-scrim fixed inset-0 z-[calc(var(--z-bottom-nav)-1)] bg-[var(--color-scrim)]"
        />
      )}

      <nav
        data-bottom-nav
        data-expanded={isRailExpanded ? "true" : "false"}
        data-nav-hidden={!effectiveNavVisible ? "true" : undefined}
        inert={!effectiveNavVisible}
        aria-label="Main navigation"
        className={`app-nav fixed bottom-0 left-0 right-0 z-[var(--z-bottom-nav)] flex bg-surface-container gpu-layer transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
          effectiveNavVisible ? "translate-y-0 opacity-100" : "translate-y-full opacity-0 pointer-events-none"
        }`}
        style={{
          paddingBottom: "max(0.35rem, calc(env(safe-area-inset-bottom, 0px) + 0.15rem))",
          willChange: "transform, opacity",
        }}
      >
        <div aria-hidden className="app-nav-blanket absolute top-full inset-x-0 h-32 bg-surface-container pointer-events-none" />

        {/* Expand/collapse tab shown on side-rail viewports (tablets, landscape phones, laptops) */}
        <button
          type="button"
          onClick={() => setIsRailExpanded((prev) => !prev)}
          aria-expanded={isRailExpanded}
          aria-controls="side-nav-secondary"
          aria-label="Toggle navigation menu"
          title="Toggle navigation menu"
          className="app-nav-expand-btn hidden min-h-[var(--touch-target-min)] shrink-0 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
        >
          {isRailExpanded ? <PanelLeftClose size={20} aria-hidden /> : <PanelLeftOpen size={20} aria-hidden />}
          <span className="app-nav-label truncate text-xs font-semibold">Menu</span>
        </button>

        <div className="app-nav-primary flex flex-1 items-stretch">
          {items.map((item) => {
            const isMore = Boolean(item.isMore);
            const itemCanonical = stripShellPrefix(item.href);
            let isActive = false;
            if (!isMoreOpen) {
              if (isMore) {
                isActive = isSecondary;
              } else if (itemCanonical === "/dashboard") {
                isActive = canonicalPath === "/dashboard";
              } else {
                isActive = canonicalPath === itemCanonical || canonicalPath.startsWith(`${itemCanonical}/`);
              }
            }
            const Icon = isMore ? (isMoreOpen ? X : secondary?.icon ?? item.icon) : item.icon;

            if (isMore) {
              return (
                <button
                  key={item.href}
                  type="button"
                  id={`tour-nav-${item.label.toLowerCase()}`}
                  onClick={() => setIsMoreOpen((prev) => !prev)}
                  title={secondary?.label ?? item.label}
                  className={`app-nav-item app-nav-more-btn flex min-h-[var(--touch-target-min)] flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 py-1 text-[length:var(--font-size-caption)] leading-tight transition-colors duration-[var(--motion-duration-short)] ${
                    isActive ? "font-semibold text-on-surface" : "text-on-surface-muted"
                  }`}
                  aria-expanded={isMoreOpen}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={isMoreOpen ? "Close more options menu" : "Open more options menu"}
                >
                  <span
                    className={`app-nav-pill relative flex h-7 w-12 sm:w-14 items-center justify-center rounded-full transition-all duration-[var(--motion-duration-short)] ${
                      isActive ? "bg-brand-container text-on-brand-container" : "text-on-surface-muted"
                    }`}
                  >
                    <Icon size={20} strokeWidth={isActive ? 2.3 : 1.8} aria-hidden />
                  </span>
                  <span className="app-nav-label truncate">{secondary?.label ?? item.label}</span>
                </button>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                id={`tour-nav-${item.label.toLowerCase()}`}
                prefetch={canPrefetch ? null : false}
                title={item.label}
                onClick={closeOverlayOnNavigate}
                className={`app-nav-item flex min-h-[var(--touch-target-min)] flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 py-1 text-[length:var(--font-size-caption)] leading-tight transition-colors duration-[var(--motion-duration-short)] ${
                  isActive ? "font-semibold text-on-surface" : "text-on-surface-muted"
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                <span
                  className={`app-nav-pill relative flex h-7 w-12 sm:w-14 items-center justify-center rounded-full transition-all duration-[var(--motion-duration-short)] ${
                    isActive ? "bg-brand-container text-on-brand-container" : "text-on-surface-muted"
                  }`}
                >
                  <Icon size={20} strokeWidth={isActive ? 2.3 : 1.8} aria-hidden />
                </span>
                <span className="app-nav-label truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Secondary destinations appear only when the tablet rail expands or on laptop/desktop sidebar. */}
        {(isRailExpanded || isLaptopSidebar) && (
        <div id="side-nav-secondary" className="app-nav-secondary-list hidden min-h-0 flex-1 flex-col overflow-y-auto pt-3">
          {secondarySections.map((section) => (
            <div key={section.title} className="mb-3 flex flex-col gap-0.5">
              <p className="app-nav-label px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                {section.title}
              </p>
              {section.items.map((item) => {
                const Icon = item.icon;
                const itemCanonical = stripShellPrefix(item.href);
                const active = canonicalPath === itemCanonical || canonicalPath.startsWith(`${itemCanonical}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={canPrefetch ? null : false}
                    title={item.label}
                    onClick={closeOverlayOnNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`app-nav-subitem flex min-h-10 items-center gap-3 rounded-full px-3 text-xs font-medium transition-colors ${
                      active
                        ? "bg-brand-container font-semibold text-on-brand-container"
                        : "text-on-surface-muted hover:bg-surface-container-high hover:text-on-surface"
                    }`}
                  >
                    <Icon size={18} className="shrink-0" aria-hidden />
                    <span className="app-nav-label truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
          <div className="mt-auto pt-2">
            {footerLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={canPrefetch ? null : false}
                  onClick={closeOverlayOnNavigate}
                  className="app-nav-subitem flex min-h-10 items-center gap-3 rounded-full px-3 text-xs font-medium text-on-surface-muted transition-colors hover:bg-surface-container-high hover:text-on-surface"
                >
                  <Icon size={18} className="shrink-0" aria-hidden />
                  <span className="app-nav-label truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
        )}
      </nav>

      {/* More Modal Overlay (mobile portrait) */}
      {isMoreOpen && (
        <MoreSheetModal
          isOpen={isMoreOpen}
          onClose={() => setIsMoreOpen(false)}
          activePath={pathname}
        />
      )}
    </>
  );
}

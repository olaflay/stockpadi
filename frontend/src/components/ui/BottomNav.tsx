"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { useCurrentUser } from "@/features/auth/use-current-user";
import { NavIcon } from "@/components/ui/NavIcon";
import { isNavAllowedOnRoute, useNavigation } from "@/components/ui/NavigationContext";
import { MoreSheetModal } from "@/components/ui/MoreSheetModal";
import { handleImportProductsLinkClick } from "@/features/inventory/import-products-modal-trigger";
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
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);
  const [flyoutStyle, setFlyoutStyle] = useState<React.CSSProperties | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const isSideRail = useMediaQuery(
    "(min-width: 600px), ((min-width: 520px) and (max-height: 479px) and (pointer: coarse))"
  );
  const isLaptopSidebar = useMediaQuery("(min-width: 1200px)");
  const useSideMoreFlyout = isSideRail && isLaptopSidebar;
  // A persistent rail stays available during a POS cart flow, but search,
  // keyboard and routes that intentionally suppress navigation still hide it.
  const effectiveNavVisible = isSideRail
    ? isNavAllowedOnRoute(pathname) && !isKeyboardVisible && !isSearchActive
    : isNavVisible;

  // Sync tablet rail expansion and desktop sidebar collapse to root for clean CSS offset sync.
  useEffect(() => {
    const root = document.documentElement;
    if (isRailExpanded && !isLaptopSidebar) root.dataset.navExpanded = "true";
    else delete root.dataset.navExpanded;
    if (isDesktopCollapsed && isLaptopSidebar) root.dataset.navCollapsed = "true";
    else delete root.dataset.navCollapsed;
    return () => {
      delete root.dataset.navExpanded;
      delete root.dataset.navCollapsed;
    };
  }, [isRailExpanded, isDesktopCollapsed, isLaptopSidebar]);

  useEffect(() => {
    if (!isRailExpanded && !isMoreOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsRailExpanded(false);
        setIsMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isRailExpanded, isMoreOpen]);

  useEffect(() => {
    if (!useSideMoreFlyout || !isMoreOpen) return;
    const positionFlyout = () => {
      const btnRect = moreBtnRef.current?.getBoundingClientRect();
      const navRect = navRef.current?.getBoundingClientRect();
      if (!btnRect || !navRect) return;
      const onRightSide = btnRect.left + btnRect.width / 2 > window.innerWidth / 2;
      const inTopHalf = btnRect.top + btnRect.height / 2 < window.innerHeight / 2;
      const topOffset = Math.max(12, btnRect.top);
      const bottomOffset = Math.max(12, window.innerHeight - btnRect.bottom);
      setFlyoutStyle({
        ...(inTopHalf
          ? { top: `${topOffset}px`, maxHeight: `calc(100dvh - ${topOffset + 12}px)` }
          : { bottom: `${bottomOffset}px`, maxHeight: `calc(100dvh - ${bottomOffset + 12}px)` }),
        ...(onRightSide
          ? { right: `${Math.max(12, window.innerWidth - navRect.left + 10)}px` }
          : { left: `${Math.max(12, navRect.right + 10)}px` }),
      });
    };
    positionFlyout();
    window.addEventListener("resize", positionFlyout);
    return () => window.removeEventListener("resize", positionFlyout);
  }, [useSideMoreFlyout, isMoreOpen]);

  // Delicate exclusion: hide navigation only on full-screen creation forms and wizards.
  if (isDelicateFormRoute(pathname)) {
    return null;
  }

  const shellPrefix = getShellPrefix(pathname);
  const canonicalPath = stripShellPrefix(pathname);
  const navVariant = isLaptopSidebar ? "desktop" : isSideRail ? "tablet" : "compact";
  const items = getPrimaryNavItems(user, shellPrefix, navVariant);
  const primaryKeys = new Set(items.map((i) => i.key));
  const secondarySections = getSecondaryNavSections(user, shellPrefix)
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (!isSideRail) return true;
        if (item.key === "contacts" && primaryKeys.has("debtors")) return false;
        if (item.key === "settings" && primaryKeys.has("settings")) return false;
        return true;
      }),
    }))
    .filter((section) => section.items.length > 0);
  const footerLinks = getSecondaryFooterLinks(shellPrefix);
  const isSecondary =
    isSecondaryDestination(pathname) &&
    !(isSideRail && (
      (primaryKeys.has("debtors") && (canonicalPath === "/contacts" || canonicalPath.startsWith("/contacts/"))) ||
      (primaryKeys.has("settings") && (canonicalPath === "/settings" || canonicalPath.startsWith("/settings/")))
    ));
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
      {isRailExpanded && !isLaptopSidebar && (
        <button
          type="button"
          aria-label="Collapse navigation menu"
          onClick={() => setIsRailExpanded(false)}
          className="app-nav-scrim fixed inset-0 z-[var(--z-drawer)] bg-[var(--color-scrim)] animate-modal-scrim-in"
        />
      )}

      <nav
        ref={navRef}
        data-bottom-nav
        data-expanded={isRailExpanded && !isLaptopSidebar ? "true" : "false"}
        data-collapsed={isDesktopCollapsed && isLaptopSidebar ? "true" : "false"}
        data-nav-hidden={!effectiveNavVisible ? "true" : undefined}
        inert={!effectiveNavVisible}
        aria-label="Main navigation"
        className={`app-nav fixed bottom-0 left-0 right-0 flex bg-surface-container gpu-layer transition-[transform,opacity,width] duration-[var(--motion-duration-medium)] ease-[var(--easing-spring-subtle)] motion-reduce:transition-none ${
          isRailExpanded && !isLaptopSidebar ? "z-[calc(var(--z-drawer)+1)]" : "z-[var(--z-bottom-nav)]"
        } ${
          effectiveNavVisible ? "translate-y-0 opacity-100" : "translate-y-full opacity-0 pointer-events-none"
        }`}
        style={{
          paddingBottom: "max(0.35rem, calc(env(safe-area-inset-bottom, 0px) + 0.15rem))",
          willChange: "transform, opacity",
        }}
      >
        <div aria-hidden className="app-nav-blanket absolute top-full inset-x-0 h-32 bg-surface-container pointer-events-none" />

        {/* Dedicated sidebar collapse/expand toggle (distinct from More) */}
        <button
          type="button"
          onClick={() => {
            setIsMoreOpen(false);
            if (isLaptopSidebar) setIsDesktopCollapsed((prev) => !prev);
            else setIsRailExpanded((prev) => !prev);
          }}
          aria-expanded={isLaptopSidebar ? !isDesktopCollapsed : isRailExpanded}
          aria-controls="side-nav-secondary"
          aria-label={
            isLaptopSidebar
              ? isDesktopCollapsed ? "Expand sidebar" : "Collapse sidebar"
              : isRailExpanded ? "Collapse sidebar" : "Expand sidebar"
          }
          title={
            isLaptopSidebar
              ? isDesktopCollapsed ? "Expand sidebar" : "Collapse sidebar"
              : isRailExpanded ? "Collapse sidebar" : "Expand sidebar"
          }
          className="app-nav-expand-btn hidden h-11 w-11 min-h-[var(--touch-target-min)] min-w-[var(--touch-target-min)] shrink-0 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
        >
          {(isLaptopSidebar ? !isDesktopCollapsed : isRailExpanded) ? (
            <PanelLeftClose size={20} strokeWidth={1.9} className="shrink-0" aria-hidden />
          ) : (
            <PanelLeftOpen size={20} strokeWidth={1.9} className="shrink-0" aria-hidden />
          )}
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
            const activeSecondary = isSecondary ? secondary : null;

            if (isMore) {
              const moreIconKey = activeSecondary
                ? activeSecondary.prefix === "/contacts" || activeSecondary.prefix === "/customers"
                  ? "debtors"
                  : activeSecondary.prefix.slice(1)
                : item.key;
              return (
                <button
                  ref={moreBtnRef}
                  key={item.href}
                  type="button"
                  id={`tour-nav-${item.label.toLowerCase()}`}
                  onClick={() => setIsMoreOpen((prev) => !prev)}
                  title={activeSecondary?.label ?? item.label}
                  className={`app-nav-item app-nav-more-btn flex min-h-[var(--touch-target-min)] flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 py-1 text-[length:var(--font-size-caption)] leading-tight transition-colors duration-[var(--motion-duration-short)] ${
                    isActive || isMoreOpen ? "font-semibold text-on-surface" : "text-on-surface-muted"
                  }`}
                  aria-expanded={isMoreOpen}
                  aria-haspopup={useSideMoreFlyout ? "menu" : "dialog"}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={isMoreOpen ? "Close more options menu" : "Open more options menu"}
                >
                  <span
                    className={`app-nav-pill relative flex h-7 w-12 sm:w-14 items-center justify-center rounded-full transition-[background-color,color,transform] duration-[var(--motion-duration-micro)] ease-[var(--easing-spring-subtle)] active:scale-[0.92] ${
                      isActive || isMoreOpen ? "bg-brand-container text-on-brand-container" : "text-on-surface-muted"
                    }`}
                  >
                    <NavIcon
                      itemKey={moreIconKey}
                      active={isActive}
                      isOpen={isMoreOpen}
                      fallbackIcon={activeSecondary?.icon ?? item.icon}
                      size={20}
                    />
                  </span>
                  <span className="app-nav-label truncate">{activeSecondary?.label ?? item.label}</span>
                </button>
              );
            }

            const isSell = item.key === "sell";

            return (
              <Link
                key={item.href}
                href={item.href}
                id={`tour-nav-${item.label.toLowerCase()}`}
                prefetch={canPrefetch ? null : false}
                title={item.label}
                onClick={closeOverlayOnNavigate}
                className={`app-nav-item flex min-h-[var(--touch-target-min)] flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 py-1 text-[length:var(--font-size-caption)] leading-tight transition-colors duration-[var(--motion-duration-short)] ${
                  isActive
                    ? "font-semibold text-on-surface"
                    : isSell
                      ? "font-medium text-brand-accent"
                      : "text-on-surface-muted"
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                <span
                  data-nav-pill={item.key}
                  className={`app-nav-pill relative flex h-7 w-12 sm:w-14 items-center justify-center rounded-full transition-[background-color,color,transform,box-shadow] duration-[var(--motion-duration-micro)] ease-[var(--easing-spring-subtle)] active:scale-[0.92] ${
                    isSell
                      ? isActive
                        ? "bg-brand-accent text-brand-accent-contrast shadow-xs"
                        : "text-brand-accent"
                      : isActive
                        ? "bg-brand-container text-on-brand-container"
                        : "text-on-surface-muted"
                  }`}
                >
                  <NavIcon
                    itemKey={item.key}
                    active={isActive}
                    fallbackIcon={item.icon}
                    size={20}
                  />
                </span>
                <span className="app-nav-label truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Secondary destinations appear only when the tablet rail expands manually. */}
        {isRailExpanded && !isLaptopSidebar && (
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
                    onClick={(event) => {
                      if (item.key === "import-catalog") {
                        handleImportProductsLinkClick(event, closeOverlayOnNavigate);
                      } else {
                        closeOverlayOnNavigate();
                      }
                    }}
                    aria-current={active ? "page" : undefined}
                    className={`app-nav-subitem flex min-h-10 items-center gap-3 rounded-full px-3 text-sm font-medium transition-colors ${
                      active
                        ? "bg-brand-container font-semibold text-on-brand-container"
                        : "text-on-surface-muted hover:bg-surface-container-high hover:text-on-surface"
                    }`}
                  >
                    <Icon size={18} className="shrink-0" aria-hidden />
                    <span className="app-nav-label min-w-0 leading-snug">{item.label}</span>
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

      {/* Side flyout popover on tablet/landscape rail; bottom sheet on portrait phone */}
      {isMoreOpen && useSideMoreFlyout ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => setIsMoreOpen(false)}
            className="fixed inset-0 z-[var(--z-drawer)] bg-transparent"
          />
          <div
            role="menu"
            aria-label="More navigation menu"
            style={flyoutStyle ?? undefined}
            className="fixed z-[calc(var(--z-drawer)+1)] w-60 overflow-y-auto rounded-2xl bg-surface-container-low p-2 shadow-[var(--shadow-elevation-3)] animate-flyout-in"
          >
            {secondarySections.map((section, sectionIdx) => (
              <div
                key={section.title}
                className={sectionIdx > 0 ? "mt-2 border-t border-outline-variant/25 pt-2" : ""}
              >
                <p className="px-3 pb-1 text-[11px] font-semibold text-on-surface-muted">
                  {section.title}
                </p>
                <div className="flex flex-col gap-0.5">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const itemCanonical = stripShellPrefix(item.href);
                    const active = canonicalPath === itemCanonical || canonicalPath.startsWith(`${itemCanonical}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        role="menuitem"
                        prefetch={canPrefetch ? null : false}
                        onClick={(event) => {
                          if (item.key === "import-catalog") {
                            handleImportProductsLinkClick(event, closeOverlayOnNavigate);
                          } else {
                            closeOverlayOnNavigate();
                          }
                        }}
                        className={`flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                          active
                            ? "bg-brand-container font-semibold text-on-brand-container"
                            : "text-on-surface hover:bg-surface-container-high"
                        }`}
                      >
                        <Icon size={18} className={active ? "shrink-0 text-on-brand-container" : "shrink-0 text-on-surface-muted"} aria-hidden />
                        <span className="min-w-0 leading-snug">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
            {footerLinks.length > 0 && (
              <div className="mt-2 border-t border-outline-variant/25 pt-2">
                {footerLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      prefetch={canPrefetch ? null : false}
                      onClick={closeOverlayOnNavigate}
                      className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-on-surface-muted transition-colors hover:bg-surface-container-high hover:text-on-surface"
                    >
                      <Icon size={18} className="shrink-0" aria-hidden />
                      <span className="min-w-0 leading-snug">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : isMoreOpen ? (
        <MoreSheetModal
          isOpen={isMoreOpen}
          onClose={() => setIsMoreOpen(false)}
          activePath={pathname}
        />
      ) : null}
    </>
  );
}

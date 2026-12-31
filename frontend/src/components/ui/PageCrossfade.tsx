"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { stripShellPrefix } from "@/components/ui/navigation-registry";

export type RouteTransitionKind = "fade-through" | "forward" | "back";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const ROOT_DESTINATIONS = new Set([
  "/dashboard",
  "/products",
  "/pos",
  "/reports",
  "/more",
  "/contacts",
  "/settings",
  "/stock-count",
  "/admin",
  "/admin/broadcasts",
  "/admin/settings",
]);

const MORE_CHILD_DESTINATIONS = new Set([
  "/sales",
  "/expenses",
  "/purchases",
  "/close-day",
  "/contacts",
  "/settings",
  "/more/import-catalog",
  "/profile",
]);

function normalizeRoute(pathname: string | null | undefined): string {
  const canonical = stripShellPrefix(pathname);
  return canonical === "/" ? "/dashboard" : canonical;
}

/**
 * Classifies route transitions following Material Design 3 motion semantics:
 * - Sibling primary tabs use neutral Fade Through.
 * - Drilling into detail/creation/sub-routes uses Shared Axis X Forward.
 * - Returning up to a parent or root destination uses Shared Axis X Back.
 */
export function resolveRouteTransition(
  previousPathname: string | null,
  nextPathname: string,
): RouteTransitionKind {
  if (!previousPathname) return "fade-through";

  const prev = normalizeRoute(previousPathname);
  const next = normalizeRoute(nextPathname);
  if (prev === next) return "fade-through";

  // Parent -> child or detail route (e.g. /products -> /products/new, /sales -> /sales/123)
  if (
    next.startsWith(`${prev}/`) ||
    (prev === "/contacts" && next.startsWith("/customers/")) ||
    (prev === "/more" && MORE_CHILD_DESTINATIONS.has(next))
  ) {
    return "forward";
  }

  // Child or detail route -> parent (e.g. /products/new -> /products, /sales/123 -> /sales)
  if (
    prev.startsWith(`${next}/`) ||
    (next === "/contacts" && prev.startsWith("/customers/")) ||
    (next === "/more" && MORE_CHILD_DESTINATIONS.has(prev))
  ) {
    return "back";
  }

  const prevIsRoot = ROOT_DESTINATIONS.has(prev);
  const nextIsRoot = ROOT_DESTINATIONS.has(next);

  // Returning from any non-root workflow (alerts, close-day, profile, detail page) back to a root tab.
  if (!prevIsRoot && nextIsRoot) {
    return "back";
  }

  // Drilling from a root tab (e.g. Home -> Alerts, Home -> Close day) into a secondary screen.
  if (prevIsRoot && !nextIsRoot) {
    return "forward";
  }

  return "fade-through";
}

/**
 * M3 route-aware GPU-accelerated transition wrapper inside persistent app shells.
 */
export function PageCrossfade({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const contentRef = useRef<HTMLDivElement>(null);
  const [navState, setNavState] = useState<{
    current: string;
    transition: RouteTransitionKind;
  }>(() => ({
    current: pathname,
    transition: "fade-through",
  }));

  if (navState.current !== pathname) {
    setNavState({
      current: pathname,
      transition: resolveRouteTransition(navState.current, pathname),
    });
  }

  useIsomorphicLayoutEffect(() => {
    const scrollRegion = contentRef.current?.closest("main");
    if (scrollRegion) scrollRegion.scrollTop = 0;
  }, [pathname]);

  return (
    <div
      ref={contentRef}
      key={pathname}
      data-transition={navState.transition}
      className="flex shrink-0 flex-col animate-page-crossfade"
    >
      {children}
    </div>
  );
}

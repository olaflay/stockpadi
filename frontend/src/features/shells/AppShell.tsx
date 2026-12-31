"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { BannerStrip } from "@/components/ui/BannerStrip";
import { ScreenHeaderProvider } from "@/components/ui/ScreenHeaderContext";
import { BottomNav } from "@/components/ui/BottomNav";
import { DrawerProvider } from "@/components/ui/DrawerContext";
import { TopStoreHeader } from "@/components/ui/TopStoreHeader";
import { SideDrawer } from "@/components/ui/SideDrawer";
import { SyncEngine } from "@/features/sync/SyncEngine";
import { KeyboardScrollHandler } from "@/components/ui/KeyboardScrollHandler";
import { NavigationProvider } from "@/components/ui/NavigationContext";
import { TooltipProvider } from "@/components/ui/TooltipContext";
import { OfflineNavigationGuard } from "@/components/ui/OfflineNavigationGuard";
import { BroadcastProvider, BroadcastBanner } from "@/features/alerts/BroadcastProvider";
import { PageCrossfade } from "@/components/ui/PageCrossfade";
import { AdaptiveExperience } from "@/components/ui/AdaptiveExperience";
import { setBottomPortalElement } from "@/components/ui/BottomPortal";
import { getShellPrefix, stripShellPrefix } from "@/components/ui/navigation-registry";
import { OPEN_IMPORT_PRODUCTS_EVENT } from "@/features/inventory/import-products-modal-trigger";

const GuidedTour = dynamic(
  () => import("@/features/onboarding/components/GuidedTour").then((m) => m.GuidedTour),
  { ssr: false },
);

const ImportProductsModal = dynamic(
  () => import("@/features/inventory/components/ImportProductsModal").then((m) => m.ImportProductsModal),
  { ssr: false },
);

const InstallBanner = dynamic(
  () => import("@/components/ui/InstallBanner").then((m) => m.InstallBanner),
  { ssr: false },
);

function GlobalImportProductsHost() {
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const onOpen = (event: Event) => {
      event.preventDefault();
      setIsOpen(true);
    };
    window.addEventListener(OPEN_IMPORT_PRODUCTS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_IMPORT_PRODUCTS_EVENT, onOpen);
  }, []);

  if (!isOpen) return null;

  return (
    <ImportProductsModal
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      onImported={() => {
        const canonical = stripShellPrefix(pathname);
        if (canonical !== "/products" && !canonical.startsWith("/products/")) {
          router.push(`${getShellPrefix(pathname)}/products`);
        }
      }}
    />
  );
}

/**
 * Single adaptive application shell shared by all authenticated app routes
 * (`/dashboard`, `/pos`, `/products`, `/business/*`, `/work/*`, etc.).
 * Layout offsets flow strictly from CSS `--shell-*` custom properties so SSR
 * paints the exact frame with zero hydration flash and zero duplicate nav trees.
 */
export function AppShell({
  children,
  showTour = false,
}: {
  children: React.ReactNode;
  showTour?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();

  // Warm high-frequency workspace chunks once startup settles on fast connections
  // without racing first paint or refetching all 5 tabs on every navigation.
  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || connection?.effectiveType?.endsWith("2g")) return;

    const prefix = getShellPrefix(pathname);
    const primaryRoutes = [
      prefix || "/dashboard",
      `${prefix}/pos`,
      `${prefix}/products`,
    ];

    const warmRoutes = () => {
      if (typeof router.prefetch !== "function") return;
      for (const route of primaryRoutes) {
        if (route !== pathname) router.prefetch(route);
      }
    };

    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      const id = idleWindow.requestIdleCallback(warmRoutes, { timeout: 2500 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmRoutes, 900);
    return () => window.clearTimeout(timer);
  }, [pathname, router]);
  // Desktop/laptop shortcut: `/` or `Ctrl/Cmd+K` focuses the header search box.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      const isCommandK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      const isSlash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditing;
      if (!isCommandK && !isSlash) return;

      const searchInput = document.querySelector<HTMLInputElement>('header [role="searchbox"], header input[type="search"]');
      if (!searchInput) return;
      event.preventDefault();
      searchInput.focus();
      searchInput.select?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <DrawerProvider>
      <NavigationProvider>
        <TooltipProvider>
          <KeyboardScrollHandler />
          <BroadcastProvider>
            <ScreenHeaderProvider>
              <div className="app-shell flex h-[var(--app-visible-height,100dvh)] max-h-dvh w-full max-w-full flex-col overflow-hidden bg-surface">
                <AdaptiveExperience />
                <TopStoreHeader />
                <SyncEngine />
                {showTour ? <GuidedTour /> : null}
                <OfflineNavigationGuard />
                <BannerStrip />
                <BroadcastBanner />
                <SideDrawer />
                <main className="app-shell-main relative z-20 mx-auto flex min-h-0 min-w-0 w-full max-w-[var(--shell-content-max)] flex-1 flex-col overflow-x-hidden overflow-y-auto px-4 pt-2 pb-[calc(var(--shell-nav-bottom)+var(--shell-safe-bottom)+6rem)] sm:px-6 sm:pt-2.5">
                  <PageCrossfade>{children}</PageCrossfade>
                </main>
                <div ref={setBottomPortalElement} id="app-shell-bottom-portal" />
                {/* Global safe-area bottom blanket: applies only while the mobile bottom bar is visible. */}
                <div
                  aria-hidden
                  className="app-shell-bottom-blanket pointer-events-none fixed bottom-0 inset-x-0 z-0 bg-surface-container"
                  style={{ height: "max(16px, env(safe-area-inset-bottom, 16px))" }}
                />
                {/* Deep overscroll blanket: guards against bounce/pull down to ensure zero canvas leak */}
                <div
                  aria-hidden
                  className="app-shell-bottom-blanket pointer-events-none fixed -bottom-32 inset-x-0 z-0 h-40 bg-surface-container"
                />
                <BottomNav />
                <InstallBanner />
                <GlobalImportProductsHost />
              </div>
            </ScreenHeaderProvider>
          </BroadcastProvider>
        </TooltipProvider>
      </NavigationProvider>
    </DrawerProvider>
  );
}

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { BannerStrip } from "@/components/ui/BannerStrip";
import { ScreenHeaderProvider } from "@/components/ui/ScreenHeaderContext";
import { SyncEngine } from "@/features/sync/SyncEngine";
import { DrawerProvider } from "@/components/ui/DrawerContext";
import { TopStoreHeader } from "@/components/ui/TopStoreHeader";
import { SideDrawer } from "@/components/ui/SideDrawer";
import { AdaptiveNavigation } from "@/components/ui/AdaptiveNavigation";
import { AdaptiveExperience } from "@/components/ui/AdaptiveExperience";
import { PageCrossfade } from "@/components/ui/PageCrossfade";

import { NavigationProvider, useNavigation } from "@/components/ui/NavigationContext";
import { TooltipProvider } from "@/components/ui/TooltipContext";
import { KeyboardScrollHandler } from "@/components/ui/KeyboardScrollHandler";
import { OfflineNavigationGuard } from "@/components/ui/OfflineNavigationGuard";
import { BroadcastProvider, BroadcastBanner } from "@/features/alerts/BroadcastProvider";
import { flushProductImageQueue } from "@/features/inventory/product-image-queue";

type Shell = "business" | "work";

/**
 * Standard 5-button bottom interaction area per Samsung One UI.
 * Exactly 5 buttons keep touch targets roomy and thumb-reachable on mobile.
 * All additional administrative/management tools are in the Google Drive-style
 * side drawer triggered from the top-left hamburger menu.
 */
function ShellContent({ shell, children }: { shell: Shell; children: React.ReactNode }) {
  const { isNavVisible } = useNavigation();
  const router = useRouter();
  const user = useCurrentUser();
  const accountType = user.accountType ?? "WORKER";

  useEffect(() => {
    const flush = () => { void flushProductImageQueue().catch(() => undefined); };
    flush();
    const timer = window.setInterval(flush, 20_000);
    window.addEventListener("online", flush);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", flush);
    };
  }, []);

  useEffect(() => {
    if (shell === "business" && accountType === "WORKER") router.replace("/work");
    if (shell === "work" && accountType === "BUSINESS_OWNER") router.replace("/business");
    if (shell === "work" && accountType === "ADMIN") router.replace("/admin");
  }, [accountType, router, shell]);

  return (
    <DrawerProvider>
      <div className="flex h-[var(--app-visible-height,100dvh)] max-h-dvh w-full max-w-full flex-col overflow-hidden bg-surface">
        <AdaptiveExperience />
        <TopStoreHeader />
        <SyncEngine />
        <BannerStrip />
        <OfflineNavigationGuard />
        <BroadcastBanner />
        <SideDrawer />
        <main className={`min-h-0 min-w-0 flex-1 flex flex-col overflow-x-hidden overflow-y-auto px-4 sm:px-6 pt-4 sm:pt-5 w-full max-w-xl md:max-w-5xl md:pl-[calc(var(--nav-rail-width)+var(--space-10))] xl:max-w-7xl mx-auto pb-[calc(var(--nav-dock-height)+env(safe-area-inset-bottom)+6rem)] md:pb-8`}>
          <PageCrossfade>{children}</PageCrossfade>
        </main>
        {isNavVisible ? <AdaptiveNavigation shell={shell} /> : null}
      </div>
    </DrawerProvider>
  );
}

export function ExperienceShell({ shell, children }: { shell: Shell; children: React.ReactNode }) {
  return (
    <AuthProvider>
      <NavigationProvider>
        <TooltipProvider>
          <KeyboardScrollHandler />
          <BroadcastProvider><ScreenHeaderProvider><ShellContent shell={shell}>{children}</ShellContent></ScreenHeaderProvider></BroadcastProvider>
        </TooltipProvider>
      </NavigationProvider>
    </AuthProvider>
  );
}

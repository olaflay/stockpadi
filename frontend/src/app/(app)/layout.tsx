"use client";

import { BannerStrip } from "@/components/ui/BannerStrip";
import { ScreenHeaderProvider } from "@/components/ui/ScreenHeaderContext";
import { BottomNav } from "@/components/ui/BottomNav";
import { DrawerProvider } from "@/components/ui/DrawerContext";
import { TopStoreHeader } from "@/components/ui/TopStoreHeader";
import { SideDrawer } from "@/components/ui/SideDrawer";
import { SyncEngine } from "@/features/sync/SyncEngine";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { GuidedTour } from "@/features/onboarding/components/GuidedTour";
import { LegacyShellGuard } from "@/features/shells/LegacyShellGuard";
import { KeyboardScrollHandler } from "@/components/ui/KeyboardScrollHandler";
import { NavigationProvider, useNavigation } from "@/components/ui/NavigationContext";
import { TooltipProvider } from "@/components/ui/TooltipContext";
import { OfflineNavigationGuard } from "@/components/ui/OfflineNavigationGuard";
import { BroadcastProvider, BroadcastBanner } from "@/features/alerts/BroadcastProvider";
import { PageCrossfade } from "@/components/ui/PageCrossfade";

function AppShellBody({ children }: { children: React.ReactNode }) {
  const { isNavVisible } = useNavigation();

  return (
    <div className="flex h-[var(--app-visible-height,100dvh)] max-h-dvh w-full max-w-full flex-col overflow-hidden bg-surface">
      <TopStoreHeader />
      <SyncEngine />
      <GuidedTour />
      <OfflineNavigationGuard />
      <BannerStrip />
      <BroadcastBanner />
      <SideDrawer />
      <main
        className={`relative z-20 min-h-0 min-w-0 flex-1 flex flex-col overflow-x-hidden overflow-y-auto px-4 sm:px-6 pt-2 sm:pt-2.5 w-full max-w-xl md:max-w-2xl mx-auto transition-[padding] duration-200 ${
          isNavVisible ? "pb-18 sm:pb-20" : "pb-[max(1.25rem,env(safe-area-inset-bottom,1.25rem))]"
        }`}
      >
        <PageCrossfade>{children}</PageCrossfade>
      </main>
      {/* Global safe-area bottom blanket: guarantees every subpage, form, and wizard blankets the curved chin */}
      <div
        aria-hidden
        className="fixed bottom-0 inset-x-0 pointer-events-none z-0 bg-surface-container"
        style={{
          height: "max(16px, env(safe-area-inset-bottom, 16px))",
        }}
      />
      {/* Deep overscroll blanket: guards against bounce/pull down to ensure zero canvas leak */}
      <div
        aria-hidden
        className="fixed -bottom-32 inset-x-0 h-40 pointer-events-none z-0 bg-surface-container"
      />
      <BottomNav />
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <LegacyShellGuard>
        <DrawerProvider>
          <NavigationProvider>
            <TooltipProvider>
              <KeyboardScrollHandler />
              <BroadcastProvider><ScreenHeaderProvider><AppShellBody>{children}</AppShellBody></ScreenHeaderProvider></BroadcastProvider>
            </TooltipProvider>
          </NavigationProvider>
        </DrawerProvider>
      </LegacyShellGuard>
    </AuthProvider>
  );
}

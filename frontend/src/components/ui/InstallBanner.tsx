"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Download, Share, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { RippleButton } from "@/components/ui/Ripple";
import { getBrandingConfig } from "@/config/branding";
import {
  useIsIos,
  useIsStandalone,
  isInstallPromptDismissed,
  rememberInstallPromptDismissal,
  OPEN_INSTALL_MODAL_EVENT,
} from "@/lib/pwa-install";

const IosInstallModal = dynamic(
  () => import("@/components/ui/IosInstallModal").then((m) => m.IosInstallModal),
  { ssr: false },
);

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === "undefined") return null;
    return (window as Window & { __stockpadiInstallPrompt?: BeforeInstallPromptEvent | null })
      .__stockpadiInstallPrompt ?? null;
  });
  const isIos = useIsIos();
  const isStandalone = useIsStandalone();
  const [isDismissed, setIsDismissed] = useState(() => isInstallPromptDismissed());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const pathname = usePathname();
  const branding = getBrandingConfig();

  useEffect(() => {
    const beforeInstallHandler = (e: Event) => {
      e.preventDefault();
      (window as Window & { __stockpadiInstallPrompt?: Event | null }).__stockpadiInstallPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const appInstalledHandler = () => {
      (window as Window & { __stockpadiInstallPrompt?: Event | null }).__stockpadiInstallPrompt = null;
      setIsDismissed(true);
      setIsModalOpen(false);
      setDeferredPrompt(null);
    };

    // Handler for programmatic triggers (e.g. from SideDrawer or Settings)
    const openModalHandler = () => {
      if (isIos) {
        setIsModalOpen(true);
      } else if (deferredPrompt) {
        void (async () => {
          try {
            await deferredPrompt.prompt();
            const choice = await deferredPrompt.userChoice;
            if (choice.outcome === "accepted") {
              setIsDismissed(true);
            }
          } catch {
            // Hardened browsers or already-consumed prompt must not bubble unhandled rejection
          }
        })();
      } else {
        // Fallback on desktop/other browser without deferred prompt
        setIsModalOpen(true);
      }
    };

    window.addEventListener("beforeinstallprompt", beforeInstallHandler);
    window.addEventListener("appinstalled", appInstalledHandler);
    window.addEventListener(OPEN_INSTALL_MODAL_EVENT, openModalHandler);

    return () => {
      window.removeEventListener("beforeinstallprompt", beforeInstallHandler);
      window.removeEventListener("appinstalled", appInstalledHandler);
      window.removeEventListener(OPEN_INSTALL_MODAL_EVENT, openModalHandler);
    };
  }, [deferredPrompt, isIos]);

  const handleInstallClick = async () => {
    if (isIos) {
      setIsModalOpen(true);
      return;
    }
    if (!deferredPrompt) {
      setIsModalOpen(true);
      return;
    }
    try {
      await deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === "accepted") {
        setIsDismissed(true);
      }
    } catch {
      // Ignore user cancellation or prompt errors
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    rememberInstallPromptDismissal();
    setIsDismissed(true);
  };

  // The automatic prompt belongs on Dashboard. The explicit install action
  // remains available elsewhere without covering task buttons or form fields.
  const onDashboard = pathname === "/dashboard" || pathname === "/business" || pathname === "/work";
  const visible = onDashboard && !isStandalone && !isDismissed && (isIos || Boolean(deferredPrompt));

  return (
    <>
      {visible && (
        <div
          role="status"
          aria-live="polite"
          data-install-banner="true"
          className="fixed left-[calc(var(--shell-nav-start)+var(--shell-safe-left)+0.75rem)] right-[calc(var(--shell-nav-end)+var(--shell-safe-right)+0.75rem)] bottom-[calc(var(--shell-nav-bottom)+max(0.75rem,var(--shell-safe-bottom)))] z-45 flex items-center justify-between gap-3 rounded-2xl bg-brand-accent p-3.5 text-brand-accent-contrast shadow-[var(--shadow-elevation-3)] animate-step-in transition-all duration-200 sm:left-auto sm:right-[calc(var(--shell-nav-end)+var(--shell-safe-right)+1rem)] sm:max-w-md"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Download size={18} className="shrink-0" />
            {isIos ? (
              <span className="text-[length:var(--font-size-caption)] font-medium leading-tight">
                Install {branding.businessName}: tap{" "}
                <Share size={13} className="inline-block mx-0.5 -mt-0.5" /> then &ldquo;Add to Home Screen&rdquo;
              </span>
            ) : (
              <span className="text-[length:var(--font-size-caption)] font-medium truncate">
                Install {branding.businessName} for faster, offline access
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isIos ? (
              <RippleButton
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="rounded-[var(--radius-inline)] bg-brand-accent-contrast px-2.5 py-1 text-[length:var(--font-size-caption)] font-semibold text-brand-accent hover:opacity-90 transition-opacity"
              >
                Instructions
              </RippleButton>
            ) : (
              <RippleButton
                type="button"
                onClick={handleInstallClick}
                className="rounded-[var(--radius-inline)] bg-brand-accent-contrast px-3 py-1 text-[length:var(--font-size-caption)] font-semibold text-brand-accent hover:opacity-90 transition-opacity"
              >
                Install
              </RippleButton>
            )}

            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install prompt"
              className="flex min-h-[var(--touch-target-min)] min-w-[var(--touch-target-min)] items-center justify-center rounded-full text-brand-accent-contrast hover:bg-brand-accent-contrast/15 transition-colors"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {isModalOpen ? (
        <IosInstallModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
        />
      ) : null}
    </>
  );
}

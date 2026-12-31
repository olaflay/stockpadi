"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DatabaseZap, Store } from "lucide-react";
import { StateCard } from "@/components/ui/StateCard";
import { getBrandingConfig } from "@/config/branding";
import { readFastPathAuthSession } from "@/features/auth/auth-session-sync";
import { openStartupDestination, recoverStartupWorkspace, resolveStartupDestination, withStartupTimeout } from "@/features/auth/startup-route";

type StartupState = "opening" | "recovering" | "blocked";

const HYDRATION_WATCHDOG = `
  window.__stockpadiStartupHydrated = false;
  window.setTimeout(function () {
    if (window.__stockpadiStartupHydrated) return;
    var loading = document.querySelector('[data-startup-loading]');
    var recovery = document.querySelector('[data-startup-static-recovery]');
    if (loading) loading.setAttribute('hidden', '');
    if (recovery) recovery.removeAttribute('hidden');
  }, 7000);
`;

function predictStartupDestination(): string {
  const fastPath = readFastPathAuthSession();
  if (!fastPath) return "/login?force=true";
  if (fastPath.user.accountType === "ADMIN") return "/admin";
  if (fastPath.user.accountType === "BUSINESS_OWNER" && fastPath.user.businessStatus === "verified" && !fastPath.user.emailVerified) {
    return "/verify-email";
  }
  return "/dashboard";
}

/** Routes into onboarding or straight to the dashboard based on local state, no network round trip. */
export default function Home() {
  const { prefetch, replace } = useRouter();
  const branding = getBrandingConfig();
  const [startupState, setStartupState] = useState<StartupState>("opening");
  const startupRead = useRef<ReturnType<typeof resolveStartupDestination> | null>(null);

  useEffect(() => {
    (window as typeof window & { __stockpadiStartupHydrated?: boolean }).__stockpadiStartupHydrated = true;

    // Warm the predicted destination bundle in parallel with the local Dexie lookup so the
    // transition into the workspace renders without a JS chunk waterfall.
    if (typeof navigator === "undefined" || navigator.onLine) {
      const connection = typeof navigator === "undefined" ? undefined :
        (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
      if (!connection?.saveData && !connection?.effectiveType?.endsWith("2g") && typeof prefetch === "function") {
        prefetch(predictStartupDestination());
      }
    }

    const initialRead = startupRead.current ??= withStartupTimeout(resolveStartupDestination());
    let cancelled = false;

    const openWorkspace = async () => {
      try {
        const destination = await initialRead;
        if (!cancelled) openStartupDestination(destination, replace);
        return;
      } catch (error) {
        if (!cancelled) console.error("[StartupRoute] Could not read local app state:", error);
      }

      if (cancelled) return;
      setStartupState("recovering");
      const recovered = await recoverStartupWorkspace();
      if (cancelled) return;
      if (!recovered) {
        setStartupState("blocked");
        return;
      }

      try {
        const destination = await withStartupTimeout(resolveStartupDestination());
        if (!cancelled) openStartupDestination(destination, replace);
      } catch (error) {
        console.error("[StartupRoute] Recovery completed but local routing still failed:", error);
        if (!cancelled) setStartupState("blocked");
      }
    };

    void openWorkspace();
    return () => { cancelled = true; };
  }, [prefetch, replace]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-6 py-8 text-center">
      <script dangerouslySetInnerHTML={{ __html: HYDRATION_WATCHDOG }} />
      {startupState === "blocked" ? (
        <StateCard
          icon={DatabaseZap}
          tone="warning"
          title="Couldn’t open the app"
          description="If the app is open elsewhere on this device, close it there and try again."
          action={{ label: "Try again", onClick: () => window.location.reload() }}
          secondaryAction={{ label: "Recovery help", onClick: () => replace("/offline") }}
        />
      ) : (
        <section data-startup-loading className="animate-content-reveal flex w-full max-w-sm flex-col items-center">
          <span
            aria-hidden
            className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-container text-on-brand-container shadow-elevation-1"
          >
            <Store size={26} />
          </span>
          <h1 role="status" className="text-title-lg font-bold tracking-tight text-on-surface">
            {startupState === "recovering" ? "Still opening…" : `Opening ${branding.businessName}…`}
          </h1>
          <div aria-hidden className="mx-auto mt-4 h-1 w-32 overflow-hidden rounded-full bg-brand-accent/15">
            <div className="startup-progress-segment h-full w-1/3 rounded-full bg-brand-accent" />
          </div>
        </section>
      )}
      <section
        data-startup-static-recovery
        hidden
        className="w-full max-w-sm rounded-[var(--radius-card)] bg-surface-container p-6 text-center shadow-[var(--shadow-elevation-2)]"
      >
        <DatabaseZap className="mx-auto size-8 text-warning" aria-hidden />
        <h2 className="mt-4 text-title-lg font-bold text-on-surface">Couldn’t open the app</h2>
        <p className="mt-2 text-body text-on-surface-muted">Try again or open recovery help.</p>
        <div className="mt-6 grid gap-2">
          {/* Deliberately native: this recovery path must work when Next/React chunks fail to hydrate. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="rounded-[var(--radius-control)] bg-brand-accent px-5 py-3 font-semibold text-brand-accent-contrast" href="/">
            Try again
          </a>
          <a className="rounded-[var(--radius-control)] px-5 py-3 font-semibold text-on-surface" href="/offline.html">
            Recovery help
          </a>
        </div>
      </section>
    </main>
  );
}

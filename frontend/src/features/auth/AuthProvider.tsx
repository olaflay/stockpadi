"use client";

import { createContext, Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { db, SESSION_SINGLETON_ID } from "@/lib/db";
import { Skeleton } from "@/components/ui/Skeleton";
import type { CurrentUser } from "@/features/auth/use-current-user";
import { removeLegacyTestUser } from "@/features/auth/legacy-cleanup";
import { refreshSession, sessionExpiryFromNow } from "@/features/auth/session";
import { cacheServerBusinessProfile, getBusinessProfile } from "@/lib/local-business-profile";
import { serverGet } from "@/platform/api/backend-client";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { WORKER_CAPABILITIES, type WorkerCapability } from "@/features/auth/authorization";
import {
  clearFastPathAuthSession,
  readFastPathAuthSession,
  writeFastPathAuthSession,
  type FastPathAuthSession,
} from "@/features/auth/auth-session-sync";
import { ensureStoragePersistence } from "@/lib/storage-persistence";
import { adminReviewRoute } from "@/features/auth/admin-review-route";

const subscribeToHydration = () => () => {};

export const CurrentUserContext = createContext<CurrentUser | null>(null);

/**
 * Watchdog timeout in milliseconds. If session resolution does not resolve within
 * 4,000ms and no fast-path session exists, the watchdog mounts an in-place
 * recovery modal ("App storage is taking longer than usual — Tap to reload")
 * without destroying valid credentials or forcing a logout redirect.
 */
export const AUTH_WATCHDOG_TIMEOUT_MS = 4000;

/**
 * The one place that decides "is this device logged in." Wraps the
 * authenticated app shell (src/app/(app)/layout.tsx) so every screen under
 * it can call useCurrentUser() and get a resolved user synchronously,
 * instead of every screen separately handling a loading/no-session state.
 *
 * Implements a Two-Tier Fast-Path Auth Pipeline:
 * - Tier 1: Synchronous localStorage mirror (auth-session-sync) hydrates
 *   instantly on cold start (0ms), eliminating blank skeletons and cold-boot hangs.
 * - Tier 2: Dexie IndexedDB live query runs asynchronously to keep the session
 *   refreshed and verify authoritative tenant isolation.
 * - Deadlock Recovery: Stalled storage delays NEVER trigger destructive redirects.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const sessionRefreshed = useRef(false);
  const [watchdogTripped, setWatchdogTripped] = useState(false);
  // Keep server markup and the first hydration render identical, then use the cache.
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [fastPathSession] = useState<FastPathAuthSession | null>(() =>
    readFastPathAuthSession()
  );

  useEffect(() => {
    void removeLegacyTestUser();
    void ensureStoragePersistence().catch(() => false);
  }, []);

  const resolved = useLiveQuery(async () => {
    try {
      const session = await db.session.get(SESSION_SINGLETON_ID);
      if (!session) {
        return { kind: "needs-login" as const };
      }
      if (new Date(session.expiresAt).getTime() < Date.now()) return { kind: "expired" as const };
      const user = await db.localUsers.get(session.userId);
      if (!user || !user.isActive || !user.accountType) return { kind: "no-session" as const };
      return {
        kind: "active" as const,
        user: {
          id: user.id,
          fullName: user.fullName,
          emailVerified: user.emailVerified,
          accountType: user.accountType,
          permissions: (user.permissions ?? []).filter((permission): permission is WorkerCapability =>
            (WORKER_CAPABILITIES as readonly string[]).includes(permission)
          ),
          businessId: user.businessId,
          branchIds: user.branchIds ?? [],
          businessStatus: user.businessStatus,
        },
      };
    } catch (err) {
      console.warn("AuthProvider session resolution failed:", err);
      return { kind: "no-session" as const };
    }
  }, []);

  // Sync fast-path mirror when IndexedDB produces an authoritative resolution
  useEffect(() => {
    if (!resolved) return;

    if (resolved.kind === "active") {
      writeFastPathAuthSession(resolved.user, sessionExpiryFromNow());

    } else if (
      resolved.kind === "expired" ||
      resolved.kind === "no-session" ||
      resolved.kind === "needs-login"
    ) {
      clearFastPathAuthSession();

    }
  }, [resolved]);

  // Determine active user across Tier 1 (fast-path) and Tier 2 (Dexie live query)
  const activeUser: CurrentUser | null =
    !hydrated ? null : resolved?.kind === "active"
      ? resolved.user
      : (!resolved && fastPathSession ? fastPathSession.user : null);

  const businessId = activeUser?.businessId;
  const userId = activeUser?.id;
  useLayoutEffect(() => {
    void setLocalBusinessId(businessId).catch(() => {});
  }, [businessId]);

  useEffect(() => {
    if (!userId || !businessId) return;
    let disposed = false;
    let busy = false;
    const refreshMissingProfile = async () => {
      if (!navigator.onLine || busy) return;
      busy = true;
      try {
        if (await getBusinessProfile(businessId)) return;
        const profile = await serverGet<Record<string, unknown>>("/api/business/profile");
        if (!disposed) await cacheServerBusinessProfile(businessId, profile);
      } catch {
        // The offline workspace can load before the business label is available.
      } finally {
        busy = false;
      }
    };
    void refreshMissingProfile();
    window.addEventListener("online", refreshMissingProfile);
    return () => {
      disposed = true;
      window.removeEventListener("online", refreshMissingProfile);
    };
  }, [businessId, userId]);

  // Routing guards — only redirect when authoritative resolution requires it or for role-specific routes
  useEffect(() => {
    // If Dexie has explicitly resolved an unauthenticated state, redirect to login
    if (resolved) {
      if (
        resolved.kind === "expired" ||
        resolved.kind === "no-session" ||
        resolved.kind === "needs-login"
      ) {
        if (!pathname.startsWith("/login")) {
          const review = adminReviewRoute(pathname);
          router.replace(review ? `/login?force=true&review=${encodeURIComponent(review)}` : "/login?force=true");
        }
        return;
      }
    }

    if (!activeUser) return;

    if (activeUser.accountType === "ADMIN") {
      if (!pathname.startsWith("/admin")) {
        router.replace("/admin");
      }
      return;
    }

    if (activeUser.accountType === "BUSINESS_OWNER") {
      // Unverified accounts can use the app locally; cloud sync is gated by verification status
      if (
        activeUser.businessStatus === "verified" &&
        !activeUser.emailVerified &&
        !pathname.startsWith("/verify-email")
      ) {
        router.replace("/verify-email");
      }
    }
  }, [resolved, activeUser, router, pathname]);

  // Non-destructive watchdog supervisor:
  // If no active user is available (neither via fast-path nor Dexie) and storage takes longer
  // than 4,000ms, mount an in-place recovery modal.
  // Storage delays are NEVER treated as authentication failures.
  useEffect(() => {
    if (activeUser) {

      return;
    }

    const timer = setTimeout(() => {
      setWatchdogTripped(true);
      // NOTE: We deliberately do NOT execute router.replace("/login?force=true") here.
    }, AUTH_WATCHDOG_TIMEOUT_MS);

    return () => clearTimeout(timer);
  }, [activeUser]);

  // Refresh session expiry once per mount, NOT on every resolved change.
  useEffect(() => {
    if (activeUser) {
      if (!sessionRefreshed.current) {
        sessionRefreshed.current = true;
        void refreshSession();
      }
    }
  }, [activeUser]);

  // Non-destructive in-place recovery UI when storage stalls
  if (watchdogTripped && !activeUser) {
    return (
      <div
        data-testid="auth-watchdog-fallback"
        className="flex h-dvh max-h-dvh w-full max-w-full flex-col items-center justify-center bg-surface px-6 text-center select-none"
      >
        <div className="w-full max-w-sm rounded-3xl bg-surface-container p-6 shadow-sm flex flex-col items-center gap-4">
          <div className="h-12 w-12 rounded-full bg-brand-container/30 flex items-center justify-center text-brand">
            <svg
              className="h-6 w-6 animate-spin text-brand"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
          <div className="flex flex-col gap-1.5">
            <h2 className="text-base font-semibold text-on-surface">
              App storage is taking longer than usual. Tap to reload
            </h2>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Your session and data are safe. A quick reload will reconnect app storage.
            </p>
          </div>
          <div className="flex flex-col w-full gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.location.reload();
                }
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-brand text-on-brand font-medium text-xs shadow-xs hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
            >
              Tap to reload
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.location.reload();
                }
              }}
              className="w-full py-2 px-4 rounded-xl text-on-surface-variant hover:text-on-surface text-xs font-medium transition-colors cursor-pointer"
            >
              Reload App
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.location.replace("/login?force=true");
                } else {
                  router.replace("/login?force=true");
                }
              }}
              className="w-full py-1.5 text-xs text-on-surface-variant/70 hover:text-on-surface underline transition-colors cursor-pointer"
            >
              Continue to Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeUser) {
    const isDashboardPath = pathname === "/dashboard" || pathname === "/business" || pathname === "/work";
    return (
      <div className="app-shell flex h-[var(--app-visible-height,100dvh)] max-h-dvh w-full max-w-full flex-col overflow-hidden bg-surface select-none">
        <header
          className="sticky top-0 z-40 flex w-full flex-col bg-[var(--color-app-header)]"
          style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
          aria-hidden
        >
          <div className="mx-auto flex min-h-16 w-full max-w-[var(--shell-content-max)] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded-full" />
              <Skeleton className="h-5 w-28 rounded-md" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-7 w-7 rounded-full" />
              <Skeleton className="h-7 w-7 rounded-full" />
            </div>
          </div>
        </header>

        <main className="app-shell-main relative z-20 mx-auto flex min-h-0 min-w-0 w-full max-w-[var(--shell-content-max)] flex-1 flex-col overflow-hidden px-4 pt-2 pb-[calc(var(--shell-nav-bottom)+var(--shell-safe-bottom)+6rem)] sm:px-6 sm:pt-2.5">
          {isDashboardPath ? (
            <div data-dashboard-canvas="" className="financial-surfaces flex flex-col gap-3">
              <div data-dashboard-split="" className="dashboard-layout-grid">
                <div className="dashboard-main-pane flex flex-col gap-3">
                  <div className="rounded-3xl p-4 sm:p-5 flex flex-col justify-between h-36 sm:h-40 bg-dashboard-card shadow-elevation-1">
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-4 w-28 rounded" />
                      <Skeleton className="h-7 w-24 rounded-full" />
                    </div>
                    <Skeleton className="h-9 w-44 rounded-lg my-1" />
                    <Skeleton className="h-3.5 w-32 rounded" />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-28 sm:h-32 rounded-[var(--radius-card)] p-3 bg-dashboard-card shadow-elevation-1 flex flex-col justify-between">
                        <Skeleton className="h-3.5 w-16 rounded" />
                        <Skeleton className="h-6 w-24 rounded-md" />
                        <Skeleton className="h-3 w-14 rounded" />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="dashboard-side-pane flex flex-col gap-3">
                  <div className="grid grid-cols-4 xl:grid-cols-2 gap-1.5 rounded-[calc(var(--radius-action)+0.25rem)] bg-dashboard-card p-1.5">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-16 sm:h-18 rounded-[var(--radius-action)]" />
                    ))}
                  </div>
                  <Skeleton className="h-20 w-full rounded-2xl" />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-28 w-full rounded-3xl" />
              <div className="flex gap-2">
                <Skeleton className="h-9 w-24 rounded-full" />
                <Skeleton className="h-9 w-24 rounded-full" />
                <Skeleton className="h-9 w-24 rounded-full" />
              </div>
              <div className="rounded-3xl bg-surface-container/60 p-4 flex flex-col gap-3">
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
              </div>
            </div>
          )}
        </main>

        <nav
          data-bottom-nav
          className="app-nav fixed bottom-0 left-0 right-0 z-[var(--z-bottom-nav)] flex bg-surface-container"
          style={{ paddingBottom: "max(0.35rem, calc(env(safe-area-inset-bottom, 0px) + 0.15rem))" }}
          aria-hidden
        >
          <div className="app-nav-primary flex flex-1 items-stretch">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="app-nav-item flex min-h-[var(--touch-target-min)] flex-1 flex-col items-center justify-center gap-0.5 py-1">
                <Skeleton className="app-nav-pill h-7 w-12 sm:w-14 rounded-full" />
                <Skeleton className="app-nav-label h-2.5 w-8 rounded" />
              </div>
            ))}
          </div>
        </nav>
      </div>
    );
  }

  return (
    <CurrentUserContext.Provider value={activeUser}>
      <Fragment key={JSON.stringify([activeUser.id, activeUser.businessId])}>{children}</Fragment>
    </CurrentUserContext.Provider>
  );
}


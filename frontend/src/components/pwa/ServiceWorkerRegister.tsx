"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { CLIENT_COMPATIBILITY_VERSION } from "@stockpadi/contracts/config";
import { useSyncRuntimePhase } from "@/features/sync/sync-runtime-state";
import { PWA_DATA_REFRESH_EVENT, PWA_DATABASE_BLOCKED_EVENT, PWA_DATABASE_READY_EVENT, PWA_OPEN_UPDATE_EVENT, PWA_UPDATE_REQUIRED_EVENT } from "@/lib/pwa-update-events";
import { beginPwaCriticalActivity, hasPwaCriticalActivity } from "@/lib/pwa-update-activity";
import { OFFLINE_BOOT_ROUTES } from "@/lib/offline-routes";
import { RELOAD_DRAFTS_RESTORED_KEY } from "@/lib/pwa-reload-drafts-key";

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const UPDATE_REMINDER_INTERVAL_MS = 2 * 60 * 60 * 1000;
const UPDATE_REMINDER_KEY = "pwa-update-remind-at-v1";
const UPDATE_PENDING_KEY = "pwa-update-pending-v1";
const MAX_SAFE_WAIT_MS = 7_500;
const RELOAD_LOOP_KEY = "stockpadi-pwa-auto-reload-attempt-v1";

/** Tactile 3D clay-style parcel and refresh emblem for the update prompt. */
function UpdateClayArt({ updating }: { updating: boolean }) {
  const uid = useId().replace(/:/g, "");
  return (
    <div
      className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-brand-container/60 ${updating ? "motion-safe:animate-[clay-bob_2s_ease-in-out_infinite]" : ""}`}
      aria-hidden
    >
      <svg viewBox="0 0 64 64" className="h-12 w-12" fill="none">
        <defs>
          <linearGradient id={`${uid}-lid`} x1="12" y1="14" x2="52" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6ee7b7" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
          <linearGradient id={`${uid}-box`} x1="14" y1="24" x2="50" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="100%" stopColor="#e5d5b5" />
          </linearGradient>
          <linearGradient id={`${uid}-front`} x1="14" y1="28" x2="34" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0a6e4d" />
            <stop offset="100%" stopColor="#065f46" />
          </linearGradient>
        </defs>
        {/* Soft matte ground contact shadow */}
        <ellipse cx="32" cy="54" rx="18" ry="4" fill="var(--color-on-brand-container)" opacity="0.14" />
        {/* Warm clay parcel base */}
        <rect x="14" y="25" width="36" height="26" rx="7" fill={`url(#${uid}-box)`} />
        {/* Emerald clay ribbon/wrap band */}
        <rect x="27" y="25" width="10" height="26" rx="2" fill={`url(#${uid}-front)`} />
        {/* Popped clay parcel lid */}
        <rect x="11" y="19" width="42" height="10" rx="5" fill={`url(#${uid}-lid)`} />
        {/* Smooth glossy clay highlight pill on lid */}
        <rect x="17" y="21.5" width="16" height="2.6" rx="1.3" fill="#ffffff" opacity="0.45" />
        {/* Rising crisp refresh arrow bubble */}
        <circle cx="46" cy="15" r="9" fill="var(--color-brand-accent)" />
        <path
          d="M46 19V11.5M46 11.5L42.8 14.7M46 11.5L49.2 14.7"
          stroke="var(--color-brand-accent-contrast)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/** Registers the versioned worker, updates in the background, and preserves UI drafts across reloads. */
export function ServiceWorkerRegister() {

  const titleId = useId();
  const syncPhase = useSyncRuntimePhase();
  const [fallbackVisible, setFallbackVisible] = useState(false);
  const [updateMessage, setUpdateMessage] = useState("Tap Update now for the latest version. Your sales stay safe.");
  const [updateBusy, setUpdateBusy] = useState(false);
  const [databaseBlocked, setDatabaseBlocked] = useState(false);
  const databaseBlockedRef = useRef(false);
  const syncPhaseRef = useRef(syncPhase);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const registrationPromise = useRef<Promise<ServiceWorkerRegistration> | null>(null);
  const updateCheckPromise = useRef<Promise<void> | null>(null);
  const reloadRequested = useRef(false);
  const reloadTimer = useRef<number | null>(null);
  const reloadStartedAt = useRef(0);
  const activationRequested = useRef(false);
  const failureCount = useRef(0);
  const hadController = useRef(false);
  const disposed = useRef(false);
  const coreWarmTimer = useRef<number | null>(null);
  const coreWarmSent = useRef(false);
  const updateInProgressRef = useRef(false);
  const reminderTimer = useRef<number | null>(null);

  useEffect(() => {
    syncPhaseRef.current = syncPhase;
  }, [syncPhase]);

  const showFallback = useCallback((message?: string) => {
    if (updateInProgressRef.current) return;
    if (message) setUpdateMessage(message);
    let remindAt = 0;
    try { remindAt = Number(window.localStorage.getItem(UPDATE_REMINDER_KEY)) || 0; } catch { /* storage optional */ }
    if (remindAt > Date.now()) {
      if (reminderTimer.current !== null) window.clearTimeout(reminderTimer.current);
      reminderTimer.current = window.setTimeout(() => {
        reminderTimer.current = null;
        try { window.localStorage.removeItem(UPDATE_REMINDER_KEY); } catch { /* storage optional */ }
        setFallbackVisible(true);
      }, remindAt - Date.now());
      return;
    }
    setFallbackVisible(true);
  }, []);

  const postponeUpdate = useCallback(() => {
    setFallbackVisible(false);
    const remindAt = Date.now() + UPDATE_REMINDER_INTERVAL_MS;
    try {
      window.localStorage.setItem(UPDATE_REMINDER_KEY, String(remindAt));
      window.localStorage.setItem(UPDATE_PENDING_KEY, "1");
    } catch { /* storage optional */ }
    if (reminderTimer.current !== null) window.clearTimeout(reminderTimer.current);
    reminderTimer.current = window.setTimeout(() => {
      reminderTimer.current = null;
      setFallbackVisible(true);
    }, UPDATE_REMINDER_INTERVAL_MS);
  }, []);

  const persistDraftsAndReload = useCallback(() => {
    void import("@/lib/pwa-reload-drafts")
      .then(({ persistFormDraftsForReload }) => {
        persistFormDraftsForReload();
      })
      .catch(() => undefined)
      .finally(() => {
        window.location.reload();
      });
  }, []);

  const scheduleSafeReload = useCallback(() => {
    if (reloadTimer.current !== null) return;
    reloadRequested.current = true;
    reloadStartedAt.current = Date.now();
    const appBuild = process.env.NEXT_PUBLIC_BUILD_VERSION ?? "local";
    const reloadIdentity = `${appBuild}:${CLIENT_COMPATIBILITY_VERSION}`;
    try {
      if (window.sessionStorage.getItem(RELOAD_LOOP_KEY) === reloadIdentity) {
        reloadRequested.current = false;
        updateInProgressRef.current = false;
        setUpdateBusy(false);
        showFallback("The update did not finish. Tap Update now to try again.");
        return;
      }
    } catch {
      // Storage being unavailable must not block a worker update.
    }

    const checkSafeMoment = () => {
      reloadTimer.current = null;
      if (disposed.current || !reloadRequested.current) return;
      const waited = Date.now() - reloadStartedAt.current;
      const safe = syncPhaseRef.current === "idle" && !hasPwaCriticalActivity() && !databaseBlockedRef.current;
      if (!safe && waited < MAX_SAFE_WAIT_MS) {
        reloadTimer.current = window.setTimeout(checkSafeMoment, 200);
        return;
      }
      if (!safe) {
        reloadRequested.current = false;
        updateInProgressRef.current = false;
        setUpdateBusy(false);
        showFallback("Finish the current task, then try updating again.");
        return;
      }
      try { window.sessionStorage.setItem(RELOAD_LOOP_KEY, reloadIdentity); } catch { /* best effort loop guard */ }
      persistDraftsAndReload();
    };
    reloadTimer.current = window.setTimeout(checkSafeMoment, 0);
  }, [persistDraftsAndReload, showFallback]);

  const refreshCurrentData = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.onLine) {
      void import("@/features/sync/build-compatibility")
        .then(({ ensureBackendBuildCompatibility }) => ensureBackendBuildCompatibility())
        .catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    disposed.current = false;
    try {
      if (window.sessionStorage.getItem(RELOAD_DRAFTS_RESTORED_KEY)) {
        void import("@/lib/pwa-reload-drafts")
          .then(({ restoreFormDraftsAfterReload }) => restoreFormDraftsAfterReload())
          .catch(() => undefined);
      }
    } catch {
      // Storage unavailable; nothing to restore.
    }
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !(window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ) return;

    const reportUpdateFailure = (error?: unknown) => {
      failureCount.current += 1;
      if (failureCount.current >= 3) showFallback("Update paused. Saved on phone.");
      if (process.env.NODE_ENV !== "production" && error) console.debug("[PWA] Update check did not complete.", error);
    };
    const observeUpdateSuccess = () => { failureCount.current = 0; };
    const watchInstallingWorker = (worker: ServiceWorker) => {
      const onStateChange = () => {
        if (disposed.current || worker.state !== "installed" || !navigator.serviceWorker.controller) return;
        activationRequested.current = false;
        showFallback();
      };
      worker.addEventListener("statechange", onStateChange);
      onStateChange();
    };
    const onUpdateFound = () => {
      const installing = registrationRef.current?.installing;
      if (installing) watchInstallingWorker(installing);
    };
    const attachRegistration = (registration: ServiceWorkerRegistration) => {
      if (registrationRef.current === registration) return registration;
      registrationRef.current = registration;
      hadController.current = Boolean(navigator.serviceWorker.controller);
      registration.addEventListener("updatefound", onUpdateFound);
      if (registration.installing) watchInstallingWorker(registration.installing);
      if (registration.waiting && hadController.current) showFallback();
      const warmCoreWhenIdle = () => {
        coreWarmTimer.current = null;
        if (disposed.current || coreWarmSent.current) return;
        if (syncPhaseRef.current !== "idle") {
          coreWarmTimer.current = window.setTimeout(warmCoreWhenIdle, 1_000);
          return;
        }
        if (!registration.active) {
          // A first installation can resolve register() before the worker is
          // active. Keep the one-shot warm pending instead of silently losing
          // it and leaving the next offline launch without its selling shell.
          coreWarmTimer.current = window.setTimeout(warmCoreWhenIdle, 1_000);
          return;
        }
        registration.active.postMessage({ type: "CACHE_OFFLINE_ROUTES", routes: OFFLINE_BOOT_ROUTES });
        coreWarmSent.current = true;
      };
      if (!coreWarmSent.current && coreWarmTimer.current === null) {
        coreWarmTimer.current = window.setTimeout(warmCoreWhenIdle, 2_500);
      }
      return registration;
    };
    const ensureRegistration = (): Promise<ServiceWorkerRegistration> => {
      if (registrationRef.current) return Promise.resolve(registrationRef.current);
      if (registrationPromise.current) return registrationPromise.current;
      registrationPromise.current = navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(attachRegistration)
        .finally(() => { registrationPromise.current = null; });
      return registrationPromise.current;
    };
    let lastUpdateCheckAt = 0;
    const updateRegistration = (): Promise<void> => {
      const now = Date.now();
      if (now - lastUpdateCheckAt < 5 * 60_000) {
        return Promise.resolve();
      }
      lastUpdateCheckAt = now;
      if (updateCheckPromise.current) return updateCheckPromise.current;
      const check = (async () => {
        try {
          const registration = await ensureRegistration();
          await registration.update();
          observeUpdateSuccess();
          if (registration.waiting && hadController.current) showFallback();
        } catch (error) {
          reportUpdateFailure(error);
        }
      })();
      updateCheckPromise.current = check.finally(() => { updateCheckPromise.current = null; });
      return updateCheckPromise.current;
    };
    const scheduleIdleBackgroundCheck = () => {
      if (idleCheckTimer !== null || disposed.current) return;
      const run = () => {
        idleCheckTimer = null;
        if (disposed.current) return;
        refreshCurrentData();
        void updateRegistration();
      };
      if (typeof window.requestIdleCallback === "function") {
        idleCheckHandle = window.requestIdleCallback(() => {
          idleCheckHandle = null;
          run();
        }, { timeout: 1_200 });
      } else {
        idleCheckTimer = window.setTimeout(run, 300);
      }
    };
    let idleCheckTimer: number | null = null;
    let idleCheckHandle: number | null = null;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        scheduleIdleBackgroundCheck();
      }
    };
    const onFocus = () => scheduleIdleBackgroundCheck();
    const onPageShow = () => scheduleIdleBackgroundCheck();
    const onOnline = () => scheduleIdleBackgroundCheck();
    const onControllerChange = () => {
      if (!navigator.serviceWorker.controller) return;
      if (!hadController.current) {
        hadController.current = true;
        return;
      }
      if (activationRequested.current) scheduleSafeReload();
      else showFallback("An app update is ready. Update when you have finished your task.");
    };
    const onUpdateRequired = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: string }>).detail?.reason;
      setUpdateMessage(reason || "An app update is ready.");
      activationRequested.current = false;
      void updateRegistration();
      showFallback();
    };
    const onOpenUpdate = () => {
      try { window.localStorage.removeItem(UPDATE_REMINDER_KEY); } catch { /* storage optional */ }
      setUpdateMessage("An app update is ready.");
      setFallbackVisible(true);
    };
    const onDatabaseBlocked = () => {
      databaseBlockedRef.current = true;
      setDatabaseBlocked(true);
    };
    const onDatabaseReady = () => {
      const wasBlocked = databaseBlockedRef.current;
      databaseBlockedRef.current = false;
      setDatabaseBlocked(false);
      if (reloadRequested.current) {
        void updateRegistration();
        scheduleSafeReload();
      } else if (wasBlocked) {
        showFallback("An app update is ready.");
      }
    };
    const onDataRefresh = () => refreshCurrentData();
    const activeFormTimers = new Map<HTMLFormElement, { timer: number; finish: () => void }>();
    const onFormSubmit = (event: Event) => {
      const form = event.target instanceof HTMLFormElement ? event.target : null;
      if (!form) return;
      const prior = activeFormTimers.get(form);
      if (prior) {
        window.clearTimeout(prior.timer);
        prior.finish();
      }
      const finish = beginPwaCriticalActivity("form-submit");
      const timer = window.setTimeout(() => {
        finish();
        activeFormTimers.delete(form);
      }, MAX_SAFE_WAIT_MS);
      activeFormTimers.set(form, { timer, finish });
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    window.addEventListener(PWA_UPDATE_REQUIRED_EVENT, onUpdateRequired);
    window.addEventListener(PWA_OPEN_UPDATE_EVENT, onOpenUpdate);
    window.addEventListener(PWA_DATABASE_BLOCKED_EVENT, onDatabaseBlocked);
    window.addEventListener(PWA_DATABASE_READY_EVENT, onDatabaseReady);
    window.addEventListener(PWA_DATA_REFRESH_EVENT, onDataRefresh);
    document.addEventListener("submit", onFormSubmit);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    let startupRegisterTimer: number | null = null;
    let startupRegisterHandle: number | null = null;
    if (process.env.NODE_ENV === "test") {
      void updateRegistration();
    } else {
      // Defer SW registration/update slightly until first paint and route chunks settle
      // so cold installs never race critical initial JS/font downloads.
      const idleWindow = window as Window & {
        requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
        cancelIdleCallback?: (handle: number) => void;
      };
      if (typeof idleWindow.requestIdleCallback === "function") {
        startupRegisterHandle = idleWindow.requestIdleCallback(() => {
          startupRegisterHandle = null;
          if (!disposed.current) void updateRegistration();
        }, { timeout: 1_200 });
      } else {
        startupRegisterTimer = window.setTimeout(() => {
          startupRegisterTimer = null;
          if (!disposed.current) void updateRegistration();
        }, 400);
      }
    }
    const periodicUpdateCheck = window.setInterval(() => {
      if (document.visibilityState === "visible") void updateRegistration();
    }, UPDATE_CHECK_INTERVAL_MS);

    return () => {
      disposed.current = true;
      window.clearInterval(periodicUpdateCheck);
      if (startupRegisterTimer !== null) window.clearTimeout(startupRegisterTimer);
      if (startupRegisterHandle !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(startupRegisterHandle);
      }
      if (idleCheckTimer !== null) window.clearTimeout(idleCheckTimer);
      if (idleCheckHandle !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleCheckHandle);
      }
      if (reloadTimer.current !== null) window.clearTimeout(reloadTimer.current);
      if (coreWarmTimer.current !== null) window.clearTimeout(coreWarmTimer.current);
      if (reminderTimer.current !== null) window.clearTimeout(reminderTimer.current);
      for (const activity of activeFormTimers.values()) {
        window.clearTimeout(activity.timer);
        activity.finish();
      }
      activeFormTimers.clear();
      document.removeEventListener("submit", onFormSubmit);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      window.removeEventListener(PWA_UPDATE_REQUIRED_EVENT, onUpdateRequired);
      window.removeEventListener(PWA_OPEN_UPDATE_EVENT, onOpenUpdate);
      window.removeEventListener(PWA_DATABASE_BLOCKED_EVENT, onDatabaseBlocked);
      window.removeEventListener(PWA_DATABASE_READY_EVENT, onDatabaseReady);
      window.removeEventListener(PWA_DATA_REFRESH_EVENT, onDataRefresh);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      registrationRef.current?.removeEventListener("updatefound", onUpdateFound);
      registrationRef.current = null;
    };
  }, [refreshCurrentData, scheduleSafeReload, showFallback]);

  const updateNow = async () => {
    if (updateInProgressRef.current) return;
    updateInProgressRef.current = true;
    if (reminderTimer.current !== null) window.clearTimeout(reminderTimer.current);
    try { window.localStorage.removeItem(UPDATE_REMINDER_KEY); } catch { /* storage optional */ }
    try { window.localStorage.removeItem(UPDATE_PENDING_KEY); } catch { /* storage optional */ }
    setUpdateBusy(true);
    setUpdateMessage("Preparing the update…");
    setFallbackVisible(true);
    activationRequested.current = false;
    try {
      const registration = registrationRef.current ?? await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      registrationRef.current = registration;
      await registration.update();
      if (registration.waiting) {
        activationRequested.current = true;
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
        try { window.sessionStorage.setItem(RELOAD_LOOP_KEY, `manual:${Date.now()}`); } catch { /* best effort retry override */ }
        // controllerchange confirms activation; reloading here can reopen the old app.
        return;
      }
    } catch {
      // The full document request below is still a useful fallback if a worker check is unavailable.
    }
    try { window.sessionStorage.removeItem(RELOAD_LOOP_KEY); } catch { /* optional storage */ }
    scheduleSafeReload();
  };

  useEffect(() => {
    if (!fallbackVisible || updateBusy || databaseBlocked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        postponeUpdate();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [databaseBlocked, fallbackVisible, postponeUpdate, updateBusy]);

  if (!fallbackVisible && !databaseBlocked) return null;
  const canDismiss = fallbackVisible && !updateBusy && !databaseBlocked;
  const message = databaseBlocked
    ? "Close this app in other tabs or windows to finish updating safely."
    : updateMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (canDismiss && event.target === event.currentTarget) {
          postponeUpdate();
        }
      }}
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-scrim p-4 animate-modal-scrim-in"
    >
      <div className="relative w-full max-w-[21.5rem] overflow-hidden rounded-[calc(var(--radius-focus-block)+0.25rem)] bg-surface-container-high p-6 text-on-surface shadow-[var(--shadow-elevation-3)] ring-1 ring-outline-variant/25 animate-dialog-pop">
        {canDismiss && (
          <button
            type="button"
            onClick={postponeUpdate}
            aria-label="Close update prompt"
            className="group absolute top-1.5 right-1.5 flex size-touch-target items-center justify-center rounded-full bg-transparent text-on-surface-muted focus:outline-none"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container-highest transition-[background-color,color,transform] duration-[var(--motion-duration-micro)] ease-[var(--easing-spring-subtle)] group-hover:text-on-surface group-focus-visible:ring-2 group-focus-visible:ring-brand-accent group-active:scale-90">
              <X size={16} aria-hidden />
            </span>
          </button>
        )}
        <div className="flex flex-col items-center text-center">
          <UpdateClayArt updating={updateBusy} />
          <h2 id={titleId} className="mt-4 text-lg font-bold tracking-tight text-on-surface">
            {updateBusy ? "Updating your app" : databaseBlocked ? "Finish updating safely" : "App update ready"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-on-surface-muted">{message}</p>
        </div>
        {updateBusy && (
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-surface-container-highest" role="progressbar" aria-label="Updating app">
            <div className="h-full w-2/5 rounded-full bg-brand-accent motion-safe:animate-[update-progress_1.25s_ease-in-out_infinite]" />
          </div>
        )}
        {fallbackVisible && !databaseBlocked && (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => void updateNow()}
              disabled={updateBusy}
              className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-brand-accent px-4 py-2 text-sm font-semibold text-brand-accent-contrast transition-transform hover:brightness-105 active:scale-[0.98] disabled:cursor-wait disabled:opacity-80"
            >
              {updateBusy ? "Updating…" : "Update now"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

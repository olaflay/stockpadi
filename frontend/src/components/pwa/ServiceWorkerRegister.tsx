"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CLIENT_COMPATIBILITY_VERSION } from "@stockpadi/contracts/config";
import { useSyncRuntimePhase } from "@/features/sync/sync-runtime-state";
import { ensureBackendBuildCompatibility } from "@/features/sync/build-compatibility";
import { PWA_DATA_REFRESH_EVENT, PWA_DATABASE_BLOCKED_EVENT, PWA_DATABASE_READY_EVENT, PWA_OPEN_UPDATE_EVENT, PWA_UPDATE_REQUIRED_EVENT } from "@/lib/pwa-update-events";
import { beginPwaCriticalActivity, hasPwaCriticalActivity } from "@/lib/pwa-update-activity";
import { persistFormDraftsForReload, restoreFormDraftsAfterReload } from "@/lib/pwa-reload-drafts";
import { OFFLINE_BOOT_ROUTES } from "@/lib/offline-routes";

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const UPDATE_REMINDER_INTERVAL_MS = 2 * 60 * 60 * 1000;
const UPDATE_REMINDER_KEY = "pwa-update-remind-at-v1";
const UPDATE_PENDING_KEY = "pwa-update-pending-v1";
const MAX_SAFE_WAIT_MS = 7_500;
const RELOAD_LOOP_KEY = "stockpadi-pwa-auto-reload-attempt-v1";

/** Registers the versioned worker, updates in the background, and preserves UI drafts across reloads. */
export function ServiceWorkerRegister() {

  const syncPhase = useSyncRuntimePhase();
  const [fallbackVisible, setFallbackVisible] = useState(false);
  const [updateMessage, setUpdateMessage] = useState("An app update is ready.");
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
    persistFormDraftsForReload();
    window.location.reload();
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
      void ensureBackendBuildCompatibility();
    }
  }, []);

  useEffect(() => {
    disposed.current = false;
    restoreFormDraftsAfterReload();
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
        showFallback("An app update is ready.");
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
      if (registration.waiting && hadController.current) showFallback("An app update is ready.");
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
          if (registration.waiting && hadController.current) showFallback("An app update is ready.");
        } catch (error) {
          reportUpdateFailure(error);
        }
      })();
      updateCheckPromise.current = check.finally(() => { updateCheckPromise.current = null; });
      return updateCheckPromise.current;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshCurrentData();
        void updateRegistration();
      }
    };
    const onFocus = () => { refreshCurrentData(); void updateRegistration(); };
    const onPageShow = () => { refreshCurrentData(); void updateRegistration(); };
    const onOnline = () => { refreshCurrentData(); void updateRegistration(); };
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

    void updateRegistration();
    const periodicUpdateCheck = window.setInterval(() => {
      if (document.visibilityState === "visible") void updateRegistration();
    }, UPDATE_CHECK_INTERVAL_MS);

    return () => {
      disposed.current = true;
      window.clearInterval(periodicUpdateCheck);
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

  if (!fallbackVisible && !databaseBlocked) return null;
  const message = databaseBlocked
    ? "Close this app in other tabs or windows to finish updating safely."
    : updateMessage;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-on-surface/20 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-sm overflow-hidden rounded-[calc(var(--radius-focus-block)+0.25rem)] bg-surface-container-high p-5 text-on-surface shadow-[var(--shadow-elevation-3)] ring-1 ring-outline-variant/30 animate-step-in">
        <div className="mb-4 flex items-center gap-3">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[1.15rem] bg-brand-container text-on-brand-container shadow-elevation-1">
            <div className="h-6 w-7 rounded-[0.8rem] bg-brand-accent/80 shadow-[inset_0_-3px_0_rgba(0,0,0,0.12)] motion-safe:animate-pulse" aria-hidden />
            <span className="absolute -bottom-1 h-2 w-8 rounded-full bg-on-brand-container/15 blur-[2px]" aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="font-semibold">{updateBusy ? "Updating your app" : databaseBlocked ? "Finish updating safely" : "App update ready"}</p>
            <p className="mt-0.5 text-xs text-on-surface-muted">{message}</p>
          </div>
        </div>
        {updateBusy && <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-surface-container-highest" role="progressbar" aria-label="Updating app"><div className="h-full w-2/5 rounded-full bg-brand-accent motion-safe:animate-[update-progress_1.25s_ease-in-out_infinite]" /></div>}
        {fallbackVisible && !databaseBlocked && <div className="flex gap-2"><button type="button" onClick={() => void updateNow()} disabled={updateBusy} className="min-h-11 flex-1 rounded-[var(--radius-control)] bg-brand-accent px-4 py-2 text-sm font-semibold text-brand-accent-contrast transition-transform hover:brightness-105 active:scale-[0.98] disabled:cursor-wait disabled:opacity-80">{updateBusy ? "Updating…" : "Update now"}</button>{!updateBusy && <button type="button" onClick={postponeUpdate} className="min-h-11 rounded-[var(--radius-control)] bg-surface-container-highest px-4 py-2 text-sm font-semibold text-on-surface">Cancel</button>}</div>}
      </div>
    </div>
  );
}

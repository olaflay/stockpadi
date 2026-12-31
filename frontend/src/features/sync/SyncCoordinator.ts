import { drainOutbox, healStrandedStockCountSubmissions, recoverStaleSyncingItems, recoverStuckSyncingItems, refreshActiveAccountContext, resetRetryBackoff } from "@/features/sync/drain-outbox";
import { preloadSessionData, type SyncPullTrigger } from "@/features/sync/preload-session-data";
import { setSyncRuntimePhase } from "@/features/sync/sync-runtime-state";
import { withSyncLease } from "@/features/sync/sync-lease";
import {
  beginSyncSession,
  recordCoalescedTrigger,
  setCoordinatorPhase,
} from "@/features/sync/sync-observability";
import { startSyncRealtime } from "@/features/sync/sync-realtime";
import { db } from "@/lib/db";
import { getLocalBusinessId } from "@/lib/local-tenant";
import { ensureBackendBuildCompatibility, isSyncPausedForClientUpgrade } from "@/features/sync/build-compatibility";

// This is a missed-event safety net, not the synchronization transport. It is
// armed only while the app is visible and is cleared as soon as it is hidden.
// The cursor makes this a small request when nothing changed, while two
// minutes limits staleness when Realtime is unavailable on weak networks.
export const ACTIVE_RECONCILIATION_MS = 2 * 60 * 1000;

export interface SyncCycleResult {
  pushResult: Awaited<ReturnType<typeof drainOutbox>>;
  pullResult: Awaited<ReturnType<typeof preloadSessionData>>;
}

let activeCycle: Promise<SyncCycleResult | null> | null = null;
let activeTrigger: SyncPullTrigger | null = null;
let activeSaleCycle: Promise<SyncCycleResult | null> | null = null;
let queuedTrigger: SyncPullTrigger | null = null;
let activeCoordinatorStop: (() => void) | null = null;
let activeCoordinatorConsumers = 0;
const saleReconciliationCycles = new WeakSet<Promise<SyncCycleResult | null>>();

/** A sale push is intentionally fast-lane only, but its acknowledged stock
 * delta must be confirmed by an authoritative pull promptly. Attach that
 * follow-up at the canonical trigger boundary so local writes, lifecycle
 * requests, and future callers cannot accidentally bypass it. */
function withSaleReconciliation(cycle: Promise<SyncCycleResult | null>): Promise<SyncCycleResult | null> {
  if (saleReconciliationCycles.has(cycle)) return cycle;
  saleReconciliationCycles.add(cycle);
  void cycle.then(() => triggerSync("reconciliation"), () => undefined).catch(() => undefined);
  return cycle;
}

/** Canonical single-flight sync execution path. */
export function runSyncCycle(trigger: SyncPullTrigger = "startup"): Promise<SyncCycleResult | null> {
  if (activeCycle) {
    if (trigger === "sale" && activeTrigger !== "sale") return runUrgentSaleCycle(true);
    // Preserve the existing manual invocation contract: a manual request made
    // during a live cycle runs once after that cycle rather than racing it.
    if (trigger === "manual" && activeTrigger !== "manual") return activeCycle.then(() => runSyncCycle("manual"));
    return activeCycle;
  }

  const cycle = executeSyncCycle(trigger);
  const trackedCycle = cycle.finally(() => {
    if (activeCycle === trackedCycle) {
      activeCycle = null;
      activeTrigger = null;
    }
  });
  activeCycle = trackedCycle;
  activeTrigger = trigger;
  return trackedCycle;
}

function runUrgentSaleCycle(waitForLease: boolean): Promise<SyncCycleResult | null> {
  if (activeSaleCycle) return activeSaleCycle;
  const cycle = executeSyncCycle("sale", waitForLease);
  const trackedCycle = cycle.finally(() => {
    if (activeSaleCycle === trackedCycle) activeSaleCycle = null;
  });
  activeSaleCycle = trackedCycle;
  return trackedCycle;
}

function triggerPriority(trigger: SyncPullTrigger): number {
  if (trigger === "manual") return 5;
  if (trigger === "sale") return 5;
  if (["local-write", "realtime", "realtime-reconnect", "online", "resume", "focus", "service-worker", "retry"].includes(trigger)) return 4;
  if (trigger === "auth" || trigger === "startup" || trigger === "boot") return 3;
  return 1;
}

function coalesceTrigger(current: SyncPullTrigger | null, next: SyncPullTrigger): SyncPullTrigger {
  if (!current || triggerPriority(next) >= triggerPriority(current)) return next;
  return current;
}

let coordinatorDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingDebounceResolvers: Array<(res: SyncCycleResult | null) => void> = [];
let debouncedHighestTrigger: SyncPullTrigger | null = null;

/**
 * Schedules one canonical cycle. A trigger arriving during a cycle is kept as
 * one follow-up trigger; it never starts a second concurrent cursor or outbox
 * operation. An optional debounceMs allows rapid back-to-back writes to coalesce.
 */
export function triggerSync(trigger: SyncPullTrigger, debounceMs = 0): Promise<SyncCycleResult | null> {
  if (debounceMs > 0) {
    debouncedHighestTrigger = coalesceTrigger(debouncedHighestTrigger, trigger);
    return new Promise((resolve) => {
      pendingDebounceResolvers.push(resolve);
      if (coordinatorDebounceTimer) clearTimeout(coordinatorDebounceTimer);
      coordinatorDebounceTimer = setTimeout(() => {
        coordinatorDebounceTimer = null;
        const currentTrigger = debouncedHighestTrigger ?? trigger;
        debouncedHighestTrigger = null;
        const resolvers = pendingDebounceResolvers;
        pendingDebounceResolvers = [];
        void triggerSync(currentTrigger, 0).then((res) => {
          for (const r of resolvers) r(res);
        }).catch(() => {
          for (const r of resolvers) r(null);
        });
      }, debounceMs);
    });
  }

  if (activeCycle) {
    if (trigger === "sale" && activeTrigger !== "sale") {
      recordCoalescedTrigger();
      return withSaleReconciliation(runUrgentSaleCycle(true));
    }
    queuedTrigger = coalesceTrigger(queuedTrigger, trigger);
    recordCoalescedTrigger();
    return activeCycle;
  }

  const cycle = runSyncCycle(trigger);
  void cycle.then(() => undefined, () => undefined).finally(() => {
    const next = queuedTrigger;
    queuedTrigger = null;
    if (next) void triggerSync(next).catch(() => undefined);
  });
  return trigger === "sale" ? withSaleReconciliation(cycle) : cycle;
}

async function executeSyncCycle(trigger: SyncPullTrigger, waitForLease = false): Promise<SyncCycleResult | null> {
  beginSyncSession(trigger);
  setSyncRuntimePhase("syncing");
  setCoordinatorPhase("syncing");
  const watchdog = setTimeout(() => {
    setSyncRuntimePhase("idle");
    setCoordinatorPhase("idle");
  }, 12_000);
  try {
    const build = await ensureBackendBuildCompatibility();
    if (!build.compatible) return null;

    const saleFastLane = trigger === "sale";
    // Keep the lease around the recovery/account-refresh/upload critical
    // section only. A sale arriving while a routine cycle is downloading can
    // acquire the lease and upload immediately instead of waiting for the
    // unrelated pull to finish.
    const pushResult = await withSyncLease(async () => {
      if (!saleFastLane) {
        // Only old rows are recovered. A recent syncing row can belong to a
        // live request in another tab and must not be reset mid-flight.
        // The sync lease guarantees there is no active peer-tab upload in this
        // critical section. A previous page may have been auto-reloaded while
        // its request was in flight, so replay transient rows immediately;
        // server idempotency makes a lost response safe.
        await recoverStaleSyncingItems(0);
        await recoverStuckSyncingItems(0);
        await healStrandedStockCountSubmissions(0);
      }
      // Account context is lifecycle state, not a prerequisite for every
      // mutation. The authenticated sync endpoint still authorizes every
      // request server-side; this refresh only updates the local capability
      // and branch mirror when it can legitimately have changed.
      if (["startup", "boot", "auth", "online", "resume", "focus"].includes(trigger)) {
        await refreshActiveAccountContext();
        if (["online", "resume"].includes(trigger)) {
          await resetRetryBackoff();
        }
      }
      setSyncRuntimePhase("uploading");
      setCoordinatorPhase("uploading");
      return drainOutbox(saleFastLane ? { types: ["sale"], runMaintenance: false } : undefined);
    }, { waitForLease: saleFastLane && waitForLease });
    if (!pushResult) return null;
    if (isSyncPausedForClientUpgrade()) return null;
    if (saleFastLane) {
      // The sale fast lane is complete once the authoritative push has
      // returned. Reconciliation remains a follow-up, so it cannot delay
      // the cashier's next sale or make a routine pull part of the sale's
      // critical path.
      const now = new Date().toISOString();
      return {
        pushResult,
        pullResult: { startedAt: now, completedAt: now, fullySynced: false, pulls: [] },
      };
    }
    setSyncRuntimePhase("downloading");
    setCoordinatorPhase("downloading");
    const pullResult = await preloadSessionData(
      pushResult.drained > 0 || trigger !== "poll",
      pushResult.drained > 0 ? "push-success" : trigger,
    );
    return { pushResult, pullResult };
  } finally {
    clearTimeout(watchdog);
    setSyncRuntimePhase("idle");
    setCoordinatorPhase("idle");
  }
}

function clearTimer(timer: number | null): void {
  if (timer !== null) window.clearTimeout(timer);
}

async function nextWakeAt(): Promise<number | null> {
  const businessId = await getLocalBusinessId();
  if (!businessId) return null;
  const outbox = await db.outbox.where("status").anyOf("pending", "blocked").filter((item) => item.businessId === businessId).toArray();
  const state = await db.syncPullState.get(`${businessId}:session`);
  const dates = [
    ...outbox.map((item) => item.nextAttemptAt ? Date.parse(item.nextAttemptAt) : Number.POSITIVE_INFINITY),
    state?.nextPullAttemptAt ? Date.parse(state.nextPullAttemptAt) : Number.POSITIVE_INFINITY,
  ].filter(Number.isFinite);
  return dates.length ? Math.min(...dates) : null;
}

export async function probeL4Connectivity(timeoutMs = 2500): Promise<boolean> {
  if (typeof window === "undefined") return true;
  if (typeof navigator !== "undefined" && !navigator.onLine) return false;
  if (process.env.NODE_ENV === "test" && typeof globalThis.fetch !== "function") return true;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch("/api/sync/health", {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return response.status > 0;
  } catch {
    if (process.env.NODE_ENV === "test") {
      return typeof navigator === "undefined" || navigator.onLine;
    }
    return false;
  }
}

export function startSyncCoordinator(): () => void {
  if (typeof window === "undefined") return () => undefined;
  if (activeCoordinatorStop) {
    const existingStop = activeCoordinatorStop;
    activeCoordinatorConsumers += 1;
    return () => {
      if (activeCoordinatorStop !== existingStop) return;
      activeCoordinatorConsumers -= 1;
      if (activeCoordinatorConsumers <= 0) {
        activeCoordinatorStop = null;
        existingStop();
      }
    };
  }

  let stopped = false;
  let wakeTimer: number | null = null;
  let startupTimer: number | null = null;
  let failedBackgroundCycles = 0;
  let nextBackgroundAttemptAt = 0;
  let realtimeController: ReturnType<typeof startSyncRealtime> | null = null;

  const scheduleWake = async (): Promise<void> => {
    clearTimer(wakeTimer);
    wakeTimer = null;
    if (stopped || document.visibilityState === "hidden") return;
    const dueAt = await nextWakeAt();
    if (stopped || document.visibilityState !== "visible") return;
    const delay = dueAt === null
      ? ACTIVE_RECONCILIATION_MS
      : Math.max(15_000, nextBackgroundAttemptAt - Date.now(), dueAt - Date.now());
    wakeTimer = window.setTimeout(() => {
      const nextTrigger: SyncPullTrigger = dueAt !== null && dueAt <= Date.now() ? "retry" : "reconciliation";
      requestSync(nextTrigger);
    }, delay);
  };

  const requestSync = (trigger: SyncPullTrigger): void => {
    if (stopped) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) { void scheduleWake(); return; }
    if (!["manual", "sale", "online"].includes(trigger) && Date.now() < nextBackgroundAttemptAt) { void scheduleWake(); return; }
    // A suspended Realtime connection is re-enabled only by a lifecycle
    // recovery signal, never by every routine reconciliation cycle.
    if (["online", "resume", "focus"].includes(trigger)) realtimeController?.refresh(true);
    const cycle = triggerSync(trigger);
    void cycle.then((result) => {
      if (result?.pullResult.fullySynced) { failedBackgroundCycles = 0; nextBackgroundAttemptAt = 0; }
      else { failedBackgroundCycles = Math.min(failedBackgroundCycles + 1, 4); nextBackgroundAttemptAt = Date.now() + Math.min(120_000, 15_000 * 2 ** (failedBackgroundCycles - 1)); }
    }, () => {
      failedBackgroundCycles = Math.min(failedBackgroundCycles + 1, 4);
      nextBackgroundAttemptAt = Date.now() + Math.min(120_000, 15_000 * 2 ** (failedBackgroundCycles - 1));
    }).finally(() => {
      realtimeController?.refresh();
      void scheduleWake();
    });
  };

  const onOnline = () => {
    void probeL4Connectivity().then((isLive) => {
      if (isLive) {
        requestSync("online");
      } else {
        void scheduleWake();
      }
    });
  };
  const onFocus = () => requestSync("focus");
  const onPageShow = () => requestSync("resume");
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") requestSync("resume");
    else clearTimer(wakeTimer);
  };
  const onServiceWorkerMessage = (event: MessageEvent) => {
    if (event.data?.type === "stockpadi-sync-request") requestSync("service-worker");
  };

  let startupIdleHandle: number | null = null;
  const bootSyncDelayMs = process.env.NODE_ENV === "test" ? 250 : 600;
  const bootIdleStart = () => {
    if (stopped) return;
    realtimeController = startSyncRealtime(requestSync);
    requestSync("startup");
  };
  if (process.env.NODE_ENV === "test") {
    realtimeController = startSyncRealtime(requestSync);
    startupTimer = window.setTimeout(() => requestSync("startup"), bootSyncDelayMs);
  } else {
    // Let first screen paint and local IndexedDB queries finish uncontested
    // before opening Supabase Realtime WebSocket and initial sync pulls.
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      startupIdleHandle = idleWindow.requestIdleCallback(bootIdleStart, { timeout: 1_000 });
    } else {
      startupTimer = window.setTimeout(bootIdleStart, bootSyncDelayMs);
    }
  }
  window.addEventListener("online", onOnline);
  window.addEventListener("focus", onFocus);
  window.addEventListener("pageshow", onPageShow);
  document.addEventListener("visibilitychange", onVisibilityChange);
  navigator.serviceWorker?.addEventListener("message", onServiceWorkerMessage);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.removeEventListener("online", onOnline);
    window.removeEventListener("focus", onFocus);
    window.removeEventListener("pageshow", onPageShow);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    navigator.serviceWorker?.removeEventListener("message", onServiceWorkerMessage);
    clearTimer(wakeTimer);
    wakeTimer = null;
    clearTimer(startupTimer);
    startupTimer = null;
    if (startupIdleHandle !== null) {
      (window as Window & { cancelIdleCallback?: (handle: number) => void }).cancelIdleCallback?.(startupIdleHandle);
      startupIdleHandle = null;
    }
    realtimeController?.();
  };
  activeCoordinatorStop = stop;
  activeCoordinatorConsumers = 1;
  return () => {
    if (activeCoordinatorStop !== stop) return;
    activeCoordinatorConsumers -= 1;
    if (activeCoordinatorConsumers <= 0) {
      activeCoordinatorStop = null;
      stop();
    }
  };
}

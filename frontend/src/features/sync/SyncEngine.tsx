"use client";

import { useEffect } from "react";
import type { SyncCycleResult } from "@/features/sync/SyncCoordinator";
import type { SyncPullTrigger } from "@/features/sync/preload-session-data";

export type { SyncCycleResult };

export async function runSyncCycle(trigger: SyncPullTrigger = "startup"): Promise<SyncCycleResult | null> {
  const { runSyncCycle: run } = await import("@/features/sync/SyncCoordinator");
  return run(trigger);
}

/** Compatibility component retained for existing app composition; loads sync coordinator after paint. */
export function SyncEngine() {
  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;

    void import("@/features/sync/SyncCoordinator").then(({ startSyncCoordinator }) => {
      if (!cancelled) stop = startSyncCoordinator();
    });

    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return null;
}

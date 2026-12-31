"use client";

import { useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getViewSnapshot, setViewSnapshot } from "@/lib/view-snapshot-cache";
import { getCachedLocalBusinessId } from "@/lib/local-tenant";

/**
 * Wraps Dexie's `useLiveQuery` with a tenant-scoped in-memory snapshot cache
 * so revisiting Home, Products, Sell, Sales, or Reports paints immediately on
 * frame 0 with zero skeleton flash while IndexedDB refreshes silently.
 */
export function useCachedLiveQuery<T>(
  scope: string,
  subKey: string,
  querier: () => Promise<T> | T,
  deps: unknown[],
  businessId?: string,
  defaultValue?: T,
): T | undefined {
  const effectiveBusinessId = businessId ?? getCachedLocalBusinessId();
  const cached = getViewSnapshot<T>(scope, effectiveBusinessId, subKey);
  const initial = cached !== undefined ? cached : defaultValue;
  const live = useLiveQuery(querier, deps, initial);

  useEffect(() => {
    if (live !== undefined && live !== defaultValue && effectiveBusinessId) {
      setViewSnapshot(scope, effectiveBusinessId, subKey, live);
    }
  }, [defaultValue, effectiveBusinessId, live, scope, subKey]);

  return live;
}

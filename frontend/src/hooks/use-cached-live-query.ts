"use client";

import { useEffect, useRef } from "react";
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
  const settledRef = useRef<{ key: string; value: T } | null>(null);

  const live = useLiveQuery(
    async () => {
      const value = await querier();
      settledRef.current = { key: subKey, value };
      return value;
    },
    [subKey, ...deps],
    initial,
  );

  useEffect(() => {
    const settled = settledRef.current;
    const isVerifiedForKey =
      settled === null || (settled.key === subKey && Object.is(settled.value, live));
    if (isVerifiedForKey && live !== undefined && live !== defaultValue && effectiveBusinessId) {
      setViewSnapshot(scope, effectiveBusinessId, subKey, live);
    }
  }, [defaultValue, effectiveBusinessId, live, scope, subKey]);

  return live;
}

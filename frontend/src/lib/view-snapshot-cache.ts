const MAX_SNAPSHOT_ENTRIES = 24;

interface SnapshotEntry {
  businessId: string;
  value: unknown;
}

const snapshots = new Map<string, SnapshotEntry>();
let activeGeneration = 0;
let activeBusinessKey: string | undefined;
let testOverrideEnabled: boolean | null = null;

function isEnabled(): boolean {
  if (typeof window === "undefined") return false;
  if (testOverrideEnabled !== null) return testOverrideEnabled;
  return typeof process === "undefined" || process.env.NODE_ENV !== "test";
}

/** Enable or disable the snapshot cache explicitly inside unit tests. */
export function setViewSnapshotCacheEnabledForTest(enabled: boolean | null): void {
  testOverrideEnabled = enabled;
}

/** Clear all cached view snapshots and advance the generation (called on logout or tenant switch). */
export function clearViewSnapshots(): void {
  snapshots.clear();
  activeGeneration += 1;
}

/** Sync tenant identity and invalidate stale entries whenever the active business changes. */
export function syncViewSnapshotTenant(businessId: string | undefined): void {
  if (activeBusinessKey && activeBusinessKey !== businessId) {
    snapshots.clear();
    activeGeneration += 1;
  }
  activeBusinessKey = businessId;
}

function buildKey(scope: string, businessId: string, subKey: string): string {
  return `${activeGeneration}::${businessId}::${scope}::${subKey}`;
}

/** Read a tenant-scoped in-memory snapshot synchronously to avoid skeleton flashes on route revisits. */
export function getViewSnapshot<T>(scope: string, businessId: string | undefined, subKey: string): T | undefined {
  if (!isEnabled() || !businessId) return undefined;
  syncViewSnapshotTenant(businessId);
  const fullKey = buildKey(scope, businessId, subKey);
  const entry = snapshots.get(fullKey);
  if (!entry || entry.businessId !== businessId) return undefined;
  // Refresh LRU order.
  snapshots.delete(fullKey);
  snapshots.set(fullKey, entry);
  return entry.value as T;
}

/** Store a tenant-scoped view snapshot bounded by MAX_SNAPSHOT_ENTRIES. */
export function setViewSnapshot<T>(scope: string, businessId: string | undefined, subKey: string, value: T): void {
  if (!isEnabled() || !businessId) return;
  syncViewSnapshotTenant(businessId);
  const fullKey = buildKey(scope, businessId, subKey);
  if (snapshots.has(fullKey)) {
    snapshots.delete(fullKey);
  } else if (snapshots.size >= MAX_SNAPSHOT_ENTRIES) {
    const oldest = snapshots.keys().next().value;
    if (oldest !== undefined) snapshots.delete(oldest);
  }
  snapshots.set(fullKey, { businessId, value });
}

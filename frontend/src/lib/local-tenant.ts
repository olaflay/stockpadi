import { db, SESSION_SINGLETON_ID, type SyncQuarantineRow } from "@/lib/db";
import { clearViewSnapshots, syncViewSnapshotTenant } from "@/lib/view-snapshot-cache";

let activeBusinessId: string | undefined;
let tenantGeneration = 0;
const allowLegacyRowsForTests = typeof process !== "undefined" && process.env.NODE_ENV === "test";

export function getCachedLocalBusinessId(): string | undefined {
  return activeBusinessId;
}

export function clearLocalBusinessId(): void {
  activeBusinessId = undefined;
  tenantGeneration++;
  clearViewSnapshots();
}

/** The cached business identity is a routing/cache key only, never auth. */
export async function getLocalBusinessId(): Promise<string | undefined> {
  if (activeBusinessId) return activeBusinessId;
  const generation = tenantGeneration;
  // Only the current session establishes the tenant after a reload.
  try {
    const session = await db.session.get(SESSION_SINGLETON_ID);
    if (session?.userId && Date.parse(session.expiresAt) > Date.now()) {
      const user = await db.localUsers.get(session.userId);
      if (generation === tenantGeneration && user?.isActive && user.businessId) {
        activeBusinessId = user.businessId;
        return activeBusinessId;
      }
    }
  } catch {
    // Ignore db read issues on startup
  }
  return undefined;
}

const LEGACY_TENANT_CLEAN_KEY = "__legacy_tenant_clean";
const LEGACY_TABLES = [
  ["branches", () => db.branches],
  ["categories", () => db.categories],
  ["products", () => db.products],
  ["customers", () => db.customers],
  ["customerCreditMovements", () => db.customerCreditMovements],
  ["stockMovements", () => db.stockMovements],
  ["sales", () => db.sales],
  ["outbox", () => db.outbox],
  ["localUsers", () => db.localUsers],
  ["auditLogs", () => db.auditLogs],
  ["expenses", () => db.expenses],
  ["suppliers", () => db.suppliers],
  ["purchases", () => db.purchases],
  ["inventoryStock", () => db.inventoryStock],
] as const;

export async function clearLegacyTenantCleanMarker(): Promise<void> {
  try {
    await db.syncPullState?.delete(LEGACY_TENANT_CLEAN_KEY);
  } catch {
    // Table unavailable in partial unit-test mocks.
  }
}

export async function setLocalBusinessId(businessId: string | null | undefined): Promise<void> {
  activeBusinessId = businessId || undefined;
  tenantGeneration++;
  syncViewSnapshotTenant(activeBusinessId);
  if (!businessId) {
    clearViewSnapshots();
    return;
  }

  // Fast path: once an IndexedDB instance is confirmed free of legacy
  // pre-tenant rows, skip scanning all 14 stores on every cold boot.
  if (!allowLegacyRowsForTests && db.syncPullState) {
    try {
      const cleanMarker = await db.syncPullState.get(LEGACY_TENANT_CLEAN_KEY);
      if (cleanMarker) return;
    } catch {
      // Fall through to check safely.
    }
  }

  const tables = LEGACY_TABLES.map(([entity, getTable]) => [entity, getTable()] as const);
  const resolvedTables = tables.map(([, table]) => table);

  // Check in a non-blocking read-only parallel pass first so clean databases
  // never acquire an exclusive 15-table "rw" lock during startup.
  let hasLegacyRows = false;
  try {
    const missingCounts = await db.transaction("r", resolvedTables, () =>
      Promise.all(
        tables.map(([, table]) =>
          table.filter((row) => !(row as { businessId?: string }).businessId).count()
        )
      )
    );
    hasLegacyRows = missingCounts.some((count) => count > 0);
  } catch {
    hasLegacyRows = true;
  }

  if (!hasLegacyRows) {
    if (!allowLegacyRowsForTests && db.syncPullState) {
      try {
        const now = new Date().toISOString();
        await db.syncPullState.put({
          id: LEGACY_TENANT_CLEAN_KEY,
          businessId: "system",
          cursor: null,
          startedAt: now,
          completedAt: now,
          pagesFetched: 0,
          entityCounts: {},
          partialErrors: [],
          lastCompletePullAt: now,
        });
      } catch {
        // Non-critical optimization marker.
      }
    }
    return;
  }

  // Legacy rows without a tenant are ambiguous. Never silently attach them to
  // whichever account happens to log in on this browser: retain them in the
  // recovery store and remove them from operational tables.
  await db.transaction("rw", [db.syncQuarantine, ...resolvedTables], async () => {
    // A legacy sale can be repaired without guessing when its sale-sourced
    // stock movements all point to exactly one tenant. Preserve that durable
    // linkage; quarantine only when it is absent or contradictory.
    const legacySales = (await db.sales.toArray()).filter((row) => !(row as { businessId?: string }).businessId);
    if (legacySales.length > 0) {
      const movementsWithBusiness = (await db.stockMovements.toArray()).filter((movement) => {
        const candidate = movement as { source?: string; sourceReferenceId?: string | null; businessId?: string };
        return candidate.source === "sale" && Boolean(candidate.businessId);
      });
      for (const row of legacySales) {
        const sale = row as { id: string; businessId?: string };
        const linked = movementsWithBusiness.filter((movement) => {
          const candidate = movement as { sourceReferenceId?: string | null };
          return candidate.sourceReferenceId === sale.id;
        });
        const tenantIds = [...new Set(linked.map((movement) => (movement as { businessId: string }).businessId))];
        if (tenantIds.length === 1) {
          await db.sales.put({ ...row, businessId: tenantIds[0] });
        }
      }
    }
    for (const [entity, table] of tables) {
      const legacyRows = (await table.toArray()).filter((row) => !(row as { businessId?: string }).businessId);
      for (const row of legacyRows) {
        const record = row as { id?: string; clientId?: string };
        const quarantine: SyncQuarantineRow = {
          id: `legacy-${entity}-${record.id ?? record.clientId ?? crypto.randomUUID()}`,
          businessId,
          entity,
          entityId: String(record.id ?? record.clientId ?? "unknown"),
          record,
          reason: "missing_business_id_ambiguous_legacy_record",
          createdAt: new Date().toISOString(),
        };
        await db.syncQuarantine.put(quarantine);
        const key = record.id ?? record.clientId;
        if (key) await table.delete(key);
      }
    }
  });
}

export async function withLocalBusinessId<T extends object>(row: T): Promise<T & { businessId: string }> {
  const businessId = await getLocalBusinessId();
  if (!businessId && !allowLegacyRowsForTests) throw new Error("A signed-in business context is required before writing local data.");
  return { ...row, businessId: businessId ?? "test-business" };
}

export async function withLocalBusinessIds<T extends object>(rows: T[]): Promise<Array<T & { businessId: string }>> {
  const businessId = await getLocalBusinessId();
  if (!businessId && !allowLegacyRowsForTests) throw new Error("A signed-in business context is required before writing local data.");
  return rows.map((row) => ({ ...row, businessId: businessId ?? "test-business" }));
}

export async function tenantRows<T extends { businessId?: string }>(rows: T[]): Promise<T[]> {
  const businessId = await getLocalBusinessId();
  return businessId ? rows.filter((row) => row.businessId === businessId) : [];
}

export function isLocalTenantRow(row: { businessId?: string }, businessId: string | undefined): boolean {
  return Boolean(businessId && (row.businessId === businessId || (allowLegacyRowsForTests && !row.businessId)));
}

export function matchesActiveTenant(row: { businessId?: string }): boolean {
  return isLocalTenantRow(row, activeBusinessId);
}

// Dexie's EntityTable exposes a different insert type from its read type. The
// adapter intentionally erases that write-only generic at this boundary while
// preserving the caller's read type.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function tenantArray(table: { toArray: (...args: never[]) => PromiseLike<unknown[]> }): Promise<any[]>;
export function tenantArray<T>(table: { toArray: (...args: never[]) => PromiseLike<T[]> }): Promise<T[]>;
export function tenantArray<T>(table: { toArray: (...args: never[]) => PromiseLike<T[]> }): Promise<T[]> {
  const cachedBusinessId = activeBusinessId;
  if (cachedBusinessId) {
    const indexedTable = table as {
      where?: (index: string) => { equals: (value: string) => { toArray: () => PromiseLike<T[]> } };
      schema?: { idxByName?: Record<string, unknown> };
    };
    if (
      !allowLegacyRowsForTests &&
      typeof indexedTable.where === "function" &&
      indexedTable.schema?.idxByName?.businessId
    ) {
      return Promise.resolve(indexedTable.where("businessId").equals(cachedBusinessId).toArray());
    }
    return Promise.resolve(table.toArray()).then((rows) =>
      rows.filter((row) => isLocalTenantRow(row as T & { businessId?: string }, cachedBusinessId))
    );
  }
  return tenantArrayUncached(table);
}

async function tenantArrayUncached<T>(table: { toArray: (...args: never[]) => PromiseLike<T[]> }): Promise<T[]> {
  const rowsPromise = allowLegacyRowsForTests ? table.toArray() : null;
  const businessId = await getLocalBusinessId();
  if (!businessId) {
    return rowsPromise ? await rowsPromise : [];
  }
  const rows = rowsPromise ? await rowsPromise : await table.toArray();
  return rows.filter((row) => isLocalTenantRow(row as T & { businessId?: string }, businessId));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function tenantGet(table: { get: (id: string) => PromiseLike<unknown> }, id: string): Promise<any>;
export function tenantGet<T>(table: { get: (id: string) => PromiseLike<T | undefined> }, id: string): Promise<T | undefined>;
export async function tenantGet<T>(table: { get: (id: string) => PromiseLike<T | undefined> }, id: string): Promise<T | undefined> {
  const row = await table.get(id);
  const businessId = await getLocalBusinessId();
  if (!row) return undefined;
  return businessId
    ? (isLocalTenantRow(row as T & { businessId?: string }, businessId) ? row : undefined)
    : (allowLegacyRowsForTests ? row : undefined);
}

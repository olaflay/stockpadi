import { SYNC_ROUTES } from "@stockpadi/contracts";
import { db, withDatabaseClosedRecovery } from "@/lib/db";
import { ensureBackendBuildCompatibility, isSyncPausedForClientUpgrade } from "@/features/sync/build-compatibility";
import { getSupabase } from "@/lib/supabase";
import { BackendRequestError, NetworkUnavailableError, serverPost } from "@/platform/api/backend-client";
import type { SyncEntityType, SyncQueueItem } from "@/types/sync";
import { matchesActiveTenant, getLocalBusinessId, setLocalBusinessId } from "@/lib/local-tenant";
import { enqueueOutboxWrite } from "@/features/sync/enqueue-outbox-write";
import { withSyncLease } from "@/features/sync/sync-lease";
import { beginSyncBatch, getSyncObservability } from "@/features/sync/sync-observability";

/**
 * Pushes every pending outbox item to the Node sync API in deterministic
 * dependency/sequence order, in batches of at most DRAIN_BATCH_SIZE, and
 * reconciles each batch's result back into IndexedDB. See PRD 10.1.
 *
 * No-ops if there is no signed-in Supabase session: auth screens haven't
 * landed yet (see src/features/auth/use-current-user.ts), so there is no
 * token to authenticate a push with. Items stay queued in the outbox
 * exactly as they do today; nothing is lost, this function simply has
 * nothing it can safely do until a real session exists. Swapping this to
 * fire for real is then a call-site-free change, drainOutbox() itself
 * already does the right thing the moment supabase.auth has a session.
 */

interface SyncPushItemResult {
  clientId: string;
  mutationId?: string;
  entityId?: string;
  submittedEntityId?: string;
  authoritativeEntityId?: string;
  canonicalized?: boolean;
  status: "applied" | "skipped" | "conflict" | "error" | "retryable_error" | "permanent_failure";
  version?: number;
  conflict?: boolean;
  error?: { code: string; message: string };
}

// Keep each sync-push call small enough for slow 3G/low-memory Android. The
// backend accepts up to 100, but the client deliberately sends 25 so one slow
// or failed group does not hold the rest of the queue hostage.
const DRAIN_BATCH_SIZE = 25;
export const DEFAULT_PUSH_TIMEOUT_MS = 8_000;
export const SALE_FAST_LANE_TIMEOUT_MS = 6_000;
const AUTH_SESSION_TIMEOUT_MS = 3_000;
const MAX_AUTOMATIC_RETRIES = 8;

// Types whose acknowledgement is NOT sufficient to retire the row, because the
// server mutates a stock projection this device must still download before its
// local copy of that projection is authoritative.
//
// stock_count_submission is deliberately absent. sync_apply_stock_count is a
// review workflow: it records counted-vs-expected with review='pending' and
// writes no stock_movements, so it cannot move inventory_stock_rollup (whose
// only writer is the stock_movements_bump_rollup trigger). A stock count also
// writes no local ledger row and returns quantityDelta 0, so there is no local
// delta to protect. Parking it here made the row wait on an inventory pull that
// would never return the key; both crash sweepers skip awaitingConfirmation
// rows, so every count leaked permanently and 100 leaks bricked all high-risk
// writes. A push ack is therefore terminal for it, exactly like expense and
// credit_payment. It stays in HIGH_RISK_SYNC_ENTITY_TYPES, which is backpressure
// on queue depth - a separate concern from projection confirmation.
const STOCK_AFFECTING_TYPES = new Set(["sale", "stock_adjustment", "purchase_receipt"]);

interface DrainOptions {
  /** Restrict a fast lane to one mutation class without touching other work. */
  types?: SyncEntityType[];
  /** Skip non-essential local recovery when an urgent mutation is being sent. */
  runMaintenance?: boolean;
}

export async function resetRetryBackoff(): Promise<void> {
  const pending = (await db.outbox.where("status").equals("pending").toArray()).filter(matchesActiveTenant);
  const withDelay = pending.filter((item) => item.nextAttemptAt !== null);
  if (withDelay.length > 0) {
    await db.outbox.bulkUpdate(withDelay.map((item) => ({ key: item.clientId, changes: { nextAttemptAt: null } })));
  }
}

function includesDrainType(item: SyncQueueItem, types: Set<SyncEntityType> | null): boolean {
  return types === null || types.has(item.type);
}

let activeDrainPromise: Promise<{ drained: number; pendingRemaining: number }> | null = null;
let activeDrainBusinessId: string | undefined;

export async function drainOutbox(options: DrainOptions = {}): Promise<{ drained: number; pendingRemaining: number }> {
  const requestedBusinessId = await getLocalBusinessId();
  if (activeDrainPromise && activeDrainBusinessId === requestedBusinessId) {
    const prior = await activeDrainPromise;
    const types = options.types ? new Set(options.types) : null;
    const remaining = (await db.outbox.where("status").anyOf("pending", "blocked").toArray())
      .filter((item) => matchesActiveTenant(item) && includesDrainType(item, types)).length;
    if (remaining > 0 && !activeDrainPromise) {
      return drainOutbox(options);
    }
    return prior;
  }

  const promise = (async () => {
    await getLocalBusinessId();
    const types = options.types ? new Set(options.types) : null;

    const getPendingCount = async () =>
      (await db.outbox.where("status").anyOf("pending", "blocked").toArray())
        .filter((item) => matchesActiveTenant(item) && includesDrainType(item, types)).length;

    const initialCount = await getPendingCount();
    if (initialCount === 0) return { drained: 0, pendingRemaining: 0 };
    const compatibility = await ensureBackendBuildCompatibility();
    if (!compatibility.compatible || isSyncPausedForClientUpgrade()) {
      return { drained: 0, pendingRemaining: initialCount };
    }

    try {
      await withSyncLease(() => withDatabaseClosedRecovery(() => drainOnce(options)), { waitForLease: true });
    } finally {
      // In-flight execution completed
    }

    const finalCount = await getPendingCount();
    return { drained: Math.max(0, initialCount - finalCount), pendingRemaining: finalCount };
  })();

  activeDrainPromise = promise;
  activeDrainBusinessId = requestedBusinessId;
  promise.finally(() => {
    if (activeDrainPromise === promise) {
      activeDrainPromise = null;
      activeDrainBusinessId = undefined;
    }
  });
  return promise;
}

async function drainOnce(options: DrainOptions = {}): Promise<void> {
  await getLocalBusinessId();
  if (options.runMaintenance !== false) await resumeAccountBlockedWrites();
  const types = options.types ? new Set(options.types) : null;
  const isSaleFastLane = Boolean(options.types && options.types.length === 1 && options.types[0] === "sale");
  const pushTimeoutMs = isSaleFastLane ? SALE_FAST_LANE_TIMEOUT_MS : DEFAULT_PUSH_TIMEOUT_MS;
  const restoredCategoryIds = new Set<string>();

  for (;;) {
    let queued = (await db.outbox.where("status").anyOf("pending", "blocked").toArray())
      .filter((item) => matchesActiveTenant(item) && includesDrainType(item, types));
    if (queued.length === 0) return;

    // Older product mutations can outlive their category mutation (for
    // example after a crash, an interrupted import, or local outbox repair).
    // The server must reject a product that references a category it has not
    // received yet, but the client can safely restore that dependency from
    // the same tenant's local category row. Never invent a category or use a
    // row from another business.
    // In sale fast lanes or batches without products, bypass category recovery to keep checkout zero-latency.
    if (!isSaleFastLane && options.runMaintenance !== false && queued.some((item) => item.type === "product")) {
      await withDatabaseClosedRecovery(() => restoreMissingProductCategoryDependencies(queued, restoredCategoryIds));
      await withDatabaseClosedRecovery(() => linkQueuedProductCategoryDependencies(queued));
      queued = (await db.outbox.where("status").anyOf("pending", "blocked").toArray())
        .filter((item) => matchesActiveTenant(item) && includesDrainType(item, types));
    }
    const allActive = (await db.outbox.toArray()).filter(matchesActiveTenant);

    const ready: SyncQueueItem[] = [];
    const byDependency = new Map<string, SyncQueueItem[]>();
    for (const item of queued) {
      if (item.nextAttemptAt && item.nextAttemptAt > new Date().toISOString()) continue;
      let waiting = false;
      let failedDependency = false;
      for (const dependency of item.dependsOn ?? []) {
        const rows = allActive.filter((candidate) => candidate.clientId !== item.clientId && (candidate.clientId === dependency || candidate.entityId === dependency));
        const dependencyRow = rows[0];
        if (!dependencyRow) continue;
        if (dependencyRow.status === "failed" || dependencyRow.status === "conflict") failedDependency = true;
        else waiting = true;
      }
      if (failedDependency) {
        byDependency.set(item.clientId, [item]);
        continue;
      }
      if (!waiting) ready.push(item);
    }

    if (byDependency.size > 0) {
      await withDatabaseClosedRecovery(() => db.outbox.bulkUpdate([...byDependency.values()].flat().map((item) => ({
        key: item.clientId,
        changes: {
           status: "blocked" as const,
           errorCode: "DEPENDENCY_FAILED",
           lastError: "A prerequisite change could not be synced.",
           lastErrorCode: "DEPENDENCY_FAILED",
           lastErrorMessage: "A prerequisite change could not be synced.",
        },
      }))));
    }
    if (ready.length === 0) return;

    ready.sort((a, b) => {
      const priority = (item: SyncQueueItem) => item.type === "product" ? 0 : 1;
      return priority(a) - priority(b) || (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER) || a.createdAtLocal.localeCompare(b.createdAtLocal) || a.clientId.localeCompare(b.clientId);
    });
    let progressed = false;
    for (let offset = 0; offset < ready.length; offset += DRAIN_BATCH_SIZE) {
      if (isSyncPausedForClientUpgrade()) return;
      // A failed batch is parked with its own retry metadata. Continue with
      // independent batches so one bad record or a transient response does
      // not block unrelated sales and inventory work.
      progressed = (await drainSlice(ready.slice(offset, offset + DRAIN_BATCH_SIZE), pushTimeoutMs)) || progressed;
    }
    if (!progressed) return;
  }
}

/**
 * A product is sorted before other mutations so catalogue rows reach the
 * server before stock movements. Categories are a product prerequisite,
 * however, and must be the exception to that priority rule. Add the
 * dependency while both mutations are still local so a batch can never send
 * the product ahead of its queued category and trigger a foreign-key retry.
 */
async function linkQueuedProductCategoryDependencies(items: SyncQueueItem[]): Promise<void> {
  const categoryIdsByBusiness = new Map<string, Set<string>>();
  for (const item of items) {
    if (item.type !== "category" || typeof item.businessId !== "string") continue;
    const id = item.entityId ?? (isRecord(item.payload) && typeof item.payload.id === "string" ? item.payload.id : item.clientId);
    if (!id) continue;
    const ids = categoryIdsByBusiness.get(item.businessId) ?? new Set<string>();
    ids.add(id);
    ids.add(item.clientId);
    if (item.mutationId) ids.add(item.mutationId);
    categoryIdsByBusiness.set(item.businessId, ids);
  }

  const updates: Array<{ key: string; changes: Partial<SyncQueueItem> }> = [];
  for (const item of items) {
    if (item.type !== "product" || typeof item.businessId !== "string" || !isRecord(item.payload)) continue;
    const categoryId = item.payload.categoryId;
    if (typeof categoryId !== "string") continue;
    const categoryIds = categoryIdsByBusiness.get(item.businessId);
    if (!categoryIds?.has(categoryId)) continue;
    if ((item.dependsOn ?? []).includes(categoryId)) continue;
    const dependsOn = [...(item.dependsOn ?? []), categoryId];
    updates.push({
      key: item.clientId,
      changes: { dependsOn, dependsOnMutationIds: [...(item.dependsOnMutationIds ?? []), categoryId] },
    });
  }
  if (updates.length > 0) await db.outbox.bulkUpdate(updates);
}

async function restoreMissingProductCategoryDependencies(items: SyncQueueItem[], restoredCategoryIds: Set<string>): Promise<void> {
  const activeOutbox = (await db.outbox.toArray()).filter(matchesActiveTenant);
  const queuedCategoryIds = new Set(
    activeOutbox
      .filter((item) => item.type === "category")
      .flatMap((item) => [item.clientId, item.mutationId, item.entityId].filter((id): id is string => Boolean(id)))
  );

  for (const item of items) {
    if (item.type !== "product" || !isRecord(item.payload)) continue;
    if (item.errorCode !== "DEPENDENCY_NOT_READY" && item.lastErrorCode !== "DEPENDENCY_NOT_READY") continue;
    const categoryId = item.payload.categoryId;
    if (typeof categoryId !== "string" || !categoryId) continue;

    const category = await db.categories.get(categoryId);
    if (!category || category.businessId !== item.businessId || queuedCategoryIds.has(categoryId) || restoredCategoryIds.has(categoryId)) continue;

    await enqueueOutboxWrite(category.id, "category", category, new Date().toISOString(), { entityId: category.id });
    queuedCategoryIds.add(category.id);
    restoredCategoryIds.add(category.id);

    if (!(item.dependsOn ?? []).includes(categoryId)) {
      await db.outbox.update(item.clientId, {
        dependsOn: [...(item.dependsOn ?? []), categoryId],
        dependsOnMutationIds: [...(item.dependsOnMutationIds ?? []), categoryId],
      });
    }
  }
}

/**
 * Refresh the local account mirror before sync. Worker capabilities and branch
 * assignments are owner-managed server state, so leaving them frozen at the
 * last login can make the server pull products successfully while the worker
 * UI still hides Products (or keeps showing access that was revoked).
 *
 * This is presentation/cache state only. Every backend read and write still
 * authorizes from the live access token and server-side account context.
 */
export async function refreshActiveAccountContext(): Promise<boolean> {
  const sessionRow = await db.session.get("current");
  if (!sessionRow?.userId) return false;
  const localUser = await db.localUsers.get(sessionRow.userId);
  if (!localUser) return false;
  try {
    const context = await serverPost<{
      accountType?: "ADMIN" | "BUSINESS_OWNER" | "WORKER";
      businessId?: string;
      businessStatus?: string;
      permissions?: string[];
      branchIds?: string[];
      profile?: { id?: string; email_verified?: boolean; is_active?: boolean };
    }>("/api/account-context", {});
    // A response started by one account can arrive after sign-out or a switch.
    const currentSession = await db.session.get("current");
    if (context.profile?.id !== sessionRow.userId || currentSession?.userId !== sessionRow.userId) return false;

    // The server is authoritative for the authenticated account's tenant.
    // Refresh this routing/cache key before the pull in the same sync cycle;
    // otherwise a new worker session can try to pull using a stale or missing
    // local business id and misleadingly report a cloud-refresh failure.
    if (context.businessId) await setLocalBusinessId(context.businessId);
    await db.localUsers.update(sessionRow.userId, {
      ...(context.accountType ? { accountType: context.accountType } : {}),
      ...(context.businessId !== undefined ? { businessId: context.businessId } : {}),
      ...(context.businessStatus ? { businessStatus: context.businessStatus } : {}),
      ...(context.permissions ? { permissions: context.permissions } : {}),
      ...(context.branchIds ? { branchIds: context.branchIds } : {}),
      ...(context.profile?.email_verified !== undefined ? { emailVerified: context.profile.email_verified } : {}),
      ...(context.profile?.is_active !== undefined ? { isActive: context.profile.is_active } : {}),
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch (error) {
    // A disconnected or temporarily unavailable account refresh must not stop
    // the durable local sync loop. The next interval retries the probe.
    if (error instanceof BackendRequestError || error instanceof NetworkUnavailableError) return false;
    return false;
  }
}

async function resumeAccountBlockedWrites(): Promise<void> {
  const sessionRow = await db.session.get("current");
  if (!sessionRow?.userId) return;
  const localUser = await db.localUsers.get(sessionRow.userId);
  if (!localUser || localUser.accountType !== "BUSINESS_OWNER" || !["verified", "active"].includes(localUser.businessStatus ?? "")) return;
  const blocked = (await db.outbox.where("status").equals("blocked").toArray())
    .filter((item) => matchesActiveTenant(item) && ["ACCOUNT_NOT_APPROVED", "BUSINESS_UNAVAILABLE"].includes(item.errorCode ?? ""));
  if (blocked.length === 0) return;
  await withDatabaseClosedRecovery(() => db.outbox.bulkUpdate(blocked.map((item) => ({
    key: item.clientId,
    changes: { status: "pending" as const, errorCode: null, lastError: null, lastErrorCode: null, lastErrorMessage: null, nextAttemptAt: null },
  }))));
}

async function drainSlice(slice: SyncQueueItem[], timeoutMs = DEFAULT_PUSH_TIMEOUT_MS): Promise<boolean> {
  return withDatabaseClosedRecovery(() => drainSliceOnce(slice, timeoutMs));
}

function sanitizeWirePayload(payload: unknown): unknown {
  if (payload === null || typeof payload !== "object") return payload;
  if (Array.isArray(payload)) {
    return payload.map(sanitizeWirePayload);
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(payload as Record<string, unknown>)) {
    if (val === undefined) continue;
    clean[key] = val !== null && typeof val === "object" ? sanitizeWirePayload(val) : val;
  }
  return clean;
}

async function drainSliceOnce(slice: SyncQueueItem[], timeoutMs = DEFAULT_PUSH_TIMEOUT_MS): Promise<boolean> {
  // Auth SDK access is intentionally the only Supabase SDK use here. The
  // business request itself goes through the Node application API.
  const supabase = getSupabase();
  if (!supabase) return false;

  // Unyielding auth guard: if GoTrue locks or stalls, abort after AUTH_SESSION_TIMEOUT_MS
  // so the sync loop never hangs or freezes IndexedDB transactions.
  const sessionResult = await Promise.race([
    supabase.auth.getSession(),
    new Promise<{ data: { session: null } }>((resolve) =>
      setTimeout(() => resolve({ data: { session: null } }), AUTH_SESSION_TIMEOUT_MS)
    ),
  ]);
  const session = sessionResult?.data?.session;
  if (!session) return false;

  const sessionRow = await db.session.get("current");
  if (sessionRow?.userId) {
    const localUser = await db.localUsers.get(sessionRow.userId);
    if (
      localUser &&
      localUser.accountType === "BUSINESS_OWNER" &&
      localUser.businessStatus &&
      localUser.businessStatus !== "verified" &&
      localUser.businessStatus !== "active"
    ) {
      await parkRetryable(slice, "BUSINESS_UNAVAILABLE", "Account pending verification. Products and data will sync once approved by admin.", true);
      return false;
    }
  }

  await db.outbox.bulkUpdate(
    slice.map((item) => ({ key: item.clientId, changes: { status: "syncing" as const, lastAttemptAt: new Date().toISOString() } }))
  );

  let results: SyncPushItemResult[];
  beginSyncBatch(slice);
  try {
    const response = await serverPost<{ results: SyncPushItemResult[] }>(
      SYNC_ROUTES.push,
      {
        device_id: (await db.session.get("current"))?.deviceId ?? null,
        batch: slice.map((item) => {
          const batchItem: Record<string, unknown> = {
            client_id: item.mutationId ?? item.clientId,
            mutation_id: item.mutationId ?? item.clientId,
            idempotency_key: item.idempotencyKey ?? item.clientId,
            payload_version: item.payloadVersion ?? 1,
            entity_id: item.entityId ?? item.clientId,
            operation: item.operation ?? (["product", "customer", "supplier", "branch", "category"].includes(item.type) ? "upsert" : "append"),
            type: item.type,
            payload: sanitizeWirePayload(item.payload),
            created_at_local: item.createdAtLocal,
          };
          if (typeof item.expectedVersion === "number") {
            batchItem.expected_version = item.expectedVersion;
          }
          return batchItem;
        }),
      },
      { timeoutMs }
    );
    if (!isRecord(response) || !Array.isArray(response.results)) {
      await parkRetryable(slice, "MISSING_RESULT", "Sync response did not contain per-operation results.");
      await recordPushOutcome(slice, false, "MISSING_RESULT", null);
      return false;
    }
    results = response.results;
  } catch (err) {
    // Network failure (including the case Background Sync will retry the
    // underlying fetch itself, see src/app/sw.ts): leave these items
    // retryable rather than marking them failed, a dropped connection is
    // not a rejection.
    if (err instanceof BackendRequestError) {
      if (err.status === 426 || err.code === "CLIENT_UPGRADE_REQUIRED") {
        // The request was rejected before this old client may mutate data.
        // Do not count an attempt, attach an error, or advance to another batch.
        await db.outbox.bulkUpdate(slice.map((item) => ({ key: item.clientId, changes: { status: "pending" as const } })));
        return false;
      }
      const retryable = err.status === 408 || err.status >= 500 || err.status === 429 || [
        "BUSINESS_UNAVAILABLE", "ACCOUNT_NOT_APPROVED", "DEPENDENCY_NOT_READY", "TEMPORARY_UNAVAILABLE", "RATE_LIMITED", "NETWORK_UNAVAILABLE",
      ].includes(err.code);
      if (retryable) await parkRetryable(slice, err.code, err.message, ["BUSINESS_UNAVAILABLE", "ACCOUNT_NOT_APPROVED", "DEPENDENCY_NOT_READY"].includes(err.code));
      else await markPermanentFailure(slice, err.code, err.message);
      await recordPushOutcome(slice, false, err.code, err.status);
    } else {
      await revertToPending(slice, err instanceof Error ? err.message : "Network error during sync");
      await recordPushOutcome(slice, false, "NETWORK_UNAVAILABLE", null);
    }
    return false;
  }

  const resultByClientId = new Map(results.flatMap((result) => [
    [result.clientId, result] as const,
    ...(result.mutationId ? [[result.mutationId, result] as const] : []),
  ]));
  const toDelete: string[] = [];
  const toConfirm: Array<{ key: string; changes: Partial<SyncQueueItem> }> = [];
  const toMarkFailed: Array<{ key: string; changes: Partial<SyncQueueItem> }> = [];
  const toRequeue: Array<{ key: string; changes: Partial<SyncQueueItem> }> = [];

  for (const item of slice) {
    const result = resultByClientId.get(item.clientId);
    if (result?.status === "applied" || result?.status === "skipped") {
      if (result.canonicalized && result.authoritativeEntityId && result.authoritativeEntityId !== item.entityId) {
        await reconcileAuthoritativeIdentity(item, result.authoritativeEntityId);
      }
      if (STOCK_AFFECTING_TYPES.has(item.type)) {
        // A push acknowledgement proves the server accepted the ledger event,
        // but it does not prove this device has downloaded the resulting
        // product+branch projection. Keep the local delta authoritative until
        // a complete inventory pull confirms that exact key.
        toConfirm.push({
          key: item.clientId,
          changes: {
            // Keep this in the professional, familiar "syncing" state.
            // The explicit flag prevents the crash-recovery sweeper from
            // re-uploading an event that the server has already accepted.
            status: "syncing",
            awaitingConfirmation: true,
            errorCode: null,
            lastErrorCode: null,
            lastErrorMessage: null,
            lastError: null,
            nextAttemptAt: null,
          },
        });
      } else {
        toDelete.push(item.clientId);
      }
      if (item.type === "product" && result.version !== undefined) {
        const productId = item.entityId ?? (item.payload as { id?: string }).id;
        if (productId) await db.products.update(productId, { version: result.version });
        const dependentProducts = (await db.outbox.toArray()).filter((candidate) =>
          candidate.type === "product" &&
          (candidate.dependsOn ?? []).some((dependency) => dependency === item.clientId || dependency === item.mutationId || dependency === productId)
        );
        for (const dependent of dependentProducts) {
          const payload = dependent.payload as Record<string, unknown>;
          await db.outbox.update(dependent.clientId, {
            expectedVersion: result.version,
            payload: { ...payload, version: result.version },
          });
        }
      }
      continue;
    }
    if (result?.status === "conflict" || result?.conflict) {
      toMarkFailed.push({
        key: item.clientId,
        changes: {
          status: "conflict",
          errorCode: result.error?.code ?? "PRODUCT_CONFLICT",
          lastErrorCode: result.error?.code ?? "PRODUCT_CONFLICT",
          lastErrorMessage: result.error?.message ?? "This product changed on another device. Review it before retrying.",
          attemptCount: item.attemptCount + 1,
          lastError: result.error?.message ?? "This product changed on another device. Review it before retrying.",
        },
      });
      continue;
    }
    if (!result) {
      // The server gave us a valid response but no entry for this item — we
      // genuinely don't know whether it applied. Treating that as "done" and
      // deleting the row would be at-most-once, silently dropping a sale or
      // movement the server may never have recorded. Keep it retryable and
      // let the next drain confirm, rather than assume success.
      toRequeue.push({
        key: item.clientId,
        changes: {
          ...automaticRetryChanges(item, "MISSING_RESULT", "No per-item result returned by sync-push; will retry to confirm"),
        },
      });
      continue;
    }
    const code = result.error?.code ?? (result.status === "retryable_error" ? "TEMPORARY_UNAVAILABLE" : "SYNC_REJECTED");
    const message = result.error?.message ?? "Sync rejected by server";
    if (code === "BUSINESS_UNAVAILABLE" || code === "ACCOUNT_NOT_APPROVED" || code === "ACCOUNT_PENDING" || code === "DEPENDENCY_NOT_READY" || code === "TEMPORARY_UNAVAILABLE" || code === "RATE_LIMITED") {
      toRequeue.push({ key: item.clientId, changes: automaticRetryChanges(item, code, message, true) });
    } else if (code.startsWith("HTTP_5") || code === "NETWORK_UNAVAILABLE") {
      toRequeue.push({ key: item.clientId, changes: automaticRetryChanges(item, code, message) });
    } else {
      toMarkFailed.push({ key: item.clientId, changes: { status: "failed", errorCode: code, lastErrorCode: code, lastErrorMessage: message, attemptCount: item.attemptCount + 1, lastError: message } });
    }
  }

  if (toDelete.length > 0) {
    await db.outbox.bulkDelete(toDelete);
  }
  if (toConfirm.length > 0) await db.outbox.bulkUpdate(toConfirm);
  if (toMarkFailed.length > 0) await db.outbox.bulkUpdate(toMarkFailed);
  if (toRequeue.length > 0) await db.outbox.bulkUpdate(toRequeue);
  const firstFailureItem = slice.find((item) => {
    const result = resultByClientId.get(item.clientId);
    return !result || !["applied", "skipped"].includes(result.status);
  });
  const firstFailure = firstFailureItem ? resultByClientId.get(firstFailureItem.clientId) : undefined;
  const accepted = toDelete.length > 0 || toConfirm.length > 0;
  await recordPushOutcome(
    slice,
    !firstFailureItem,
    firstFailure?.error?.code ?? (firstFailureItem ? "MISSING_RESULT" : null),
    null,
    accepted,
    accepted ? toDelete.length + toConfirm.length : 0,
  );
  return true;
}

async function recordPushOutcome(
  items: SyncQueueItem[],
  success: boolean,
  errorCode: string | null,
  httpStatus: number | null,
  accepted = false,
  acknowledgedCount = 0,
): Promise<void> {
  const businessId = items.find((item) => item.businessId)?.businessId ?? await getLocalBusinessId();
  if (!businessId) return;
  const id = `${businessId}:session`;
  const attemptedAt = new Date().toISOString();
  const telemetry = getSyncObservability();
  const durationMs = telemetry.batchStartedAt ? Math.max(0, Date.now() - telemetry.batchStartedAt) : null;
  const deviceId = (await db.session.get("current"))?.deviceId ?? null;
  const existing = await db.syncPullState.get(id);
  if (existing) {
    await withDatabaseClosedRecovery(() => db.syncPullState.update(id, {
      ...(accepted ? { lastSuccessfulPushAt: attemptedAt } : {}),
      lastPushStatus: success ? "success" : "failed",
      lastPushErrorCode: errorCode,
      lastPushHttpStatus: httpStatus,
      lastPushAttemptAt: attemptedAt,
      lastSyncSessionId: telemetry.sessionId,
      lastBatchId: telemetry.batchId,
      lastDeviceId: deviceId,
      lastQueueAgeMs: telemetry.queueAgeMs,
      lastOperationType: telemetry.operationType,
      lastPushDurationMs: durationMs,
      lastAcknowledgedCount: accepted ? acknowledgedCount : 0,
      lastCoordinatorPhase: telemetry.phase,
    }));
    return;
  }
  await withDatabaseClosedRecovery(() => db.syncPullState.put({
    id,
    businessId,
    cursor: null,
    startedAt: null,
    completedAt: null,
    pagesFetched: 0,
    entityCounts: {},
    partialErrors: [],
    lastCompletePullAt: null,
    lastSuccessfulPushAt: accepted ? attemptedAt : null,
    lastPullTrigger: null,
    lastInvalidationReceivedAt: null,
    lastServerContactAt: null,
    lastPushStatus: success ? "success" : "failed",
    lastPushErrorCode: errorCode,
    lastPushHttpStatus: httpStatus,
    lastPushAttemptAt: attemptedAt,
    lastPullStatus: null,
    lastPullErrorCode: null,
    lastPullHttpStatus: null,
    lastFailedDataset: null,
    pullRetryCount: 0,
    nextPullAttemptAt: null,
    lastSyncSessionId: telemetry.sessionId,
    lastBatchId: telemetry.batchId,
    lastDeviceId: deviceId,
    lastQueueAgeMs: telemetry.queueAgeMs,
    lastOperationType: telemetry.operationType,
    lastPushDurationMs: durationMs,
    lastAcknowledgedCount: accepted ? acknowledgedCount : 0,
    lastCoordinatorPhase: telemetry.phase,
  }));
}

/**
 * RPCs may canonicalize a local snapshot to an existing server entity. This
 * must happen before the dependent outbox row is eligible, otherwise a local
 * foreign-key reference can retry forever against an id the server will never
 * create.
 */
async function reconcileAuthoritativeIdentity(item: SyncQueueItem, authoritativeId: string): Promise<void> {
  const localId = item.entityId ?? (isRecord(item.payload) && typeof item.payload.id === "string" ? item.payload.id : undefined);
  if (!localId || localId === authoritativeId) return;

  if (item.type === "category") {
    const local = await db.categories.get(localId);
    await db.transaction("rw", db.categories, db.products, db.outbox, async () => {
      if (local && !(await db.categories.get(authoritativeId))) {
        await db.categories.put({ ...local, id: authoritativeId });
      }
      const products = await db.products.toArray();
      for (const product of products) {
        if (product.businessId === item.businessId && product.categoryId === localId) {
          await db.products.update(product.id, { categoryId: authoritativeId });
        }
      }
      const outbox = await db.outbox.toArray();
      for (const dependent of outbox) {
        if (dependent.businessId !== item.businessId) continue;
        const payload = isRecord(dependent.payload) ? dependent.payload : null;
        const changed = payload && payload.categoryId === localId ? { ...payload, categoryId: authoritativeId } : null;
        const dependencies = (dependent.dependsOn ?? []).map((dependency) => dependency === localId ? authoritativeId : dependency);
        if (changed || dependencies.length !== (dependent.dependsOn ?? []).length) {
          await db.outbox.update(dependent.clientId, { ...(changed ? { payload: changed } : {}), dependsOn: dependencies, dependsOnMutationIds: dependencies });
        }
      }
      await db.categories.delete(localId);
    });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Recovers outbox rows left in the "syncing" state by a crash or a tab killed
 * mid-drain. "syncing" is transient — marking a slice syncing before the
 * network call and reverting on failure means any interruption between the two
 * parks the row there forever, invisible to the pending filter and never
 * retried. This sweeper returns those rows to pending so the next drain picks
 * them up. Safe to call on every connect and on boot.
 */
export async function recoverStuckSyncingItems(maxAgeMs = 0): Promise<void> {
  const threshold = new Date(Date.now() - maxAgeMs).toISOString();
  const stuck = (await db.outbox.where("status").equals("syncing").toArray())
    .filter((item) => matchesActiveTenant(item) && !item.awaitingConfirmation && (!item.lastAttemptAt || item.lastAttemptAt < threshold));
  if (stuck.length === 0) return;
    await withDatabaseClosedRecovery(() => db.outbox.bulkUpdate(
    stuck.map((item) => ({ key: item.clientId, changes: { status: "pending" as const, nextAttemptAt: null } }))
    ));
}

/**
 * Auto-recover items stuck in "syncing" for longer than 30 seconds.
 * Prevents permanent lockout after a crash, tab kill, or network timeout.
 */
export async function recoverStaleSyncingItems(maxAgeMs = 30000): Promise<void> {
  const threshold = new Date(Date.now() - maxAgeMs).toISOString();
  const stale = (await db.outbox.where("status").equals("syncing").toArray())
    .filter((item) => matchesActiveTenant(item) && !item.awaitingConfirmation && (item.lastAttemptAt ?? item.createdAtLocal) < threshold);
  if (stale.length === 0) return;
  await withDatabaseClosedRecovery(() => db.outbox.bulkUpdate(
    stale.map((item) => ({ key: item.clientId, changes: { status: "pending" as const } }))
  ));
}

/**
 * Repairs rows stranded by the previously shipped build, which parked an
 * acknowledged stock count at awaitingConfirmation even though no inventory
 * projection change would ever confirm it. Without this, a shop that already
 * accumulated 100+ such rows stays permanently unable to record a sale, stock
 * adjustment, purchase receipt, credit payment or expense, and no amount of
 * retrying clears them because the confirming pull never returns the key.
 *
 * Returned to "pending" rather than deleted, so the normal drain re-pushes them.
 * That is safe and lossless: sync_apply_stock_count dedupes on client_id and
 * replies "skipped", which is now terminal, so the row retires without
 * re-recording the submission. Only rows that are genuinely stuck
 * (awaitingConfirmation, older than maxAgeMs) are touched, so a count that is
 * legitimately in flight is never disturbed.
 *
 * Returns the number of rows repaired, for the sync-health screen to report.
 */
export async function healStrandedStockCountSubmissions(maxAgeMs = 60000): Promise<number> {
  const threshold = new Date(Date.now() - maxAgeMs).toISOString();
  const stranded = (await db.outbox.where("status").equals("syncing").toArray()).filter(
    (item) =>
      matchesActiveTenant(item) &&
      item.type === "stock_count_submission" &&
      item.awaitingConfirmation &&
      (item.lastAttemptAt ?? item.createdAtLocal) < threshold
  );
  if (stranded.length === 0) return 0;
  await withDatabaseClosedRecovery(() => db.outbox.bulkUpdate(
    stranded.map((item) => ({
      key: item.clientId,
      changes: {
        status: "pending" as const,
        awaitingConfirmation: false,
        nextAttemptAt: null,
        errorCode: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        lastError: null,
      },
    }))
  ));
  return stranded.length;
}

async function revertToPending(items: SyncQueueItem[], message: string): Promise<void> {
  await parkRetryable(items, "NETWORK_UNAVAILABLE", message);
}

function nextAttemptAt(attemptCount: number): string {
  const baseDelayMs = Math.min(5 * 60 * 1000, 1000 * 2 ** Math.min(attemptCount, 8));
  const jitterMs = Math.floor(Math.random() * Math.min(5_000, Math.max(250, baseDelayMs * 0.25)));
  const delayMs = baseDelayMs + jitterMs;
  return new Date(Date.now() + delayMs).toISOString();
}

function automaticRetryChanges(item: SyncQueueItem, code: string, message: string, blocked = false): Partial<SyncQueueItem> {
  const attemptCount = item.attemptCount + 1;
  const needsReview = !blocked && attemptCount >= MAX_AUTOMATIC_RETRIES;
  return {
    status: blocked ? "blocked" : needsReview ? "needs_review" : "pending",
    errorCode: code,
    lastErrorCode: code,
    lastErrorMessage: message,
    attemptCount,
    lastError: message,
    nextAttemptAt: blocked || needsReview ? null : nextAttemptAt(item.attemptCount),
    ...(needsReview ? { reconciliationStatus: "needs_review", reconciliationReason: "Automatic retries exhausted; retry when the connection is stable." } : {}),
  };
}

async function parkRetryable(items: SyncQueueItem[], code: string, message: string, blocked = false): Promise<void> {
  await db.outbox.bulkUpdate(items.map((item) => ({
    key: item.clientId,
    changes: automaticRetryChanges(item, code, message, blocked),
  })));
}

async function markPermanentFailure(items: SyncQueueItem[], code: string, message: string): Promise<void> {
  await db.outbox.bulkUpdate(items.map((item) => ({ key: item.clientId, changes: { status: "failed" as const, errorCode: code, lastErrorCode: code, lastErrorMessage: message, attemptCount: item.attemptCount + 1, lastError: message } })));
}

/** Retries outbox items already marked failed, e.g. from a manual "retry" tap. */
export async function retryFailedOutboxItems(): Promise<void> {
  const build = await ensureBackendBuildCompatibility(true);
  if (!build.compatible || isSyncPausedForClientUpgrade()) return;
  const failed = (await db.outbox.where("status").equals("failed").toArray()).filter(matchesActiveTenant);
  if (failed.length === 0) return;
  await withDatabaseClosedRecovery(() => db.outbox.bulkUpdate(
    failed.map((item) => ({ key: item.clientId, changes: { status: "pending" as const, errorCode: null, lastErrorCode: null, lastErrorMessage: null, nextAttemptAt: null, lastError: null, reconciliationStatus: "open" as const, reconciliationReason: null } }))
  ));
  await drainOutbox();
}

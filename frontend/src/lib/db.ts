import Dexie, { type EntityTable } from "dexie";
import type { StockMovement } from "@/types/stock-movement";
import type { Sale } from "@/types/sale";
import type { SyncQueueItem } from "@/types/sync";
import type { Product } from "@/types/product";
import type { Expense } from "@/types/expense";
import type { Supplier, Purchase } from "@/types/purchase";
import type { SaleRefund } from "@/types/sale-refund";
import { notifyPwaDatabaseBlocked, notifyPwaDatabaseReady, notifyPwaUpdateRequired } from "@/lib/pwa-update-events";

/**
 * Local-first store. Every screen reads from here and renders immediately;
 * network is only ever a source of fresher data, never a blocker on first render.
 * See .agents/skills/scaffold-new-screen.md.
 *
 * Mirrors the server schema's shape: products and customers are business-wide
 * (no branch scoping on the row itself), stock and credit balance are never
 * stored as a mutable field, only ever computed from their movement ledgers.
 * See .agents/rules/offline-sync-and-ledger.md and
 * .agents/rules/database-and-rls.md.
 */

export interface LocalBranch {
  id: string;
  businessId?: string;
  name: string;
  isActive: boolean;
  isPrimary?: boolean;
}

export interface LocalProductImage {
  productId: string;
  businessId: string;
  blob: Blob | null;
  mimeType: string | null;
  imagePath: string | null;
  imageUrl: string | null;
  status: "pending" | "synced" | "remove-pending";
  updatedAt: string;
  lastError: string | null;
}

export const BUSINESS_PROFILE_SINGLETON_ID = "singleton";

export interface LocalBusinessProfile {
  id: string;
  businessId?: string;
  name: string;
  businessTypeId: string;
  currency: string;
  /**
   * The owner's own WhatsApp number, set once in Settings. Close-day
   * summaries share here directly instead of dumping the owner into
   * WhatsApp's contact picker every night. See src/lib/whatsapp.ts and
   * docs/RESEARCH-AND-PLAN.md Section 4.4. Optional: existing profiles
   * created before this field existed simply have it undefined.
   */
  whatsappNumber?: string | null;
  owingMessageTemplate?: string;
}

export interface LocalCategory {
  id: string;
  businessId?: string;
  name: string;
}

export interface LocalCustomer {
  id: string;
  businessId?: string;
  name: string;
  phone: string | null;
  updatedAt: string;
}

export interface CustomerCreditMovement {
  id: string;
  businessId?: string;
  clientId: string;
  customerId: string;
  amountDelta: number;
  sourceReferenceId: string | null;
  createdAtLocal: string;
  createdByUserId: string;
}

/**
 * Cached mirror of the server account context, per-device, for local identity
 * and session rendering. It is never an authorization source.
 */
export interface LocalUser {
  id: string;
  businessId?: string;
  fullName: string;
  /** Deprecated cache compatibility field. Never used for authorization or UI routing. */
  role?: string;
  accountType?: "ADMIN" | "BUSINESS_OWNER" | "WORKER";
  permissions?: string[];
  branchIds?: string[];
  isActive: boolean;
  updatedAt: string;
  /**
   * True once the owner has confirmed their email via a verification code.
   * Staff users are never email-verified (they don't own the store account).
   * Synced from users.email_verified on login and after successful verification.
   * See supabase/functions/verify-email/index.ts and
   * src/features/auth/EmailVerificationBanner.tsx.
   */
  emailVerified?: boolean;
  /**
   * Mirror of business_profile.status for the logged-in owner's business.
   * One of: 'pending' | 'verified' | 'suspended' | 'rejected'.
   * Synced from account-context on login. Allows state-aware routing
   * (verify-email, pending-approval) without a backend round-trip on every
   * page load. Not present for WORKER or ADMIN accounts.
   */
  businessStatus?: string;
}

export const SESSION_SINGLETON_ID = "current";

/**
 * "Am I logged in on this device" cache, checked by (app)/layout.tsx before
 * rendering any authenticated screen. expiresAt is the 30-day no-server-
 * contact bound from PRD Section 10.3; past it, the device must go through
 * the normal /login route again.
 */
export interface LocalSession {
  id: typeof SESSION_SINGLETON_ID;
  userId: string;
  deviceId: string;
  expiresAt: string;
}

/**
 * Local mirror of `audit_logs`, written by the same actions that write the
 * server row (worker changes, password resets, stock adjustments, voids) so Staff &
 * Access has something to render offline. See .agents/rules/database-and-rls.md.
 */
export interface LocalAuditLog {
  id: string;
  businessId?: string;
  clientId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeState: unknown;
  afterState: unknown;
  createdAtLocal: string;
}

export interface SyncDiagnostic {
  id: string;
  businessId: string;
  endpoint: string;
  entity: string;
  success: boolean;
  lastAttemptedAt: string;
  lastSuccessfulPullAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  httpStatus?: number | null;
  retryCount?: number;
  recordsApplied: number;
}

export interface SyncQuarantineRow {
  id: string;
  businessId: string;
  entity: string;
  entityId: string;
  record: unknown;
  reason: string;
  createdAt: string;
}

export interface LocalInventoryStock {
  id: string;
  businessId: string;
  productId: string;
  branchId: string;
  quantity: number;
  updatedAt: string;
}

export interface SyncPullState {
  id: string;
  businessId: string;
  cursor: string | null;
  startedAt: string | null;
  completedAt: string | null;
  pagesFetched: number;
  entityCounts: Record<string, number>;
  partialErrors: string[];
  lastCompletePullAt: string | null;
  /** True while worker-safe read models have replaced owner-only cost fields. */
  workerCostReadModelsRedacted?: boolean;
  /** The last automatic/manual event that initiated a pull. Safe diagnostics only. */
  lastPullTrigger?: string | null;
  /** Set when connectivity/foreground/auth caused an immediate pull attempt. */
  lastInvalidationReceivedAt?: string | null;
  /** Last validated Realtime hint received for this tenant. */
  lastRealtimeHintAt?: string | null;
  /** Latest local hint cursor used only to suppress stale wake-ups. */
  lastRealtimeHintCursor?: string | null;
  /** Last time the backend returned a pull response. */
  lastServerContactAt?: string | null;
  /** Last time at least one push mutation was durably accepted. */
  lastSuccessfulPushAt?: string | null;
  /** Safe, durable status fields used by advanced sync diagnostics. */
  lastPushStatus?: "success" | "failed" | null;
  lastPushErrorCode?: string | null;
  lastPushHttpStatus?: number | null;
  lastPushAttemptAt?: string | null;
  lastPullStatus?: "success" | "failed" | null;
  lastPullErrorCode?: string | null;
  lastPullHttpStatus?: number | null;
  lastFailedDataset?: string | null;
  pullRetryCount?: number;
  nextPullAttemptAt?: string | null;
  /** Durable diagnostics for the last coordinator session/batch. */
  lastSyncSessionId?: string | null;
  lastBatchId?: string | null;
  lastDeviceId?: string | null;
  lastQueueAgeMs?: number | null;
  lastOperationType?: string | null;
  lastPushDurationMs?: number | null;
  lastPullDurationMs?: number | null;
  lastAcknowledgedCount?: number;
  lastCoordinatorPhase?: string | null;
}

export interface SyncLease {
  id: string;
  businessId: string;
  ownerId: string;
  acquiredAt: string;
  expiresAt: string;
}

class StockPadiDB extends Dexie {
  businessProfile!: EntityTable<LocalBusinessProfile, "id">;
  branches!: EntityTable<LocalBranch, "id">;
  products!: EntityTable<Product, "id">;
  categories!: EntityTable<LocalCategory, "id">;
  customers!: EntityTable<LocalCustomer, "id">;
  customerCreditMovements!: EntityTable<CustomerCreditMovement, "id">;
  stockMovements!: EntityTable<StockMovement, "id">;
  sales!: EntityTable<Sale, "id">;
  saleRefunds!: EntityTable<SaleRefund, "id">;
  outbox!: EntityTable<SyncQueueItem, "clientId">;
  localUsers!: EntityTable<LocalUser, "id">;
  session!: EntityTable<LocalSession, "id">;
  auditLogs!: EntityTable<LocalAuditLog, "id">;
  expenses!: EntityTable<Expense, "id">;
  suppliers!: EntityTable<Supplier, "id">;
  purchases!: EntityTable<Purchase, "id">;
  syncDiagnostics!: EntityTable<SyncDiagnostic, "id">;
  syncQuarantine!: EntityTable<SyncQuarantineRow, "id">;
  inventoryStock!: EntityTable<LocalInventoryStock, "id">;
  syncPullState!: EntityTable<SyncPullState, "id">;
  syncLeases!: EntityTable<SyncLease, "id">;
  productImages!: EntityTable<LocalProductImage, "productId">;

  constructor() {
    super("stockpadi");

    this.version(1).stores({
      businessProfile: "id",
      branches: "id, name",
      products: "id, name, sku, barcode, categoryId, updatedAt",
      categories: "id, name",
      customers: "id, name, phone, updatedAt",
      customerCreditMovements: "id, clientId, customerId, createdAtLocal",
      stockMovements: "id, clientId, branchId, productId, createdAtLocal",
      sales: "id, clientId, branchId, customerId, createdAtLocal",
      outbox: "clientId, type, status, createdAtLocal",
    });

    // Additive only: real auth (docs/RESEARCH-AND-PLAN.md Phase 2 item 14).
    // No existing rows change shape, so no upgrade() is needed.
    this.version(2).stores({
      localUsers: "id, role",
      session: "id",
      auditLogs: "id, clientId, actorUserId, entityType, createdAtLocal",
    });

    // Additive only: expenses (docs/RESEARCH-AND-PLAN.md Phase 3 item 21).
    this.version(3).stores({
      expenses: "id, branchId, category, createdAtLocal",
    });

    // Additive only: purchases/restocking (docs/RESEARCH-AND-PLAN.md Phase 3 item 22).
    this.version(4).stores({
      suppliers: "id, name",
      purchases: "id, clientId, branchId, supplierId, createdAtLocal",
    });

    // Same store shape as version 4, but with a data migration: products
    // created before the Units feature landed (docs/RESEARCH-AND-PLAN.md
    // Phase 3 item 20) have no unitLabel field on disk at all, not an empty
    // string — reading it renders as "undefined" in the UI rather than
    // falling back cleanly. Backfill every existing row once, here, rather
    // than scattering `|| "piece"` fallbacks through every read site.
    this.version(5)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table("products")
          .toCollection()
          .modify((product) => {
            if (!product.unitLabel) product.unitLabel = "piece";
          });
      });
    // Additive only: email verification status (PRD Section 10.3 / 2026-08-08).
    // emailVerified is a new optional field on LocalUser — existing rows read it
    // as undefined, treated as unverified (banner shows until confirmed).
    this.version(6).stores({});

    // Remove only retired PIN properties. Operational data and pending
    // outbox entries remain untouched.
    this.version(7)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table("localUsers").toCollection().modify((user) => {
          delete user.pinHash;
          delete user.failedPinAttempts;
          delete user.pinLockedUntil;
        });
      });

    // Tenant isolation for local/offline data. Existing rows are retained and
    // associated with the currently cached business when that identity is
    // available. Unsynced outbox rows are never deleted.
    this.version(8)
      .stores({
        businessProfile: "id, businessId",
        branches: "id, businessId, name",
        products: "id, businessId, name, sku, barcode, categoryId, updatedAt",
        categories: "id, businessId, name",
        customers: "id, businessId, name, phone, updatedAt",
        customerCreditMovements: "id, businessId, clientId, customerId, createdAtLocal",
        stockMovements: "id, businessId, clientId, branchId, productId, createdAtLocal",
        sales: "id, businessId, clientId, branchId, customerId, createdAtLocal",
        outbox: "clientId, businessId, type, status, createdAtLocal",
        localUsers: "id, businessId, role",
        session: "id",
        auditLogs: "id, businessId, clientId, actorUserId, entityType, createdAtLocal",
        expenses: "id, businessId, branchId, category, createdAtLocal",
        suppliers: "id, businessId, name",
        purchases: "id, businessId, clientId, branchId, supplierId, createdAtLocal",
      })
      .upgrade(async (tx) => {
        // Do not infer tenant ownership from the profile singleton. Older
        // browsers may contain rows from an unknown account; setLocalBusinessId
        // performs relationship-aware repair and quarantines the rest once the
        // authenticated business context is known.
        void tx;
      });

    // Repair databases created by the first tenant migration if a test/browser
    // upgrade was interrupted. This is schema-only and preserves every row.
    this.version(9).stores({
      businessProfile: "id, businessId",
      branches: "id, businessId, name",
      products: "id, businessId, name, sku, barcode, categoryId, updatedAt",
      categories: "id, businessId, name",
      customers: "id, businessId, name, phone, updatedAt",
      customerCreditMovements: "id, businessId, clientId, customerId, createdAtLocal",
      stockMovements: "id, businessId, clientId, branchId, productId, createdAtLocal",
      sales: "id, businessId, clientId, branchId, customerId, createdAtLocal",
      outbox: "clientId, businessId, type, status, createdAtLocal",
      localUsers: "id, businessId, role",
      session: "id",
      auditLogs: "id, businessId, clientId, actorUserId, entityType, createdAtLocal",
      expenses: "id, businessId, branchId, category, createdAtLocal",
      suppliers: "id, businessId, name",
      purchases: "id, businessId, clientId, branchId, supplierId, createdAtLocal",
    });

    // Additive only: businessStatus field on LocalUser, for state-aware routing
    // (verify-email, pending-approval) without a backend round-trip.
    // No schema change needed — businessStatus is plain data, not an index.
    this.version(10).stores({});

    // Durable outbox ordering/dependency metadata. Existing rows are kept and
    // receive a sequence lazily when they are next written or drained.
    this.version(11)
      .stores({
        outbox: "clientId, businessId, type, status, createdAtLocal, sequence, entityId",
      })
      .upgrade(async (tx) => {
        const table = tx.table("outbox");
        const rows = await table.toArray();
        rows.sort((a, b) => String(a.createdAtLocal ?? "").localeCompare(String(b.createdAtLocal ?? "")) || String(a.clientId).localeCompare(String(b.clientId)));
        for (const [index, row] of rows.entries()) await table.put({ ...row, sequence: index + 1 });
      });

    // Canonical mutation/idempotency metadata. The legacy clientId primary key
    // is retained so existing offline rows remain addressable; new writes use
    // explicit mutationId/idempotencyKey fields and old rows are backfilled.
    this.version(12)
      .stores({
        outbox: "clientId, businessId, type, status, createdAtLocal, sequence, entityId, mutationId, idempotencyKey",
      })
      .upgrade(async (tx) => {
        const table = tx.table("outbox");
        const rows = await table.toArray();
        for (const row of rows) {
          const mutable = ["product", "customer", "supplier", "branch", "category"].includes(String(row.type));
          await table.put({
            ...row,
            mutationId: row.mutationId ?? row.clientId,
            idempotencyKey: row.idempotencyKey ?? row.clientId,
            operation: row.operation ?? (mutable ? "upsert" : "append"),
            lastErrorCode: row.lastErrorCode ?? row.errorCode ?? null,
            lastErrorMessage: row.lastErrorMessage ?? row.lastError ?? null,
            dependsOnMutationIds: row.dependsOnMutationIds ?? row.dependsOn ?? [],
          });
        }
      });

    // Pull diagnostics are durable so the UI can distinguish a healthy
    // offline cache from a partially refreshed session after a reload.
    this.version(13).stores({
      syncDiagnostics: "id, businessId, entity, success, lastAttemptedAt",
    });

    // Ambiguous legacy references are retained for explicit recovery instead
    // of being silently reassigned to an arbitrary branch.
    this.version(14).stores({
      syncQuarantine: "id, businessId, entity, entityId, createdAt",
    });

    this.version(15).stores({
      inventoryStock: "id, businessId, productId, branchId, updatedAt",
      syncPullState: "id, businessId, completedAt",
    });

    // Additive-only durable coordinator lease. It coordinates browsers that
    // do not implement Web Locks without changing or deleting outbox rows.
    this.version(16).stores({
      syncLeases: "id, businessId, expiresAt",
    });

    // Refunds are online-only, server-authorized append-only records. They are
    // mirrored locally only after the authoritative RPC acknowledges them, and
    // the stable refund id makes a lost response safe to retry.
    this.version(17).stores({
      saleRefunds: "id, businessId, clientRefundId, saleId, branchId, createdAtLocal",
    });

    // Additive compatibility metadata only. Existing payloads and operation
    // identities are preserved exactly; unversioned queued rows become v1.
    this.version(18)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table("outbox").toCollection().modify((item) => {
          if (!Number.isInteger(item.payloadVersion) || item.payloadVersion < 1) item.payloadVersion = 1;
        });
      });

    // Product photo bytes are kept separately from the JSON mutation outbox.
    // This avoids large sync payloads and makes offline upload retry durable.
    this.version(19).stores({
      productImages: "productId, businessId, status, updatedAt",
    });

    // Compound tenant indexes for fast O(log n) tenant-scoped lookups on
    // large catalogs (5,000+ SKUs), customer debt ledgers, and sales feeds.
    this.version(20).stores({
      products: "id, businessId, [businessId+name], name, sku, barcode, categoryId, updatedAt",
      customerCreditMovements: "id, businessId, [businessId+customerId], [businessId+createdAtLocal], clientId, customerId, createdAtLocal",
      stockMovements: "id, businessId, [businessId+branchId], [businessId+productId], clientId, branchId, productId, createdAtLocal",
      sales: "id, businessId, [businessId+createdAtLocal], clientId, branchId, customerId, createdAtLocal",
      inventoryStock: "id, businessId, [businessId+branchId], [businessId+productId], productId, branchId, updatedAt",
      outbox: "clientId, businessId, [businessId+status], type, status, createdAtLocal, sequence, entityId, mutationId, idempotencyKey",
    });
  }
}

export const db = new StockPadiDB();

let databaseBlocked = false;
const DATABASE_RELEASE_CHANNEL = "stockpadi-database-lifecycle";
const DATABASE_RELEASE_STORAGE_KEY = "stockpadi:release-database";

function closeLocalDatabaseConnection(): void {
  if (!db.isOpen()) return;
  try {
    db.close({ disableAutoOpen: false });
  } catch {
    // Best effort: the caller still performs a bounded reopen and reports failure.
  }
}

function installDatabaseReleaseListener(): void {
  if (typeof window === "undefined") return;

  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(DATABASE_RELEASE_CHANNEL);
    channel.addEventListener("message", (event) => {
      if (event.data === "release") closeLocalDatabaseConnection();
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === DATABASE_RELEASE_STORAGE_KEY) closeLocalDatabaseConnection();
  });
}

installDatabaseReleaseListener();

/** Ask every current same-origin tab to release IndexedDB before a recovery reopen. */
export function requestDatabaseRelease(): void {
  closeLocalDatabaseConnection();
  if (typeof window === "undefined") return;

  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(DATABASE_RELEASE_CHANNEL);
    channel.postMessage("release");
    channel.close();
  }

  try {
    localStorage.setItem(DATABASE_RELEASE_STORAGE_KEY, `${Date.now()}:${crypto.randomUUID()}`);
  } catch {
    // BroadcastChannel is preferred; storage can be unavailable in private modes.
  }
}

// Dexie normally closes its old connection on versionchange. Keep that
// behavior explicit and surface a safe update prompt; no local stores or rows
// are changed by this lifecycle handling.
db.on("versionchange", () => {
  try {
    db.close({ disableAutoOpen: false });
  } catch {
    // Non-blocking close
  }
  notifyPwaUpdateRequired("The app is updating to keep your saved data working safely.");
});

db.on("blocked", () => {
  databaseBlocked = true;
  // If this connection is holding locks that block another tab/version upgrade, release them gracefully
  if (db.isOpen()) {
    try {
      db.close({ disableAutoOpen: false });
    } catch {
      // Non-blocking close
    }
  }
  notifyPwaDatabaseBlocked();
});

db.on("ready", () => {
  databaseBlocked = false;
  notifyPwaDatabaseReady();
});

export function isDatabaseBlocked(): boolean {
  return databaseBlocked;
}

/** Gracefully recovers a closed or stalled Dexie IndexedDB connection. */
export async function recoverDatabaseConnection(timeoutMs = 5_000): Promise<boolean> {
  requestDatabaseRelease();
  // Give other tabs one task turn to process the release request before reopen.
  await new Promise<void>((resolve) => window.setTimeout(resolve, 100));

  let timedOut = false;
  let timeoutId: number | undefined;
  try {
    const opening = db.open();
    opening.then(() => {
      // Native IndexedDB opens cannot be cancelled. If this request succeeds
      // after our timeout, close its late connection so it cannot block a
      // later upgrade or recovery attempt.
      if (timedOut) closeLocalDatabaseConnection();
    }).catch(() => undefined);

    await Promise.race([
      opening,
      new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          timedOut = true;
          reject(new Error("DATABASE_RECOVERY_TIMEOUT"));
        }, timeoutMs);
      }),
    ]);
    databaseBlocked = false;
    return true;
  } catch (err) {
    console.warn("[Dexie] Database recovery attempt failed:", err);
    closeLocalDatabaseConnection();
    return false;
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
}

export function isDatabaseClosedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { name?: unknown; inner?: unknown; cause?: unknown };
  return candidate.name === "DatabaseClosedError" || isDatabaseClosedError(candidate.inner) || isDatabaseClosedError(candidate.cause);
}

/** Retry one atomic local operation once after reopening IndexedDB. */
export async function withDatabaseClosedRecovery<T>(operation: () => Promise<T>): Promise<T> {
  const { beginPwaCriticalActivity } = await import("@/lib/pwa-update-activity");
  try {
    return await withRecoveryActivity(beginPwaCriticalActivity, operation);
  } catch (error) {
    const isVersionError = Boolean(error && typeof error === "object" && (error as { name?: unknown }).name === "VersionError");
    if (!isDatabaseClosedError(error) && !isVersionError) throw error;
    try {
      await db.open();
      return await withRecoveryActivity(beginPwaCriticalActivity, operation);
    } catch (retryError) {
      // A newer schema can make an old tab unable to reopen the database.
      // Preserve all rows and force the new code to take over; never reset DB.
      if (isDatabaseClosedError(retryError) || (retryError && typeof retryError === "object" && (retryError as { name?: unknown }).name === "VersionError")) {
        notifyPwaUpdateRequired("The app is updating. Your saved changes will be retried after reload.");
      }
      throw retryError;
    }
  }
}

async function withRecoveryActivity<T>(begin: (name: string) => () => void, operation: () => Promise<T>): Promise<T> {
  const finish = begin("indexeddb-operation");
  try {
    return await operation();
  } finally {
    finish();
  }
}

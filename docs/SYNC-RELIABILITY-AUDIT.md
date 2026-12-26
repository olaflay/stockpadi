# Sync reliability audit

## Summary

The canonical sync architecture remains appropriate: Dexie is the local source for immediate UI work, the outbox records pending mutations, one foreground coordinator calls the same-origin Node API, and Postgres is authoritative. Realtime, browser events, and service-worker messages are wake-up hints; they are not the business-data transport.

This investigation found three pull defects that could leave devices stale or prevent recovery. Fixes are implemented and covered by focused frontend and PGlite regression tests. A lost-response test was also corrected so it models a server commit followed by a dropped response, rather than a failure before any server-side effect.

This is not a claim that sync is fully verified in production. No staging database, installed PWA, physical device, real concurrent two-device session, or production environment was exercised.

## TRUST gate

This work serves **TRUST promise 6: Offline work will synchronize safely**, with supporting promises 1 (a sale will not disappear), 2 (a sale will not duplicate), and 4 (historical money remains consistent). Executed evidence is listed below; the query-flow change still lacks a backend pull-service integration test and real-device validation.

The tradeoff is reliability work instead of new feature work. Refunds and voids remain online-only; this audit adds no offline refund or void path.

## Sync lifecycle examined

1. A local business operation writes its domain row and outbox mutation transactionally in Dexie.
2. `SyncCoordinator` serializes reconciliation across tabs, then `drainOutbox` sends stable mutation identities to the same-origin backend.
3. The Node API authorizes the caller and applies each mutation through Postgres RPCs. Database transactions, unique identities, and item-level results provide replay safety.
4. The client pulls using an opaque v2 cursor with a fixed watermark and per-dataset keyset positions. Pull records are staged during pagination and applied only after a complete response; the completed cursor is saved after successful application.
5. Realtime and browser/service-worker events request a foreground reconciliation. They do not replace the outbox or cursor pull.

## Defects and repairs

### Invalid cursor could trap the device

An invalid saved server cursor failed the pull without clearing or replacing the cursor. Later pulls could repeat the same failure and never refresh.

The client now discards staged page data and retries once from a full pull after an `INVALID_CURSOR` response. The stale cursor is cleared before that retry; if the full pull fails, the null cursor remains recoverable rather than restoring the invalid one.

**Evidence:** the regression test `restarts once from a full pull when the saved server cursor is invalid` in [preload-session-data.test.ts](../frontend/src/features/sync/preload-session-data.test.ts) verifies the restart and that incomplete staged data is not applied.

### Pending expense reversal could be overwritten by a stale pull

Local pull protection accounted for pending expense creation but not a pending `expense_reversal`. A pull containing the still-active server version could therefore overwrite the local reversal fields before the mutation was acknowledged.

The pull applier now protects the referenced expense while an expense-reversal outbox item is in a protected state. Once there is no pending mutation, the authoritative server reversal can be applied normally.

**Evidence:** `preserves a local expense reversal while its reversal mutation is pending` and `applies authoritative category, void, and expense reversal updates from a pull` in [preload-session-data.test.ts](../frontend/src/features/sync/preload-session-data.test.ts).

### Mutable rows were keyed only by creation time

Categories, sales, and expenses were queried by `created_at`. A rename, sale void, or expense reversal changes an existing row; a second device whose cursor had advanced past that row's creation time would not see the change.

The additive migration [20261226110000_sync_mutable_pull_timestamps.sql](../supabase/migrations/20261226110000_sync_mutable_pull_timestamps.sql) adds `updated_at` to those tables, backfills existing rows from `created_at` (preserving the timestamp positions used by existing v2 cursors), sets defaults and not-null constraints, and installs update triggers. Composite tenant/timestamp/ID indexes support the new keyset scans. Backend pulls for those three datasets now page by `updated_at`; purchases remain keyed by immutable `created_at`.

**Evidence:** PGlite tests verify category edits, sale voids, and expense reversals advance `updated_at`; the frontend pull regression verifies the category name, void, and reversal fields are applied; and the `pullSession mutable record keysets` backend test executes a completed-cursor pull and asserts that categories, sales, and expenses filter/order by `updated_at` and return changed rows. That test uses a query-builder double, not a database-backed PostgREST integration.

## Failure and evidence matrix

| Failure or condition | Expected behavior | Executed evidence | Assessment |
|---|---|---|---|
| Invalid continuation cursor | Discard partial staging, retry once from a full pull, and do not retain the bad cursor | Frontend cursor-recovery regression | Fixed and covered |
| Pull fails before all pages complete | Do not apply a partial snapshot or advance the completed cursor | Cursor-recovery regression plus existing pagination/cursor tests | Covered at client-test level |
| Local expense reversal is not acknowledged yet | Keep the local reversal fields until its outbox mutation is resolved | Pending-reversal regression | Fixed and covered |
| Another device changes a category, voids a sale, or reverses an expense | Update timestamp makes the existing row eligible for the next incremental pull | PGlite trigger assertions, backend completed-cursor query regression, and frontend application regression | Covered at unit/query level; database-backed API and device checks remain open |
| Push commits on server but response is lost | Keep the local mutation pending, retry with the same idempotency key, and do not duplicate sale/payment/movement | `Scenario 3: Mid-Push Network Disconnect...` in [offline-online-sync-verification.test.ts](../frontend/src/features/sync/__tests__/offline-online-sync-verification.test.ts) | Simulated server behavior; not a live API/database test |
| A mutation in a batch fails while siblings are valid | Isolate the failed item without rolling back valid siblings | Existing PGlite `sync_apply_batch` suite | Covered by the full database suite |
| Two devices write at the same time and reconnect | Preserve the defined ledger/conflict invariants | Existing PGlite ordering tests apply device writes sequentially | **Not proven as true concurrency** |
| Browser process dies, storage is evicted, or device loses power | Pending work remains recoverable and the user sees an honest status | Not exercised on a physical or installed device in this investigation | **Open verification gate** |
| Migration is rolled out to a hosted database | Existing rows and cursors remain compatible; updates become pullable | Migration applied by local PGlite suite only | **Not deployed or verified in staging/production** |

## Verification run

- Frontend: 157 test files, 771 tests passed; `npm run typecheck` passed.
- Backend: 45 test files, 324 tests passed; `npm run typecheck` passed.
- Supabase/PGlite: 16 test files, 94 tests passed, including migration application and database regression tests.
- Focused sync frontend run: 16 tests passed.
- Focused PGlite run before the final index addition: 5 tests passed. The full PGlite run after that change applied the migration and passed all 94 tests.
- `git diff --check` reported no whitespace errors.

No staging/production deployment, real-network fault injection, Playwright session, installed-PWA run, or physical-device test was performed. The PGlite multi-device ordering tests are not simultaneous writes and must not be reported as such.

## Remaining work / release gates

1. Run the backend pull against a PostgREST-compatible test database: complete a cursor, mutate each of the three rows, and verify a subsequent pull returns each updated record.
2. Run an actual two-device/offline-concurrency test and assert sale, payment, stock movement, and outbox state on both clients and the server.
3. Verify the migration on a staging database using representative data volume and inspect query plans for the indexed keyset scans before production rollout.
4. Run installed-PWA and physical low-end Android checks for offline startup, process termination, reconnect, and queued mutation recovery.

Until those gates are executed, sync reliability is improved and locally tested, but not fully certified for production.

# POS Stock Validation Audit

## Result

The confirmed code-level POS defect was inconsistent validation of combined cart demand. The final sale path aggregated requested base units by product and checked that total inside the local database transaction, but some earlier cart checks evaluated each selling-unit line separately. A cart could therefore appear valid until checkout and then be rejected. This did not establish that the displayed stock figure itself was wrong.

The reported White Bread record was not available in this workspace, so its live business, branch, projection, and movement rows could not be inspected. White Bread cases below are seeded regression tests, not a claim about a production database.

This work serves TRUST promise 3, **Stock numbers are explainable**, and promise 2, **A sale will not duplicate**. Evidence is the shared ledger calculation, atomic local sale transaction, and the executed stock and sync tests listed below. Reliability work took precedence over unrelated POS features.

## Stock trace and branch/tenant scope

1. The [POS page](../frontend/src/app/(app)/pos/page.tsx) resolves `activeBranchId` and requests `getStockByProduct(activeBranchId)` for the displayed stock. It passes that same `activeBranchId` as the branch when completing a sale.
2. Displayed and final stock reads now share `calculateBranchStock()` in [stock.ts](../frontend/src/features/inventory/stock.ts). Both use tenant-filtered rows. The exact branch projection is the baseline when present, with only local movements still represented in active outbox states overlaid. If the branch projection is absent, the read falls back to that branch's ledger movements. A projection quantity of zero remains authoritative.
3. `getStockByProduct(activeBranchId)` returns the branch's product quantity; `getCurrentStock(productId, activeBranchId)` uses the same branch calculation. The regression suite checks that the two agree for existing, missing, and zero projections; pending sale and purchase movements; synchronized movements; multiple movements; and different branches and businesses.
4. Sync keeps accepted stock movements pending until the inventory pull confirms the matching business/product/branch projection. The local overlay is removed only as part of applying that projection. This avoids counting a local movement both in the new projection and as pending. The pull application is in [preload-session-data.ts](../frontend/src/features/sync/preload-session-data.ts).

No branch is selected when `activeBranchId` is absent; the POS blocks selling instead of borrowing stock from another branch. No browser-side production data was queried or changed.

## Root cause and corrections

### Affected functions and components

- [getStockByProduct(), getCurrentStock(), and calculateBranchStock()](../frontend/src/features/inventory/stock.ts)
- [resolveCartStockDemand(), aggregateCartBaseUnitDemand(), and getProductUnitConversionFactor()](../frontend/src/features/pos/cart-stock.ts)
- [BrowseStep](../frontend/src/features/pos/components/BrowseStep.tsx), [CartStep](../frontend/src/features/pos/components/CartStep.tsx), and [CheckoutContainer](../frontend/src/features/pos/components/CheckoutContainer.tsx)
- [Desktop POS cart and `activeBranchId` wiring](../frontend/src/app/(app)/pos/page.tsx)
- [completeSale()](../frontend/src/features/pos/complete-sale.ts)
- [Product form schema and fields](../frontend/src/features/inventory/product-schema.ts) and [ProductFormFields](../frontend/src/features/inventory/components/ProductFormFields.tsx)
- Backend sync request validation in [sync.service.ts](../backend/src/modules/sync/sync.service.ts); sale ledger writes in [20261102100000_sale_item_product_name_snapshot.sql](../supabase/migrations/20261102100000_sale_item_product_name_snapshot.sql)

### Combined demand was checked too late

The checkout transaction in `completeSale()` already summed `quantity × conversionFactor` by product before validating availability. `CartStep` and the desktop split cart did not consistently use that same aggregate, so separate lines for the same product could each pass against the same stock pool. Fresh-add actions also needed to use the same check as quantity steppers.

Added shared `resolveCartStockDemand()`, `aggregateCartBaseUnitDemand()`, and shortage helpers in `frontend/src/features/pos/cart-stock.ts`. Browse/fresh-add paths, mobile cart, desktop split cart, checkout navigation, and final sale validation now resolve current product settings and compare combined base-unit demand to stock. Payment navigation is blocked for unresolved stock, missing branch stock, invalid units, or a cart shortage. The final stock check remains inside the local write transaction, and the sale, movement rows, and outbox write remain atomic.

Shortage messages now distinguish zero stock from insufficient stock and show available versus combined requested base units where known. Loading, missing branch, missing stock record, and changed/invalid unit configuration have separate blocking states. The cart is not cleared when a sale fails.

### Prices and unit conversion are separate

`sellPrice` and `altUnitSellPrice` remain money fields; only `altUnitConversionFactor` determines base-unit consumption. A White Bread base-unit sale at a price of 60 therefore consumes one piece when its factor is 1. A configured alternate pack factor of 60 consumes 60 pieces, and the cart explains that base-unit requirement.

Cart drafts no longer control the final conversion factor: the current product unit configuration is resolved at add, validation, and completion time. Obsolete unit labels are rejected rather than silently sold at a stale factor. Because database stock movements are integer quantities and the sale-sync SQL rounds movement deltas, alternate factors are now constrained to positive whole base units at product form validation, POS resolution, final sale, and the backend sync boundary. Product sync also rejects ambiguous base/alternate labels that differ only by case. No existing product rows were rewritten.

### Server and offline behavior

The backend sync handler authorizes tenant/branch access and forwards sale mutations to the database RPC. The current sale RPC writes branch-scoped ledger deltas and is idempotent by sale identity, but does **not** make a server-side stock-availability rejection. This is consistent with the repository's offline delta-merge rule: concurrent offline sales are both recorded, and any negative balance remains visible rather than silently discarding a sale. This change does not add a competing server stock policy.

Inventory pull applies the returned stock projection and resolves the matching awaiting-confirmation outbox rows transactionally. The two-device frontend regression exercises convergence/retry ordering in a seeded simulation; the PGlite database sync suites exercise the actual migration-backed RPC behavior. Neither is a live Supabase deployment test.

## Regression coverage and executed results

- White Bread at stock 15: sell one piece at 60 and leave 14; sell all 15 and leave 0; reject 16 without partial local writes; reject a 60-piece pack against 15; detect 10 pieces plus one 10-piece pack as 20 requested; and keep price separate from quantity.
- Branch and ledger reads: displayed and final readers agree for seeded projections, pending/synchronized movements, multiple movements, branch isolation, tenant isolation, and absent/zero projections.
- Cart paths: combined-demand validation for fresh adds, steppers, cart checkout, and desktop split cart; invalid saved unit settings are blocked.
- Sync: whole-number factor requirements and duplicate-label checks are enforced at the backend boundary; offline/retry convergence is covered by the local simulation and database sync tests.
- Frontend full suite: **160 test files, 792 tests passed**.
- Backend sync service tests: **1 test file, 13 tests passed**.
- PGlite sync-apply and batch suites: **2 test files, 27 tests passed**.
- Frontend and backend TypeScript typechecks passed.
- ESLint on changed frontend files passed with no diagnostics.
- `git diff --check` passed.

## Remaining issues and limits

- The exact reported White Bread database row and deployed site were not accessible; production stock, business membership, and branch assignment remain unverified.
- Fractional alternate-unit factors are no longer accepted for new product sync or sale sync because the stock ledger is integer-based. Existing stored fractional configurations are not auto-modified; their alternate unit must be corrected before use.
- There is no live-server stock availability rejection for a stale offline cashier. By the locked offline ledger policy, concurrent offline sales are both honored and can produce negative stock. This is distinct from a false local POS rejection.
- The sync convergence test is a seeded two-device simulation, not an end-to-end run against a deployed Supabase/Vercel environment.

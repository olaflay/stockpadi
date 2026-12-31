import { db, type LocalInventoryStock } from "@/lib/db";
import { matchesActiveTenant, tenantArray } from "@/lib/local-tenant";
import type { StockMovement } from "@/types/stock-movement";

export type StockBranchScope = string | readonly string[] | null;

/**
 * Current stock is always computed from the ledger, never read from a
 * mutable field. See .agents/rules/offline-sync-and-ledger.md.
 */
export async function getCurrentStock(
  productId: string,
  branchId: string,
  preloadedPendingMovementIds?: Set<string>
): Promise<number> {
  const [movements, projections] = await Promise.all([
    tenantArray(db.stockMovements.where("productId").equals(productId)),
    db.tables.some((table) => table.name === "inventoryStock")
      ? tenantArray(db.inventoryStock.where("productId").equals(productId))
      : Promise.resolve([] as LocalInventoryStock[]),
  ]);
  const branchMovements = movements.filter((movement) => movement.branchId === branchId);
  const projection = projections.find((row) => row.branchId === branchId);
  const pendingMovementIds = projection
    ? preloadedPendingMovementIds ?? (await getPendingStockMovementIds())
    : new Set<string>();
  return calculateBranchStock(projection, branchMovements, pendingMovementIds);
}

export async function getStockByProduct(
  branchScope: StockBranchScope = null
): Promise<Map<string, number>> {
  const branchIds = Array.isArray(branchScope) ? [...new Set(branchScope)] : null;
  const branchId = typeof branchScope === "string" ? branchScope : null;
  const [movements, projections] = await Promise.all([
    readScopedRows<StockMovement>(db.stockMovements, branchId, branchIds),
    db.tables.some((table) => table.name === "inventoryStock")
      ? readScopedRows<LocalInventoryStock>(db.inventoryStock, branchId, branchIds)
      : Promise.resolve([] as LocalInventoryStock[]),
  ]);
  const pendingMovementIds = projections.length > 0
    ? await getPendingStockMovementIds()
    : new Set<string>();
  const movementsByBranch = new Map<string, StockMovement[]>();
  for (const movement of movements) {
    const key = stockBranchKey(movement.productId, movement.branchId);
    const group = movementsByBranch.get(key) ?? [];
    group.push(movement);
    movementsByBranch.set(key, group);
  }
  const projectionByBranch = new Map(
    projections.map((projection) => [
      stockBranchKey(projection.productId, projection.branchId),
      projection,
    ])
  );
  const branchKeys = new Set([...movementsByBranch.keys(), ...projectionByBranch.keys()]);
  const stockByProduct = new Map<string, number>();
  for (const key of branchKeys) {
    const [productId] = key.split("\u0000");
    const quantity = calculateBranchStock(
      projectionByBranch.get(key),
      movementsByBranch.get(key) ?? [],
      pendingMovementIds
    );
    stockByProduct.set(productId, (stockByProduct.get(productId) ?? 0) + quantity);
  }
  return stockByProduct;
}

function calculateBranchStock(
  projection: LocalInventoryStock | undefined,
  movements: StockMovement[],
  pendingMovementIds: Set<string>
): number {
  if (!projection) {
    return movements.reduce((total, movement) => total + movement.quantityDelta, 0);
  }
  return projection.quantity + movements
    .filter((movement) => pendingMovementIds.has(movement.clientId))
    .reduce((total, movement) => total + movement.quantityDelta, 0);
}

function stockBranchKey(productId: string, branchId: string): string {
  return `${productId}\u0000${branchId}`;
}

async function readScopedRows<T extends { branchId: string }>(
  table: { toArray: (...args: never[]) => PromiseLike<T[]>; where: (index: string) => { equals: (value: string) => { toArray: () => PromiseLike<T[]> } } },
  branchId: string | null,
  branchIds: string[] | null
): Promise<T[]> {
  if (branchId !== null) {
    return tenantArray(table.where("branchId").equals(branchId));
  }
  if (branchIds !== null) {
    const pages = await Promise.all(
      branchIds.map((id) => tenantArray(table.where("branchId").equals(id)))
    );
    return pages.flat();
  }
  return tenantArray(table);
}

export async function getPendingStockMovementIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  const rows = await db.outbox
    .where("status")
    .anyOf("pending", "syncing", "blocked", "failed", "conflict")
    .toArray();
  for (const row of rows.filter(matchesActiveTenant)) {
    if (!["pending", "syncing", "blocked", "failed", "conflict"].includes(row.status)) continue;
    if (row.type === "sale" || row.type === "purchase_receipt") {
      const items = (row.payload as { items?: Array<{ movementClientId?: unknown }> }).items;
      for (const item of items ?? []) if (typeof item.movementClientId === "string") ids.add(item.movementClientId);
    } else if (row.type === "stock_adjustment" || row.type === "stock_count_submission") {
      const payload = row.payload as { clientId?: unknown; id?: unknown };
      const id = payload.clientId ?? payload.id;
      if (typeof id === "string") ids.add(id);
    }
  }
  return ids;
}


import { db, type CustomerCreditMovement, withDatabaseClosedRecovery } from "@/lib/db";
import type { Sale, SaleItem, SalePayment } from "@/types/sale";
import type { StockMovement } from "@/types/stock-movement";
import type { Product } from "@/types/product";
import { getCurrentStock, getPendingStockMovementIds } from "@/features/inventory/stock";
import type { CurrentUser } from "@/features/auth/use-current-user";
import { enqueueOutboxWrite } from "@/features/sync/enqueue-outbox-write";
import { tenantGet, withLocalBusinessId } from "@/lib/local-tenant";
import { assertHighRiskWriteAllowed } from "@/features/sync/sync-safety";
import { assertCapability } from "@/features/auth/authorization";
import {
  aggregateCartBaseUnitDemand,
  getProductUnitConversionFactor,
} from "@/features/pos/cart-stock";

export interface CartLine {
  productId: string;
  /** Quantity in unitLabel terms (e.g. 2 cartons), not necessarily the product's base unit. */
  quantity: number;
  unitPrice: number;
  /** Optional discount applied directly to this line item. */
  discount?: number;
  /** The unit this line is sold by — product.unitLabel or product.altUnitLabel. */
  unitLabel: string;
  /** How many of the product's base unit one unitLabel unit represents; 1 for the base unit. */
  conversionFactor: number;
}

/**
 * Local-first write: the sale and its stock movements land in IndexedDB
 * immediately (optimistic, so the next sale can start right away), and a
 * single outbox entry queues the sale for the server-side merge. client_id
 * doubles as the sale id and the sync idempotency key. See
 * .agents/rules/offline-sync-and-ledger.md and
 * .agents/rules/coding-standards-and-api.md.
 */
export async function completeSale(params: {
  /** Optional caller-supplied idempotency key reused across retries of the same checkout attempt. */
  saleId?: string;
  branchId: string;
  customerId: string | null;
  payments: SalePayment[];
  lines: CartLine[];
  discount?: number;
  createdByUserId: string;
  actor: CurrentUser;
}): Promise<Sale> {
  assertCapability(params.actor, "POS_SELL");
  await assertHighRiskWriteAllowed("sale");
  const now = new Date().toISOString();
  const saleId = params.saleId ?? crypto.randomUUID();

  // Reject locally anything the server will reject on sync, so a sale is
  // never accepted on this device and then permanently failed in the outbox
  // ("accept locally, reject on sync" trap). Payments must be positive —
  // sale_payments enforces amount > 0 server-side — and no line may have a
  // zero/negative quantity or a negative unit price.
  if (params.payments.some((p) => !Number.isFinite(p.amount) || p.amount <= 0)) {
    throw new Error("Every payment line must have a positive amount.");
  }
  if (params.lines.some((l) => l.quantity <= 0 || !Number.isFinite(l.quantity))) {
    throw new Error("Every line needs a quantity greater than zero.");
  }
  if (params.lines.some((l) => l.unitPrice < 0 || !Number.isFinite(l.unitPrice))) {
    throw new Error("A line cannot have a negative price.");
  }
  if (params.lines.some((l) => l.discount !== undefined && (!Number.isFinite(l.discount) || l.discount < 0))) {
    throw new Error("A line discount cannot be negative.");
  }

  const orderDiscount = params.discount ?? 0;
  if (!Number.isFinite(orderDiscount) || orderDiscount < 0) {
    throw new Error("Sale discount cannot be negative.");
  }

  const productIds = Array.from(new Set(params.lines.map((l) => l.productId)));
  const productRecords = await db.products.bulkGet(productIds);
  const productMap = new Map<string, Product>();
  for (const prod of productRecords) {
    if (prod) productMap.set(prod.id, prod);
  }

  const effectiveLines = params.lines.map((line) => {
    const product = productMap.get(line.productId);
    const conversionFactor = product
      ? getProductUnitConversionFactor(product, line.unitLabel)
      : line.conversionFactor;
    if (conversionFactor === null) {
      throw new Error(
        `The "${line.unitLabel}" unit for this item has changed. Remove it and add the current unit again.`
      );
    }
    if (!Number.isInteger(conversionFactor) || conversionFactor <= 0) {
      throw new Error("Every sale unit must convert to a positive whole number of base units.");
    }
    return { ...line, conversionFactor };
  });

  const items: SaleItem[] = effectiveLines.map((line) => {
    const prod = productMap.get(line.productId);
    const baseCost = prod?.costPrice ?? 0;
    const factor = line.conversionFactor;
    const unitCost = baseCost > 0 ? Number((baseCost * factor).toFixed(2)) : null;
    const itemDiscount = line.discount && line.discount > 0 ? Number(line.discount.toFixed(2)) : 0;
    return {
      productId: line.productId,
      productNameSnapshot: prod?.name ?? null,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discount: itemDiscount,
      unitLabel: line.unitLabel,
      conversionFactor: line.conversionFactor,
      movementClientId: crypto.randomUUID(),
      unitCost,
      costBasis: unitCost !== null ? "snapshot" : null,
      productVersion: prod?.version ?? null,
      costFlags: [],
    };
  });

  // Requested base-unit quantity per product — aggregated up front since the
  // same product could appear on more than one cart line. The actual
  // availability check runs inside the write transaction below, so it's
  // atomic with the stock-movement writes rather than a separate read that
  // a concurrent sale in another tab could race past.
  const requestedBaseQtyByProduct = aggregateCartBaseUnitDemand(effectiveLines);

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const lineDiscountSum = items.reduce((sum, item) => sum + item.discount, 0);
  const totalDiscount = Math.max(orderDiscount, lineDiscountSum);

  if (totalDiscount > subtotal) {
    throw new Error("Discount cannot exceed the sale subtotal.");
  }

  const total = Number((subtotal - totalDiscount).toFixed(2));
  const totalPayments = params.payments.reduce((sum, p) => sum + p.amount, 0);
  if (Math.abs(totalPayments - total) > 0.01) {
    throw new Error("Payments don't add up to the total yet.");
  }

  const sale: Sale = {
    id: saleId,
    clientId: saleId,
    branchId: params.branchId,
    customerId: params.customerId,
    items,
    payments: params.payments,
    subtotal,
    discount: totalDiscount,
    total,
    createdAtLocal: now,
    createdAt: now,
    createdByUserId: params.createdByUserId,
    voidedAt: null,
  };

  // Stock always moves in the product's base unit, regardless of which unit
  // was sold — one stock pool underneath. See finding 1.1-D in
  // docs/RESEARCH-AND-PLAN.md.
  const movements: StockMovement[] = items.map((item) => ({
    id: crypto.randomUUID(),
    clientId: item.movementClientId,
    branchId: params.branchId,
    productId: item.productId,
    quantityDelta: -(item.quantity * item.conversionFactor),
    source: "sale",
    sourceReferenceId: saleId,
    reasonCode: null,
    createdAtLocal: now,
    createdAt: now,
    createdByUserId: params.createdByUserId,
  }));

  // A sale can be split across payment methods (finding 1.1-A in
  // docs/RESEARCH-AND-PLAN.md — the most-endorsed complaint found
  // researching this product). Only the credit-tagged portion is owed by
  // the customer, not the sale's full total. The balance is always computed
  // from customerCreditMovements, never a stored total, per
  // .agents/rules/offline-sync-and-ledger.md. Reuses the sale's own clientId
  // as the movement's clientId since there is exactly one of these per sale,
  // mirroring how the server derives it from the synced sale record.
  const creditAmount = params.payments
    .filter((payment) => payment.method === "credit")
    .reduce((sum, payment) => sum + payment.amount, 0);

  if (creditAmount > 0) assertCapability(params.actor, "USE_CUSTOMER_CREDIT");

  if (creditAmount > 0 && !params.customerId) {
    // Never let a credit-tagged amount become debt owed by nobody — the
    // exact bug this file was rewritten to close. The UI must enforce this
    // before calling completeSale; this is the backstop.
    throw new Error("A credit payment requires a customer to be recorded.");
  }

  const creditMovement: CustomerCreditMovement | null =
    creditAmount > 0 && params.customerId
      ? {
          id: crypto.randomUUID(),
          clientId: saleId,
          customerId: params.customerId,
          amountDelta: creditAmount,
          sourceReferenceId: saleId,
          createdAtLocal: now,
          createdByUserId: params.createdByUserId,
        }
      : null;

  const [tenantSale, tenantMovements, tenantCreditMovement] = await Promise.all([
    withLocalBusinessId(sale),
    Promise.all(movements.map((movement) => withLocalBusinessId(movement))),
    creditMovement ? withLocalBusinessId(creditMovement) : Promise.resolve(null),
  ]);

  await withDatabaseClosedRecovery(() => db.transaction(
    "rw",
    [db.sales, db.stockMovements, db.customerCreditMovements, db.outbox, db.products, db.inventoryStock],
    async () => {
      // A sale must never silently drive stock negative — see
      // .agents/rules/offline-sync-and-ledger.md. Checked inside this
      // transaction so it's atomic with the writes below.
      // Preload pending movement IDs once for all items to eliminate redundant outbox table scans.
      const pendingMovementIds = await getPendingStockMovementIds();
      for (const [productId, requested] of requestedBaseQtyByProduct) {
        const currentStock = await getCurrentStock(productId, params.branchId, pendingMovementIds);
        if (requested > currentStock) {
          const product = await tenantGet<Product>(db.products, productId);
          const name = product?.name ?? "This item";
          if (currentStock <= 0) {
            throw new Error(`Out of stock: "${name}" has 0 in stock.`);
          }
          throw new Error(
            `Not enough stock: "${name}" only has ${currentStock} available (${requested} requested).`
          );
        }
      }

      await db.sales.add(tenantSale);
      await db.stockMovements.bulkAdd(tenantMovements);
      if (tenantCreditMovement) {
        await db.customerCreditMovements.add(tenantCreditMovement);
      }
      await enqueueOutboxWrite(saleId, "sale", tenantSale, now);
    }
  ));

  return sale;
}

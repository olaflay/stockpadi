import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clearLocalBusinessId, setLocalBusinessId } from "@/lib/local-tenant";
import { completeSale } from "@/features/pos/complete-sale";
import { getCurrentStock, getStockByProduct } from "@/features/inventory/stock";
import type { CurrentUser } from "@/features/auth/use-current-user";
import type { Product } from "@/types/product";
import type { Sale } from "@/types/sale";

const BUSINESS_ID = "bread-two-device-business";
const BRANCH_ID = "bread-two-device-branch";
const PRODUCT_ID = "white-bread";
const OWNER: CurrentUser = {
  id: "owner",
  fullName: "Owner",
  role: "owner",
  accountType: "BUSINESS_OWNER",
  businessId: BUSINESS_ID,
  permissions: ["POS_SELL"],
};

const product: Product = {
  id: PRODUCT_ID,
  businessId: BUSINESS_ID,
  name: "White Bread",
  sku: "BREAD-01",
  barcode: null,
  categoryId: null,
  brandId: null,
  unitLabel: "piece",
  altUnitLabel: null,
  altUnitConversionFactor: null,
  altUnitSellPrice: null,
  costPrice: 30,
  sellPrice: 60,
  expiryTracking: "off",
  expiryDate: null,
  lowStockThreshold: null,
  version: 1,
  updatedAt: new Date().toISOString(),
};

describe("two-device offline stock convergence", () => {
  beforeEach(async () => {
    clearLocalBusinessId();
    await Promise.all([
      db.sales.clear(),
      db.products.clear(),
      db.inventoryStock.clear(),
      db.stockMovements.clear(),
      db.outbox.clear(),
    ]);
    await setLocalBusinessId(BUSINESS_ID);
  });

  it.each(["device-a-first", "device-b-first"] as const)(
    "converges a competing offline White Bread sale when sync order is %s",
    async (syncOrder) => {
      const openingMovement = {
        id: "opening-white-bread",
        clientId: "opening-white-bread",
        businessId: BUSINESS_ID,
        branchId: BRANCH_ID,
        productId: PRODUCT_ID,
        quantityDelta: 2,
        source: "initial_stock" as const,
        sourceReferenceId: null,
        reasonCode: null,
        createdAtLocal: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        createdByUserId: OWNER.id,
      };
      const projection = {
        id: `${BUSINESS_ID}:${PRODUCT_ID}:${BRANCH_ID}`,
        businessId: BUSINESS_ID,
        productId: PRODUCT_ID,
        branchId: BRANCH_ID,
        quantity: 2,
        updatedAt: new Date().toISOString(),
      };

      await db.products.put(product);
      await db.stockMovements.put(openingMovement);
      await db.inventoryStock.put(projection);

      const deviceA = await makeOfflineSale();

      // Device B starts from the same last-synced projection, not Device A's
      // local sale. This models two independent IndexedDB databases.
      await Promise.all([
        db.sales.clear(),
        db.stockMovements.clear(),
        db.outbox.clear(),
      ]);
      await db.stockMovements.put(openingMovement);
      await db.inventoryStock.put(projection);
      const deviceB = await makeOfflineSale();

      const orderedEvents = syncOrder === "device-a-first"
        ? [deviceA, deviceB]
        : [deviceB, deviceA];
      const acceptedSales = new Set<string>();
      const acceptedMovementIds = new Set<string>();
      let serverQuantity = 2;
      const applyServerEvent = (sale: Sale) => {
        if (acceptedSales.has(sale.clientId)) return;
        acceptedSales.add(sale.clientId);
        for (const item of sale.items) {
          if (acceptedMovementIds.has(item.movementClientId)) continue;
          acceptedMovementIds.add(item.movementClientId);
          serverQuantity -= item.quantity * item.conversionFactor;
        }
      };

      applyServerEvent(orderedEvents[0]);
      applyServerEvent(orderedEvents[0]);
      applyServerEvent(orderedEvents[1]);

      expect(acceptedSales.size).toBe(2);
      expect(acceptedMovementIds.size).toBe(2);
      expect(serverQuantity).toBe(0);

      // Device B's authoritative inventory pull replaces its projection and
      // retires the acknowledged local event in the same convergence step.
      await db.inventoryStock.put({ ...projection, quantity: serverQuantity });
      await db.outbox.clear();
      expect(await getCurrentStock(PRODUCT_ID, BRANCH_ID)).toBe(0);
      expect((await getStockByProduct(BRANCH_ID)).get(PRODUCT_ID)).toBe(0);
      await expect(makeOfflineSale()).rejects.toThrow('Out of stock: "White Bread" has 0 in stock.');
      expect(await db.sales.count()).toBe(1);
    }
  );
});

async function makeOfflineSale(): Promise<Sale> {
  return completeSale({
    branchId: BRANCH_ID,
    customerId: null,
    payments: [{ method: "cash", amount: 60 }],
    lines: [{
      productId: PRODUCT_ID,
      quantity: 1,
      unitPrice: 60,
      unitLabel: "piece",
      conversionFactor: 1,
    }],
    createdByUserId: OWNER.id,
    actor: OWNER,
  });
}

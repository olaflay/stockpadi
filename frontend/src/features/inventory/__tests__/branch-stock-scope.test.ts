import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getStockByProduct } from "@/features/inventory/product-insights";
import { getCurrentStock } from "@/features/inventory/stock";
import { clearLocalBusinessId, setLocalBusinessId } from "@/lib/local-tenant";

describe("branch-scoped stock projections", () => {
  beforeEach(async () => {
    clearLocalBusinessId();
    await db.products.clear();
    await db.inventoryStock.clear();
    await db.stockMovements.clear();
    await db.outbox.clear();
    await setLocalBusinessId("test-business");
    await db.products.put({
      id: "product-coke",
      businessId: "test-business",
      sku: "COKE",
      barcode: null,
      name: "Coke 50cl",
      categoryId: null,
      brandId: null,
      unitLabel: "piece",
      altUnitLabel: null,
      altUnitConversionFactor: null,
      altUnitSellPrice: null,
      costPrice: 300,
      sellPrice: 500,
      expiryTracking: "off",
      expiryDate: null,
      lowStockThreshold: null,
      version: 1,
      updatedAt: new Date().toISOString(),
    });
    await db.inventoryStock.bulkPut([
      { id: "test-business:product-coke:branch-ikeja", businessId: "test-business", productId: "product-coke", branchId: "branch-ikeja", quantity: 20, updatedAt: new Date().toISOString() },
      { id: "test-business:product-coke:branch-lekki", businessId: "test-business", productId: "product-coke", branchId: "branch-lekki", quantity: 0, updatedAt: new Date().toISOString() },
    ]);
  });

  afterEach(() => clearLocalBusinessId());

  it("keeps catalogue identity business-wide while scoping displayed stock", async () => {
    expect(await getStockByProduct(["branch-ikeja"])).toEqual(new Map([["product-coke", 20]]));
    expect(await getStockByProduct(["branch-lekki"])).toEqual(new Map([["product-coke", 0]]));
    expect(await getStockByProduct(null)).toEqual(new Map([["product-coke", 20]]));
  });

  it("falls back to the exact branch ledger only when that branch projection is missing", async () => {
    await db.inventoryStock.delete("test-business:product-coke:branch-ikeja");
    await db.stockMovements.put({
      id: "opening-coke-ikeja",
      clientId: "opening-coke-ikeja",
      businessId: "test-business",
      branchId: "branch-ikeja",
      productId: "product-coke",
      quantityDelta: 20,
      source: "initial_stock",
      sourceReferenceId: null,
      reasonCode: null,
      createdAtLocal: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      createdByUserId: "owner",
    });

    expect(await getStockByProduct("branch-ikeja")).toEqual(new Map([["product-coke", 20]]));
    expect(await getStockByProduct("branch-lekki")).toEqual(new Map([["product-coke", 0]]));
    expect(await getCurrentStock("product-coke", "branch-ikeja")).toBe(20);
    expect(await getCurrentStock("product-coke", "branch-lekki")).toBe(0);
  });

  it("keeps the single-product and product-map reads identical across pending and confirmed movements", async () => {
    const now = new Date().toISOString();
    await db.inventoryStock.put({
      id: "test-business:product-coke:branch-ikeja",
      businessId: "test-business",
      productId: "product-coke",
      branchId: "branch-ikeja",
      quantity: 15,
      updatedAt: now,
    });
    await db.stockMovements.bulkPut([
      {
        id: "pending-sale-movement",
        clientId: "pending-sale-movement",
        businessId: "test-business",
        branchId: "branch-ikeja",
        productId: "product-coke",
        quantityDelta: -2,
        source: "sale",
        sourceReferenceId: "pending-sale",
        reasonCode: null,
        createdAtLocal: now,
        createdAt: now,
        createdByUserId: "owner",
      },
      {
        id: "confirmed-sale-movement",
        clientId: "confirmed-sale-movement",
        businessId: "test-business",
        branchId: "branch-ikeja",
        productId: "product-coke",
        quantityDelta: -1,
        source: "sale",
        sourceReferenceId: "confirmed-sale",
        reasonCode: null,
        createdAtLocal: now,
        createdAt: now,
        createdByUserId: "owner",
      },
      {
        id: "pending-purchase-movement",
        clientId: "pending-purchase-movement",
        businessId: "test-business",
        branchId: "branch-ikeja",
        productId: "product-coke",
        quantityDelta: 4,
        source: "purchase_receipt",
        sourceReferenceId: "pending-purchase",
        reasonCode: null,
        createdAtLocal: now,
        createdAt: now,
        createdByUserId: "owner",
      },
    ]);
    await db.outbox.bulkPut([
      {
        clientId: "pending-sale",
        businessId: "test-business",
        type: "sale",
        payload: { items: [{ movementClientId: "pending-sale-movement" }] },
        createdAtLocal: now,
        status: "pending",
        attemptCount: 0,
        lastError: null,
      },
      {
        clientId: "pending-purchase",
        businessId: "test-business",
        type: "purchase_receipt",
        payload: { items: [{ movementClientId: "pending-purchase-movement" }] },
        createdAtLocal: now,
        status: "pending",
        attemptCount: 0,
        lastError: null,
      },
    ]);

    const branchStock = await getStockByProduct("branch-ikeja");
    const singleStock = await getCurrentStock("product-coke", "branch-ikeja");
    expect(branchStock.get("product-coke")).toBe(17);
    expect(singleStock).toBe(branchStock.get("product-coke"));
    expect(await getCurrentStock("product-coke", "branch-lekki")).toBe(0);
  });

  it("uses an authoritative zero projection and isolates another business", async () => {
    await db.inventoryStock.put({
      id: "test-business:product-coke:branch-zero",
      businessId: "test-business",
      productId: "product-coke",
      branchId: "branch-zero",
      quantity: 0,
      updatedAt: new Date().toISOString(),
    });
    await db.stockMovements.bulkPut([
      {
        id: "zero-branch-old-ledger",
        clientId: "zero-branch-old-ledger",
        businessId: "test-business",
        branchId: "branch-zero",
        productId: "product-coke",
        quantityDelta: 15,
        source: "initial_stock",
        sourceReferenceId: null,
        reasonCode: null,
        createdAtLocal: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        createdByUserId: "owner",
      },
      {
        id: "other-business-movement",
        clientId: "other-business-movement",
        businessId: "business-other",
        branchId: "branch-ikeja",
        productId: "product-coke",
        quantityDelta: 100,
        source: "initial_stock",
        sourceReferenceId: null,
        reasonCode: null,
        createdAtLocal: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        createdByUserId: "other-owner",
      },
    ]);
    await db.inventoryStock.put({
      id: "business-other:product-coke:branch-ikeja",
      businessId: "business-other",
      productId: "product-coke",
      branchId: "branch-ikeja",
      quantity: 100,
      updatedAt: new Date().toISOString(),
    });

    expect(await getCurrentStock("product-coke", "branch-zero")).toBe(0);
    expect(await getStockByProduct("branch-ikeja")).toEqual(new Map([["product-coke", 20]]));
  });

  it("does not count a successfully synced ledger movement on top of its projection", async () => {
    await db.inventoryStock.update("test-business:product-coke:branch-ikeja", {
      quantity: 14,
    });
    await db.stockMovements.put({
      id: "synced-sale-movement",
      clientId: "synced-sale-movement",
      businessId: "test-business",
      branchId: "branch-ikeja",
      productId: "product-coke",
      quantityDelta: -1,
      source: "sale",
      sourceReferenceId: "synced-sale",
      reasonCode: null,
      createdAtLocal: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      createdByUserId: "owner",
    });

    expect(await getStockByProduct("branch-ikeja")).toEqual(new Map([["product-coke", 14]]));
    expect(await getCurrentStock("product-coke", "branch-ikeja")).toBe(14);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db, BUSINESS_PROFILE_SINGLETON_ID } from "@/lib/db";
import { cacheServerBusinessProfile, getActiveBusinessProfile } from "@/lib/local-business-profile";
import { clearLocalBusinessId, clearLegacyTenantCleanMarker, setLocalBusinessId, tenantArray } from "@/lib/local-tenant";

describe("local tenant isolation", () => {
  beforeEach(async () => {
    clearLocalBusinessId();
    await db.products.clear();
    await db.businessProfile.clear();
    await db.session.clear();
    await db.businessProfile.put({ id: BUSINESS_PROFILE_SINGLETON_ID, businessId: "business-a", name: "A", businessTypeId: "general_retail", currency: "NGN" });
  });

  afterEach(() => clearLocalBusinessId());

  it("never relabels a previous store and restores each verified profile on a shared phone", async () => {
    expect(await getActiveBusinessProfile()).toBeNull();
    await setLocalBusinessId("business-b");
    expect(await getActiveBusinessProfile()).toBeNull();
    expect(await cacheServerBusinessProfile("business-b", { id: "business-a", name: "Store A" })).toBe(false);
    expect(await cacheServerBusinessProfile("business-b", { id: "business-b", name: "Store B" })).toBe(true);
    await db.businessProfile.update("business-b", { whatsappNumber: "+2348000000000" });

    await setLocalBusinessId("business-a");
    expect(await getActiveBusinessProfile()).toBeNull();
    await cacheServerBusinessProfile("business-a", { id: "business-a", name: "Store A" });
    expect(await getActiveBusinessProfile()).toMatchObject({ name: "Store A" });
    expect((await getActiveBusinessProfile())?.whatsappNumber).toBeUndefined();
    expect(await db.businessProfile.get(BUSINESS_PROFILE_SINGLETON_ID)).toMatchObject({ businessId: "business-a" });

    await setLocalBusinessId("business-b");
    await cacheServerBusinessProfile("business-b", { id: "business-b", name: "Store B updated" });
    expect(await getActiveBusinessProfile()).toMatchObject({ name: "Store B updated", whatsappNumber: "+2348000000000" });
  });

  it("keeps Business A and Business B local records separate in one browser database", async () => {
    await db.products.bulkPut([
      { id: "a-product", businessId: "business-a", sku: "A", barcode: null, name: "A product", categoryId: null, brandId: null, unitLabel: "piece", altUnitLabel: null, altUnitConversionFactor: null, altUnitSellPrice: null, costPrice: 1, sellPrice: 2, expiryTracking: "off", expiryDate: null, lowStockThreshold: null, version: 1, updatedAt: new Date().toISOString() },
      { id: "b-product", businessId: "business-b", sku: "B", barcode: null, name: "B product", categoryId: null, brandId: null, unitLabel: "piece", altUnitLabel: null, altUnitConversionFactor: null, altUnitSellPrice: null, costPrice: 1, sellPrice: 2, expiryTracking: "off", expiryDate: null, lowStockThreshold: null, version: 1, updatedAt: new Date().toISOString() },
    ]);

    await setLocalBusinessId("business-a");
    expect((await tenantArray(db.products)).map((product) => product.id)).toEqual(["a-product"]);

    await setLocalBusinessId("business-b");
    expect((await tenantArray(db.products)).map((product) => product.id)).toEqual(["b-product"]);
    expect(await db.products.count()).toBe(2);
  });

  it("quarantines legacy unscoped rows via the two-phase tenant check without dropping scoped data", async () => {
    await db.syncQuarantine.clear();
    await clearLegacyTenantCleanMarker();
    await db.products.put({
      id: "legacy-orphan",
      sku: "LEGACY",
      barcode: null,
      name: "Legacy Orphan",
      categoryId: null,
      brandId: null,
      unitLabel: "piece",
      altUnitLabel: null,
      altUnitConversionFactor: null,
      altUnitSellPrice: null,
      costPrice: 1,
      sellPrice: 2,
      expiryTracking: "off",
      expiryDate: null,
      lowStockThreshold: null,
      version: 1,
      updatedAt: new Date().toISOString(),
    });

    await setLocalBusinessId("business-a");

    expect(await db.products.get("legacy-orphan")).toBeUndefined();
    const quarantined = await db.syncQuarantine.get("legacy-products-legacy-orphan");
    expect(quarantined).toMatchObject({
      businessId: "business-a",
      entity: "products",
      entityId: "legacy-orphan",
      reason: "missing_business_id_ambiguous_legacy_record",
    });
  });
});

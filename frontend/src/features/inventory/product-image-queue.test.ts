import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { serverPut, serverDelete, activeBusiness } = vi.hoisted(() => ({
  serverPut: vi.fn(),
  serverDelete: vi.fn(),
  activeBusiness: { id: "test-business" as string | undefined },
}));

vi.mock("@/platform/api/backend-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/platform/api/backend-client")>();
  return { ...actual, serverPut, serverDelete };
});
vi.mock("@/lib/local-tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/local-tenant")>();
  return { ...actual, getLocalBusinessId: vi.fn(() => Promise.resolve(activeBusiness.id)), getCachedLocalBusinessId: vi.fn(() => activeBusiness.id) };
});

import { db } from "@/lib/db";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { flushProductImageQueue } from "./product-image-queue";

describe("product image offline queue", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    Object.defineProperty(globalThis.navigator, "onLine", { configurable: true, value: true });
    activeBusiness.id = "test-business";
    await setLocalBusinessId("test-business");
    await db.productImages.clear();
    await db.products.clear();
    await db.products.put({ id: "p1", businessId: "biz-a", sku: "", barcode: null, name: "Coffee", categoryId: null, brandId: null, sellPrice: 10, costPrice: 5, lowStockThreshold: 1, unitLabel: "piece", altUnitLabel: null, altUnitConversionFactor: null, altUnitSellPrice: null, expiryTracking: "off", expiryDate: null, archived: false, imageUrl: null, imagePending: true, version: 1, updatedAt: new Date().toISOString() });
  });

  afterEach(async () => {
    await db.productImages.clear();
    await db.products.clear();
  });

  it("uploads queued photos and stores only image metadata on the product", async () => {
    const blob = new Blob(["webp-bytes"], { type: "image/webp" });
    await db.productImages.put({ productId: "p1", businessId: "test-business", blob, mimeType: "image/webp", imagePath: null, imageUrl: null, status: "pending", updatedAt: "2026-12-21T12:00:00.000Z", lastError: null });
    activeBusiness.id = "test-business";
    serverPut.mockResolvedValue({ imagePath: "biz-a/p1/photo.webp", imageUrl: "https://signed.example/photo" });

    await flushProductImageQueue();
    expect(await db.productImages.toArray()).toHaveLength(1);

    expect(serverPut).toHaveBeenCalledWith("/api/products/p1/image", expect.objectContaining({ mimeType: "image/webp", base64: expect.any(String) }), { timeoutMs: 30_000 });
    expect(await db.productImages.get("p1")).toMatchObject({ status: "synced", imagePath: "biz-a/p1/photo.webp" });
    expect(await db.products.get("p1")).toMatchObject({ imagePath: "biz-a/p1/photo.webp", imagePending: false });
    expect(await db.products.get("p1")).not.toHaveProperty("blob");
  });

  it("keeps queued photos isolated to the currently active business", async () => {
    await db.productImages.put({ productId: "p1", businessId: "biz-b", blob: new Blob(["x"]), mimeType: "image/webp", imagePath: null, imageUrl: null, status: "pending", updatedAt: "2026-12-21T12:00:00.000Z", lastError: null });
    activeBusiness.id = "biz-a";
    await flushProductImageQueue();
    expect(serverPut).not.toHaveBeenCalled();
  });

  it("removes a queued remote photo when requested", async () => {
    await db.productImages.put({ productId: "p1", businessId: "test-business", blob: null, mimeType: null, imagePath: null, imageUrl: null, status: "remove-pending", updatedAt: "2026-12-21T12:00:00.000Z", lastError: null });
    activeBusiness.id = "test-business";
    await db.products.update("p1", { imagePending: true });
    serverDelete.mockResolvedValue(undefined);
    await flushProductImageQueue();
    expect(serverDelete).toHaveBeenCalledWith("/api/products/p1/image");
    expect(await db.productImages.get("p1")).toBeUndefined();
    expect(await db.products.get("p1")).toMatchObject({ imagePath: null, imagePending: false });
  });
});

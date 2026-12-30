// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { setLocalBusinessId } from "@/lib/local-tenant";
import type { Product } from "@/types/product";

const mockPull = vi.hoisted(() => ({
  response: null as unknown,
}));

vi.mock("@/platform/api/backend-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/platform/api/backend-client")>();
  return {
    ...actual,
    serverGet: vi.fn(async () => mockPull.response),
  };
});

import { preloadSessionData } from "../preload-session-data";

describe("product image preservation during sync pull", () => {
  beforeEach(async () => {
    await db.products.clear();
    await db.syncPullState.clear();
    await db.syncDiagnostics.clear();
    await setLocalBusinessId("biz-img");
  });

  it("preserves existing local imageUrl when pull omits signed image_url for the same image_path", async () => {
    const prod: Product = {
      id: "prod-img-1",
      businessId: "biz-img",
      name: "Milo Tin",
      sku: "MILO-1",
      barcode: null,
      categoryId: null,
      brandId: null,
      costPrice: 1200,
      sellPrice: 1500,
      lowStockThreshold: 5,
      unitLabel: "tin",
      altUnitLabel: null,
      altUnitConversionFactor: null,
      altUnitSellPrice: null,
      expiryTracking: "off",
      expiryDate: null,
      imagePath: "biz-img/prod-img-1/photo.webp",
      imageUrl: "https://cdn.example/signed-photo-v1",
      imagePending: false,
      version: 2,
      updatedAt: "2026-12-30T10:00:00.000Z",
    };
    await db.products.put(prod);

    mockPull.response = {
      ok: true,
      businessId: "biz-img",
      serverTime: "2026-12-30T11:00:00.000Z",
      cursor: "cursor-2",
      nextCursor: null,
      hasMore: false,
      entities: [
        {
          entity: "products",
          success: true,
          lastSuccessfulPullAt: "2026-12-30T11:00:00.000Z",
          error: null,
          records: [
            {
              id: "prod-img-1",
              business_id: "biz-img",
              name: "Milo Tin Updated",
              sku: "MILO-1",
              barcode: null,
              category_id: null,
              brand_id: null,
              unit_label: "tin",
              alt_unit_label: null,
              alt_unit_conversion_factor: null,
              alt_unit_sell_price: null,
              cost_price: 1200,
              sell_price: 1600,
              low_stock_threshold: 5,
              expiry_tracking: "off",
              expiry_date: null,
              archived: false,
              image_path: "biz-img/prod-img-1/photo.webp",
              version: 3,
              updated_at: "2026-12-30T10:55:00.000Z",
            },
          ],
        },
      ],
    };

    const result = await preloadSessionData(true, "manual");
    expect(result.fullySynced).toBe(true);
    const saved = await db.products.get("prod-img-1");
    expect(saved?.name).toBe("Milo Tin Updated");
    expect(saved?.imagePath).toBe("biz-img/prod-img-1/photo.webp");
    expect(saved?.imageUrl).toBe("https://cdn.example/signed-photo-v1");
  });
});

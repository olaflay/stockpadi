import { describe, expect, it } from "vitest";
import {
  getCartStockShortages,
  resolveCartStockDemand,
} from "@/features/pos/cart-stock";
import type { CartLine } from "@/features/pos/complete-sale";
import type { Product } from "@/types/product";

const whiteBread: Product = {
  id: "white-bread",
  businessId: "business-1",
  name: "White Bread",
  sku: "BREAD-01",
  barcode: null,
  categoryId: null,
  brandId: null,
  unitLabel: "piece",
  altUnitLabel: "small pack",
  altUnitConversionFactor: 10,
  altUnitSellPrice: 500,
  costPrice: 30,
  sellPrice: 60,
  expiryTracking: "off",
  expiryDate: null,
  lowStockThreshold: null,
  version: 1,
  updatedAt: new Date().toISOString(),
};

function cartLine(overrides: Partial<CartLine> = {}): CartLine {
  return {
    productId: whiteBread.id,
    quantity: 1,
    unitPrice: 60,
    unitLabel: "piece",
    conversionFactor: 1,
    ...overrides,
  };
}

describe("POS cart base-unit stock demand", () => {
  it("counts White Bread's 60 price as money and consumes one base unit", () => {
    const demand = resolveCartStockDemand(
      [cartLine({ unitPrice: 60 })],
      [whiteBread]
    );

    expect(demand.requestedByProduct.get(whiteBread.id)).toBe(1);
    expect(demand.effectiveLines[0].unitPrice).toBe(60);
    expect(demand.effectiveLines[0].conversionFactor).toBe(1);
  });

  it("aggregates base and alternate selling units against one shared stock pool", () => {
    const demand = resolveCartStockDemand(
      [
        cartLine({ quantity: 10 }),
        cartLine({
          quantity: 1,
          unitPrice: 500,
          unitLabel: "small pack",
          conversionFactor: 60,
        }),
      ],
      [whiteBread]
    );

    expect(demand.requestedByProduct.get(whiteBread.id)).toBe(20);
    expect(demand.effectiveLines[1].conversionFactor).toBe(10);
    expect(getCartStockShortages(demand.requestedByProduct, { [whiteBread.id]: 15 })).toEqual([
      { productId: whiteBread.id, available: 15, requested: 20 },
    ]);
  });

  it("uses the configured alternate factor of 60 pieces and rejects obsolete units", () => {
    const packOf60 = { ...whiteBread, altUnitLabel: "pack", altUnitConversionFactor: 60 };
    const demand = resolveCartStockDemand(
      [cartLine({ unitLabel: "pack", unitPrice: 2500, conversionFactor: 1 })],
      [packOf60]
    );
    const obsolete = resolveCartStockDemand(
      [cartLine({ unitLabel: "carton", conversionFactor: 12 })],
      [packOf60]
    );

    expect(demand.requestedByProduct.get(whiteBread.id)).toBe(60);
    expect(obsolete.invalidUnitLines).toHaveLength(1);
  });

  it("rejects stale fractional alternate-unit factors that the integer stock ledger cannot represent", () => {
    const fractionalProduct = {
      ...whiteBread,
      altUnitLabel: "half pack",
      altUnitConversionFactor: 0.5,
    };
    const demand = resolveCartStockDemand(
      [cartLine({ unitLabel: "half pack", conversionFactor: 0.5 })],
      [fractionalProduct]
    );

    expect(demand.invalidUnitLines).toHaveLength(1);
    expect(demand.requestedByProduct.size).toBe(0);
  });

  it("rejects colliding base and alternate unit labels instead of merging their cart lines", () => {
    const collidedProduct = {
      ...whiteBread,
      unitLabel: "piece",
      altUnitLabel: "Piece",
      altUnitConversionFactor: 10,
    };
    const demand = resolveCartStockDemand(
      [cartLine({ unitLabel: "piece" })],
      [collidedProduct]
    );

    expect(demand.invalidUnitLines).toHaveLength(1);
    expect(demand.requestedByProduct.size).toBe(0);
  });
});

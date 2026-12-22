// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getParkedSales,
  parkSale,
  resumeParkedSale,
  deleteParkedSale,
} from "@/features/pos/parked-sales";

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("parked-sales", () => {
  it("starts empty", () => {
    expect(getParkedSales()).toEqual([]);
  });

  it("holds an active cart with items and discount", () => {
    const lines = [
      { productId: "p1", quantity: 2, unitPrice: 100, unitLabel: "piece", conversionFactor: 1 },
    ];
    const parked = parkSale({ lines, discount: 50, label: "Table 4" });

    expect(parked.id).toBeDefined();
    expect(parked.label).toBe("Table 4");
    expect(parked.discount).toBe(50);
    expect(parked.lines).toEqual(lines);

    const all = getParkedSales();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(parked.id);
  });

  it("rejects holding an empty cart", () => {
    expect(() => parkSale({ lines: [] })).toThrow("Cannot hold an empty cart.");
  });

  it("enforces at most one held sale per cashier till", () => {
    const lines1 = [{ productId: "p1", quantity: 1, unitPrice: 100, unitLabel: "piece", conversionFactor: 1 }];
    const lines2 = [{ productId: "p2", quantity: 3, unitPrice: 200, unitLabel: "piece", conversionFactor: 1 }];

    const s1 = parkSale({ businessId: "business-a", userId: "cashier-1", lines: lines1, label: "Customer 1" });
    expect(() =>
      parkSale({ businessId: "business-a", userId: "cashier-1", lines: lines2, label: "Customer 2" })
    ).toThrow("already have 1 held sale");

    expect(getParkedSales("business-a", "cashier-1")).toHaveLength(1);
    const resumed = resumeParkedSale(s1.id, "business-a", "cashier-1");
    expect(resumed?.id).toBe(s1.id);
    expect(getParkedSales("business-a", "cashier-1")).toHaveLength(0);

    const s2 = parkSale({ businessId: "business-a", userId: "cashier-1", lines: lines2, label: "Customer 2" });
    expect(getParkedSales("business-a", "cashier-1")[0]?.id).toBe(s2.id);
  });

  it("throws when localStorage fails so the caller keeps the active cart", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const lines = [{ productId: "p1", quantity: 1, unitPrice: 100, unitLabel: "piece", conversionFactor: 1 }];
    expect(() => parkSale({ businessId: "business-a", userId: "cashier-1", lines })).toThrow("still in the cart");
  });

  it("deletes a held sale", () => {
    const lines = [{ productId: "p1", quantity: 1, unitPrice: 100, unitLabel: "piece", conversionFactor: 1 }];
    const s1 = parkSale({ lines });

    expect(getParkedSales()).toHaveLength(1);
    deleteParkedSale(s1.id);
    expect(getParkedSales()).toHaveLength(0);
  });

  it("keeps held sales isolated by business and cashier", () => {
    parkSale({ businessId: "business-a", userId: "cashier-1", lines: [{ productId: "a1", quantity: 1, unitPrice: 100, unitLabel: "piece", conversionFactor: 1 }] });
    parkSale({ businessId: "business-a", userId: "cashier-2", lines: [{ productId: "a2", quantity: 1, unitPrice: 150, unitLabel: "piece", conversionFactor: 1 }] });
    parkSale({ businessId: "business-b", userId: "cashier-1", lines: [{ productId: "b1", quantity: 1, unitPrice: 200, unitLabel: "piece", conversionFactor: 1 }] });

    expect(getParkedSales("business-a", "cashier-1").map((sale) => sale.lines[0]?.productId)).toEqual(["a1"]);
    expect(getParkedSales("business-a", "cashier-2").map((sale) => sale.lines[0]?.productId)).toEqual(["a2"]);
    expect(getParkedSales("business-b", "cashier-1").map((sale) => sale.lines[0]?.productId)).toEqual(["b1"]);
    expect(resumeParkedSale(getParkedSales("business-a", "cashier-1")[0]!.id, "business-a", "cashier-1")?.businessId).toBe("business-a");
    expect(getParkedSales("business-a", "cashier-2")).toHaveLength(1);
    expect(getParkedSales("business-b", "cashier-1")).toHaveLength(1);
  });
});

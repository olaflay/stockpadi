import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clearLocalBusinessId, setLocalBusinessId } from "@/lib/local-tenant";
import { completeSale, type CartLine } from "@/features/pos/complete-sale";
import { getCurrentStock } from "@/features/inventory/stock";
import { getCustomerCreditBalance } from "@/features/customers/credit";
import type { CurrentUser } from "@/features/auth/use-current-user";
import type { Sale, SalePayment } from "@/types/sale";

/**
 * completeSale is the highest-stakes write path in the app: it's the only
 * function that writes a sale, its stock movements, and its credit
 * movement in one transaction. See .agents/rules/offline-sync-and-ledger.md
 * and .agents/rules/payment-and-pci-scope.md.
 */

const BRANCH_ID = "branch-1";
const PRODUCT_ID = "product-1";
const CASHIER: CurrentUser = {
  id: "user-cashier",
  fullName: "Cashier",
  role: "cashier",
  accountType: "WORKER",
  permissions: ["POS_SELL", "USE_CUSTOMER_CREDIT"],
};
const INVENTORY_STAFF: CurrentUser = {
  id: "user-inv",
  fullName: "Inventory",
  role: "inventory_staff",
  accountType: "WORKER",
  permissions: ["ADJUST_STOCK"],
};

function line(overrides: Partial<CartLine> = {}): CartLine {
  return {
    productId: PRODUCT_ID,
    quantity: 2,
    unitPrice: 500,
    unitLabel: "piece",
    conversionFactor: 1,
    ...overrides,
  };
}

describe("completeSale", () => {
  beforeEach(async () => {
    clearLocalBusinessId();
    await db.sales.clear();
    await db.products.clear();
    await db.inventoryStock.clear();
    await db.stockMovements.clear();
    await db.customerCreditMovements.clear();
    await db.outbox.clear();
    await setLocalBusinessId("test-business");

    // Seed initial stock (100 units) to prevent negative stock errors on checkout
    await db.stockMovements.add({
      id: crypto.randomUUID(),
      clientId: crypto.randomUUID(),
      businessId: "test-business",
      branchId: BRANCH_ID,
      productId: PRODUCT_ID,
      quantityDelta: 100,
      source: "purchase_receipt",
      sourceReferenceId: "seed",
      reasonCode: null,
      createdAtLocal: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      createdByUserId: "admin",
    });
  });

  const WHITE_BREAD_ID = "white-bread";

  async function seedWhiteBread(
    branchStock: Array<{ branchId: string; quantity: number }>,
    alternate?: { label: string; factor: number; price: number }
  ): Promise<void> {
    await db.products.put({
        id: WHITE_BREAD_ID,
        businessId: "test-business",
        sku: "BREAD-01",
        barcode: null,
        name: "White Bread",
        categoryId: null,
        brandId: null,
        unitLabel: "piece",
        altUnitLabel: alternate?.label ?? null,
        altUnitConversionFactor: alternate?.factor ?? null,
        altUnitSellPrice: alternate?.price ?? null,
        costPrice: 30,
        sellPrice: 60,
        expiryTracking: "off",
        expiryDate: null,
        lowStockThreshold: null,
        version: 1,
        updatedAt: new Date().toISOString(),
    });
    for (const { branchId, quantity } of branchStock) {
      const clientId = `opening-${branchId}`;
      await db.stockMovements.put({
          id: clientId,
          clientId,
          businessId: "test-business",
          branchId,
          productId: WHITE_BREAD_ID,
          quantityDelta: quantity,
          source: "initial_stock",
          sourceReferenceId: null,
          reasonCode: null,
          createdAtLocal: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          createdByUserId: "owner",
      });
      await db.inventoryStock.put({
          id: `test-business:${WHITE_BREAD_ID}:${branchId}`,
          businessId: "test-business",
          productId: WHITE_BREAD_ID,
          branchId,
          quantity,
          updatedAt: new Date().toISOString(),
      });
    }
  }

  describe("White Bread stock-validation regression", () => {
      beforeEach(async () => {
        await db.sales.clear();
        await db.products.clear();
        await db.inventoryStock.clear();
        await db.stockMovements.clear();
        await db.customerCreditMovements.clear();
        await db.outbox.clear();
      });

      it("sells one piece at 60 and deducts exactly one base unit", async () => {
        await seedWhiteBread([{ branchId: BRANCH_ID, quantity: 15 }]);

        const sale = await completeSale({
          branchId: BRANCH_ID,
          customerId: null,
          payments: [{ method: "cash", amount: 60 }],
          lines: [line({ productId: WHITE_BREAD_ID, quantity: 1, unitPrice: 60 })],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        });

        expect(sale.items[0]).toMatchObject({ quantity: 1, unitPrice: 60, unitLabel: "piece", conversionFactor: 1 });
        expect(await getCurrentStock(WHITE_BREAD_ID, BRANCH_ID)).toBe(14);
        expect((await db.stockMovements.toArray()).find((movement) => movement.sourceReferenceId === sale.id)?.quantityDelta).toBe(-1);
      });

      it("allows selling all 15 available pieces and reaches zero", async () => {
        await seedWhiteBread([{ branchId: BRANCH_ID, quantity: 15 }]);

        await completeSale({
          branchId: BRANCH_ID,
          customerId: null,
          payments: [{ method: "cash", amount: 900 }],
          lines: [line({ productId: WHITE_BREAD_ID, quantity: 15, unitPrice: 60 })],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        });

        expect(await getCurrentStock(WHITE_BREAD_ID, BRANCH_ID)).toBe(0);
      });

      it("rejects 16 pieces atomically when only 15 are available", async () => {
        await seedWhiteBread([{ branchId: BRANCH_ID, quantity: 15 }]);

        await expect(completeSale({
          branchId: BRANCH_ID,
          customerId: null,
          payments: [{ method: "cash", amount: 960 }],
          lines: [line({ productId: WHITE_BREAD_ID, quantity: 16, unitPrice: 60 })],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        })).rejects.toThrow('Not enough stock: "White Bread" only has 15 available (16 requested).');

        expect(await db.sales.count()).toBe(0);
        expect(await db.stockMovements.count()).toBe(1);
        expect(await db.outbox.count()).toBe(0);
        expect(await getCurrentStock(WHITE_BREAD_ID, BRANCH_ID)).toBe(15);
      });

      it("rejects an alternate unit requiring 60 pieces and does not use its price as quantity", async () => {
        await seedWhiteBread([{ branchId: BRANCH_ID, quantity: 15 }], {
          label: "pack",
          factor: 60,
          price: 2500,
        });

        await expect(completeSale({
          branchId: BRANCH_ID,
          customerId: null,
          payments: [{ method: "cash", amount: 2500 }],
          lines: [line({
            productId: WHITE_BREAD_ID,
            quantity: 1,
            unitPrice: 2500,
            unitLabel: "pack",
            conversionFactor: 60,
          })],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        })).rejects.toThrow('Not enough stock: "White Bread" only has 15 available (60 requested).');

        expect(await db.sales.count()).toBe(0);
        expect(await db.stockMovements.count()).toBe(1);
      });

      it("aggregates base and alternate units before the final stock check", async () => {
        await seedWhiteBread([{ branchId: BRANCH_ID, quantity: 15 }], {
          label: "small pack",
          factor: 10,
          price: 500,
        });

        await expect(completeSale({
          branchId: BRANCH_ID,
          customerId: null,
          payments: [{ method: "cash", amount: 1100 }],
          lines: [
            line({ productId: WHITE_BREAD_ID, quantity: 10, unitPrice: 60 }),
            line({
              productId: WHITE_BREAD_ID,
              quantity: 1,
              unitPrice: 500,
              unitLabel: "small pack",
              conversionFactor: 10,
            }),
          ],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        })).rejects.toThrow('Not enough stock: "White Bread" only has 15 available (20 requested).');

        expect(await db.sales.count()).toBe(0);
        expect(await db.stockMovements.count()).toBe(1);
      });

      it("refreshes a held cart's conversion factor from current product settings", async () => {
        await seedWhiteBread([{ branchId: BRANCH_ID, quantity: 15 }], {
          label: "small pack",
          factor: 10,
          price: 500,
        });

        const sale = await completeSale({
          branchId: BRANCH_ID,
          customerId: null,
          payments: [{ method: "cash", amount: 500 }],
          lines: [line({
            productId: WHITE_BREAD_ID,
            quantity: 1,
            unitPrice: 500,
            unitLabel: "small pack",
            conversionFactor: 60,
          })],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        });

        expect(sale.items[0].conversionFactor).toBe(10);
        expect(await getCurrentStock(WHITE_BREAD_ID, BRANCH_ID)).toBe(5);
      });

      it("keeps stock branch-specific and never borrows from another branch", async () => {
        await seedWhiteBread([
          { branchId: "branch-a", quantity: 15 },
          { branchId: "branch-b", quantity: 0 },
        ]);

        await completeSale({
          branchId: "branch-a",
          customerId: null,
          payments: [{ method: "cash", amount: 60 }],
          lines: [line({ productId: WHITE_BREAD_ID, quantity: 1, unitPrice: 60 })],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        });
        expect(await getCurrentStock(WHITE_BREAD_ID, "branch-a")).toBe(14);

        await expect(completeSale({
          branchId: "branch-b",
          customerId: null,
          payments: [{ method: "cash", amount: 60 }],
          lines: [line({ productId: WHITE_BREAD_ID, quantity: 1, unitPrice: 60 })],
          createdByUserId: CASHIER.id,
          actor: CASHIER,
        })).rejects.toThrow('Out of stock: "White Bread" has 0 in stock.');

        expect(await db.sales.count()).toBe(1);
        expect(await getCurrentStock(WHITE_BREAD_ID, "branch-b")).toBe(0);
      });
  });

  it("writes the sale, a matching stock movement, and one outbox entry for a cash sale", async () => {
    const sale = await completeSale({
      branchId: BRANCH_ID,
      customerId: null,
      payments: [{ method: "cash", amount: 1000 }],
      lines: [line()],
      createdByUserId: CASHIER.id,
      actor: CASHIER,
    });

    expect(sale.total).toBe(1000);
    expect(await db.sales.get(sale.id)).toBeDefined();
    // 100 seeded - 2 sold = 98 remaining
    expect(await getCurrentStock(PRODUCT_ID, BRANCH_ID)).toBe(98);

    const outboxEntries = await db.outbox.where("clientId").equals(sale.id).toArray();
    expect(outboxEntries).toHaveLength(1);
    expect(outboxEntries[0].type).toBe("sale");

    expect(await db.customerCreditMovements.count()).toBe(0);
  });

  it("rolls back the sale and ledger when the outbox append fails", async () => {
    const failOutboxCreate = (_key: string, value: unknown) => {
      if ((value as { type?: string }).type === "sale") throw new Error("simulated outbox failure");
    };
    db.outbox.hook("creating").subscribe(failOutboxCreate);
    try {
      await expect(completeSale({
        branchId: BRANCH_ID,
        customerId: null,
        payments: [{ method: "cash", amount: 1000 }],
        lines: [line()],
        createdByUserId: CASHIER.id,
        actor: CASHIER,
      })).rejects.toThrow("simulated outbox failure");
    } finally {
      db.outbox.hook("creating").unsubscribe(failOutboxCreate);
    }
    expect(await db.sales.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect(await getCurrentStock(PRODUCT_ID, BRANCH_ID)).toBe(100);
  });

  it("moves stock by the base-unit quantity, not the sold-unit quantity", async () => {
    // Sold by the carton (conversionFactor 12): 2 cartons should move 24 base units.
    await completeSale({
      branchId: BRANCH_ID,
      customerId: null,
      payments: [{ method: "cash", amount: 2000 }],
      lines: [line({ quantity: 2, unitLabel: "carton", conversionFactor: 12, unitPrice: 1000 })],
      createdByUserId: CASHIER.id,
      actor: CASHIER,
    });

    // 100 seeded - 24 sold = 76 remaining
    expect(await getCurrentStock(PRODUCT_ID, BRANCH_ID)).toBe(76);
  });

  it("records only the credit-tagged portion of a split payment as customer debt", async () => {
    const customerId = "customer-1";
    const payments: SalePayment[] = [
      { method: "cash", amount: 400 },
      { method: "credit", amount: 600 },
    ];

    const sale = await completeSale({
      branchId: BRANCH_ID,
      customerId,
      payments,
      lines: [line({ unitPrice: 500, quantity: 2 })],
      createdByUserId: CASHIER.id,
      actor: CASHIER,
    });

    expect(sale.total).toBe(1000);
    expect(await getCustomerCreditBalance(customerId)).toBe(600);

    const creditMovements = await db.customerCreditMovements.where("customerId").equals(customerId).toArray();
    expect(creditMovements).toHaveLength(1);
    expect(creditMovements[0].sourceReferenceId).toBe(sale.id);
  });

  it("refuses a credit payment with no customer attached, and writes nothing", async () => {
    await expect(
      completeSale({
        branchId: BRANCH_ID,
        customerId: null,
        payments: [{ method: "credit", amount: 1000 }],
        lines: [line()],
        createdByUserId: CASHIER.id,
        actor: CASHIER,
      })
    ).rejects.toThrow("A credit payment requires a customer to be recorded.");

    expect(await db.sales.count()).toBe(0);
    // 1 seeded stock movement exists, no new sale movements written
    expect(await db.stockMovements.count()).toBe(1);
    expect(await db.outbox.count()).toBe(0);
  });

  it("rejects a worker without POS_SELL before writing the offline sale", async () => {
    await expect(completeSale({
        branchId: BRANCH_ID,
        customerId: null,
        payments: [{ method: "cash", amount: 1000 }],
        lines: [line()],
        createdByUserId: INVENTORY_STAFF.id,
        actor: INVENTORY_STAFF,
      })).rejects.toThrow("pos sell permission");

    expect(await db.sales.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it("persists cash tendered and transfer note as audit metadata on the sale and its outbox payload (§9.1, §9.3)", async () => {
    const sale = await completeSale({
      branchId: BRANCH_ID,
      customerId: null,
      payments: [
        { method: "cash", amount: 400, tenderedAmount: 5000 },
        { method: "transfer", amount: 600, note: "OPay · Emeka (4821)" },
      ],
      lines: [line()],
      createdByUserId: CASHIER.id,
      actor: CASHIER,
    });

    // The recorded amounts still sum to the sale total; tenderedAmount/note
    // are drawer/register metadata only, untouched by the ledger.
    expect(sale.total).toBe(1000);
    const stored = await db.sales.get(sale.id);
    expect(stored?.payments).toEqual([
      { method: "cash", amount: 400, tenderedAmount: 5000 },
      { method: "transfer", amount: 600, note: "OPay · Emeka (4821)" },
    ]);

    // The outbox payload carries the same metadata so the server's
    // sync_apply_sale persists it (supabase/migrations/20260904100000).
    const outboxEntries = await db.outbox.where("clientId").equals(sale.id).toArray();
    expect(outboxEntries).toHaveLength(1);
    const payload = outboxEntries[0].payload as { payments?: SalePayment[] };
    expect(payload?.payments).toEqual([
      { method: "cash", amount: 400, tenderedAmount: 5000 },
      { method: "transfer", amount: 600, note: "OPay · Emeka (4821)" },
    ]);
  });

  it("rejects a zero or negative payment line locally, before it could strand the sale in the outbox forever", async () => {
    const cases: SalePayment[][] = [
      [{ method: "cash", amount: 0 }],
      [{ method: "cash", amount: -500 }],
      [{ method: "cash", amount: 1000 }, { method: "transfer", amount: 0 }],
    ];
    for (const payments of cases) {
      await expect(
        completeSale({ branchId: BRANCH_ID, customerId: null, payments, lines: [line()], createdByUserId: CASHIER.id, actor: CASHIER })
      ).rejects.toThrow("Every payment line must have a positive amount.");
    }
    expect(await db.sales.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it("rejects a zero or negative line quantity and a negative unit price, writing nothing", async () => {
    await expect(
      completeSale({ branchId: BRANCH_ID, customerId: null, payments: [{ method: "cash", amount: 1000 }], lines: [line({ quantity: 0 })], createdByUserId: CASHIER.id, actor: CASHIER })
    ).rejects.toThrow("Every line needs a quantity greater than zero.");
    await expect(
      completeSale({ branchId: BRANCH_ID, customerId: null, payments: [{ method: "cash", amount: 1000 }], lines: [line({ quantity: -2 })], createdByUserId: CASHIER.id, actor: CASHIER })
    ).rejects.toThrow("Every line needs a quantity greater than zero.");
    await expect(
      completeSale({ branchId: BRANCH_ID, customerId: null, payments: [{ method: "cash", amount: 1000 }], lines: [line({ unitPrice: -10 })], createdByUserId: CASHIER.id, actor: CASHIER })
    ).rejects.toThrow("A line cannot have a negative price.");

    expect(await db.sales.count()).toBe(0);
    expect(await db.stockMovements.count()).toBe(1);
    expect(await db.outbox.count()).toBe(0);
  });

  it("rejects sales with an explicit 'Out of stock' message when available stock is 0", async () => {
    // Zero-stock product
    const ZERO_PRODUCT_ID = "product-zero";
    await db.products.put({
      id: ZERO_PRODUCT_ID,
      businessId: "test-business",
      name: "Cold Water",
      sku: "COLD-01",
      barcode: null,
      categoryId: null,
      brandId: null,
      unitLabel: "bottle",
      altUnitLabel: null,
      altUnitConversionFactor: null,
      altUnitSellPrice: null,
      costPrice: 50,
      sellPrice: 100,
      expiryTracking: "off",
      expiryDate: null,
      lowStockThreshold: null,
      version: 1,
      updatedAt: new Date().toISOString(),
    });

    await expect(
      completeSale({
        branchId: BRANCH_ID,
        customerId: null,
        payments: [{ method: "cash", amount: 200 }],
        lines: [line({ productId: ZERO_PRODUCT_ID, quantity: 2, unitPrice: 100, unitLabel: "bottle" })],
        createdByUserId: CASHIER.id,
        actor: CASHIER,
      })
    ).rejects.toThrow('Out of stock: "Cold Water" has 0 in stock.');
  });

  it("applies an order discount, reducing total and verifying payments match discounted total", async () => {
    // 2 items @ 500 = 1000 subtotal, 250 discount = 750 total
    const sale = await completeSale({
      branchId: BRANCH_ID,
      customerId: null,
      discount: 250,
      payments: [{ method: "cash", amount: 750 }],
      lines: [line({ quantity: 2, unitPrice: 500 })],
      createdByUserId: CASHIER.id,
      actor: CASHIER,
    });

    expect(sale.subtotal).toBe(1000);
    expect(sale.discount).toBe(250);
    expect(sale.total).toBe(750);

    const saved = await db.sales.get(sale.id);
    expect(saved?.discount).toBe(250);
    expect(saved?.total).toBe(750);

    const outbox = await db.outbox.where("clientId").equals(sale.id).first();
    const payload = outbox?.payload as Sale;
    expect(payload?.discount).toBe(250);
    expect(payload?.total).toBe(750);
  });

  it("applies line-level discounts and accurately populates item.discount", async () => {
    const sale = await completeSale({
      branchId: BRANCH_ID,
      customerId: null,
      payments: [{ method: "cash", amount: 900 }],
      lines: [line({ quantity: 2, unitPrice: 500, discount: 100 })],
      createdByUserId: CASHIER.id,
      actor: CASHIER,
    });

    expect(sale.subtotal).toBe(1000);
    expect(sale.discount).toBe(100);
    expect(sale.total).toBe(900);
    expect(sale.items[0].discount).toBe(100);
  });

  it("rejects discounts that are negative or exceed subtotal", async () => {
    await expect(
      completeSale({
        branchId: BRANCH_ID,
        customerId: null,
        discount: -50,
        payments: [{ method: "cash", amount: 1000 }],
        lines: [line()],
        createdByUserId: CASHIER.id,
        actor: CASHIER,
      })
    ).rejects.toThrow("Sale discount cannot be negative.");

    await expect(
      completeSale({
        branchId: BRANCH_ID,
        customerId: null,
        discount: 1500, // exceeds 1000 subtotal
        payments: [{ method: "cash", amount: 100 }],
        lines: [line()],
        createdByUserId: CASHIER.id,
        actor: CASHIER,
      })
    ).rejects.toThrow("Discount cannot exceed the sale subtotal.");
  });

  it("rejects payments that do not add up to the discounted total", async () => {
    await expect(
      completeSale({
        branchId: BRANCH_ID,
        customerId: null,
        discount: 200, // total should be 800
        payments: [{ method: "cash", amount: 1000 }], // paying undiscounted 1000
        lines: [line()],
        createdByUserId: CASHIER.id,
        actor: CASHIER,
      })
    ).rejects.toThrow("Payments don't add up to the total yet.");
  });
});

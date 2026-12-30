import { describe, expect, it } from "vitest";
import { buildAccountingWorkbook, XLSX_MIME } from "../accounting-workbook";
import type { Product } from "@/types/product";
import type { Sale } from "@/types/sale";

describe("buildAccountingWorkbook", () => {
  it("exports valid XLSX workbooks for products and sales", async () => {
    const products: Product[] = [
      {
        id: "prod-1",
        businessId: "biz-1",
        name: "Indomie",
        sku: "IND-01",
        barcode: null,
        categoryId: null,
        brandId: null,
        unitLabel: "pack",
        altUnitLabel: null,
        altUnitConversionFactor: null,
        altUnitSellPrice: null,
        costPrice: 200,
        sellPrice: 300,
        expiryTracking: "off",
        expiryDate: null,
        lowStockThreshold: 5,
        version: 1,
        updatedAt: "2026-12-30T10:00:00.000Z",
      },
    ];
    const prodBlob = await buildAccountingWorkbook({ dataset: "products", products });
    expect(prodBlob.type).toBe(XLSX_MIME);
    const prodBytes = new Uint8Array(await prodBlob.arrayBuffer());
    expect([prodBytes[0], prodBytes[1], prodBytes[2], prodBytes[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const sales: Sale[] = [
      {
        id: "sale-1",
        clientId: "sale-1",
        businessId: "biz-1",
        branchId: "branch-1",
        createdAt: "2026-12-30T10:00:00.000Z",
        createdAtLocal: "2026-12-30T10:00:00.000Z",
        createdByUserId: "user-1",
        customerId: null,
        items: [
          {
            productId: "prod-1",
            quantity: 2,
            unitLabel: "pack",
            unitPrice: 300,
            discount: 0,
            conversionFactor: 1,
            movementClientId: "mov-1",
          },
        ],
        subtotal: 600,
        discount: 0,
        total: 600,
        voidedAt: null,
        payments: [{ method: "cash", amount: 600 }],
      },
    ];
    const salesBlob = await buildAccountingWorkbook({ dataset: "sales", sales, products });
    expect(salesBlob.type).toBe(XLSX_MIME);

    const { Workbook } = await import("exceljs");
    const wb = new Workbook();
    await wb.xlsx.load(await salesBlob.arrayBuffer());
    expect(wb.worksheets.map((s) => s.name)).toEqual(["Sales", "Sale items"]);

    const auditBlob = await buildAccountingWorkbook({
      dataset: "audit",
      logs: [
        {
          id: "audit-1",
          action: "void_sale",
          actor_user_id: "owner-12345678",
          actor_name: "Ada Okafor",
          entity_type: "sales",
          entity_id: "sale-1",
          after_state: { reason: "customer changed mind" },
          created_at: "2026-12-30T10:00:00.000Z",
        },
      ],
    });
    expect(auditBlob.type).toBe(XLSX_MIME);
    const auditWb = new Workbook();
    await auditWb.xlsx.load(await auditBlob.arrayBuffer());
    expect(auditWb.worksheets.map((s) => s.name)).toEqual(["Audit trail"]);
    expect(auditWb.getWorksheet("Audit trail")!.getCell("B2").value).toBe("Ada Okafor");
    expect(auditWb.getWorksheet("Audit trail")!.getCell("D2").value).toBe("void_sale");
  }, 30_000);
});

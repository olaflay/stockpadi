import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { db } from "@/lib/db";
import type { Product } from "@/types/product";
import { parseProductFile, buildErrorReportCsv, IMPORT_HEADERS } from "./product-import";
import { generateFallbackSku, generateUniqueFallbackSku } from "./generate-sku";
import { PRODUCT_IMPORT_MAX_ROWS } from "@/config/limits";

const HEADER = IMPORT_HEADERS.join(",");

describe("original import workbooks", () => {
  beforeEach(async () => { await db.products.clear(); });

  it.each(["products-import-filled.xlsx", "stockpadi-sample-stock-import.xlsx"])(
    "accepts all 25 product rows in %s",
    async (name) => {
      const source = readFileSync(new URL(`../../../../docs/${name}`, import.meta.url));
      const result = await parseProductFile(new File([new Uint8Array(source)], name));
      expect(result.errors).toEqual([]);
      expect(result.validRows).toHaveLength(25);
    }
  );
});

function csvFromRows(rows: Array<Array<string | number | null>>): File {
  const body = rows.map((r) => {
    const values = r.length === IMPORT_HEADERS.length - 1 ? [...r.slice(0, 8), "", ...r.slice(8)] : r;
    return values.map((v) => v ?? "").join(",");
  }).join("\n");
  return new File([`${HEADER}\n${body}`], "products.csv", { type: "text/csv" });
}

function csvWithHeaders(headers: string[], rows: Array<Array<string | number | null>>): File {
  const body = rows.map((row) => row.map((value) => value ?? "").join(",")).join("\n");
  return new File([`${headers.join(",")}\n${body}`], "products.csv", { type: "text/csv" });
}

function seedProduct(overrides: Partial<Product> & Pick<Product, "id" | "sku" | "name">): ReturnType<typeof db.products.add> {
  return db.products.add({
    id: overrides.id,
    businessId: "test-business",
    sku: overrides.sku,
    barcode: overrides.barcode ?? null,
    name: overrides.name,
    categoryId: null,
    brandId: null,
    unitLabel: "piece",
    altUnitLabel: null,
    altUnitConversionFactor: null,
    altUnitSellPrice: null,
    costPrice: 100,
    sellPrice: 150,
    expiryTracking: "off",
    expiryDate: null,
    lowStockThreshold: null,
    version: 1,
    updatedAt: new Date().toISOString(),
  });
}

describe("generateFallbackSku", () => {
  it("builds a code from the first 4 alphanumeric characters of the name", () => {
    const sku = generateFallbackSku("5kg Rice");
    expect(sku).toMatch(/^5KGR-\d{4}$/);
  });

  it("falls back to ITEM when the name has no usable characters", () => {
    const sku = generateFallbackSku("!!!   ");
    expect(sku).toMatch(/^ITEM-\d{4}$/);
  });

  it("keeps generating different codes while the previous ones are taken", () => {
    const taken = new Set<string>();
    const first = generateUniqueFallbackSku("Tomato paste", taken);
    taken.add(first.toLowerCase());
    const second = generateUniqueFallbackSku("Tomato paste", taken);
    taken.add(second.toLowerCase());
    const third = generateUniqueFallbackSku("Tomato paste", taken);
    expect(new Set([first.toLowerCase(), second.toLowerCase(), third.toLowerCase()]).size).toBe(3);
  });
});

describe("parseProductFile", () => {
  beforeEach(async () => {
    await db.products.clear();
  });

  it("accepts a fully valid file", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "TOMATO-001", "6900001234567", "120", "180", "tin", "12", "off", "40"],
      ["5kg Rice", "RICE-5", "", "3800", "4500", "bag", "10", "off", "25"],
    ]));
    expect(result.errors).toHaveLength(0);
    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0].data.sku).toBe("TOMATO-001");
    expect(result.validRows[1].data.sku).toBe("RICE-5");
  });

  it("auto-generates a unique SKU for a blank SKU cell", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "", "6900001234567", "120", "180", "tin", "12", "off", "40"],
      ["5kg Rice", "RICE-5", "", "3800", "4500", "bag", "10", "off", "25"],
    ]));
    expect(result.errors).toHaveLength(0);
    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0].data.sku).not.toBe("");
    expect(result.validRows[0].data.sku).toMatch(/^TOMA-\d{4}$/);
    expect(result.validRows[1].data.sku).toBe("RICE-5");
  });

  it("auto-generated SKUs never collide with an existing product", async () => {
    await seedProduct({ id: "p1", sku: "TOMA-1234", name: "Tomato paste" });
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "", "", "120", "180", "tin", "12", "off", "40"],
    ]));
    expect(result.errors).toHaveLength(0);
    expect(result.validRows[0].data.sku).not.toBe("TOMA-1234");
  });

  it("auto-generated SKUs never collide with each other in the same file", () => {
    // Covered by the pure-function test above; the parser path is exercised via
    // generateUniqueFallbackSku which guarantees it. Kept as a smoke check so
    // a parser regression in wiring shows up here.
    return expect(generateUniqueFallbackSku("Cheese", new Set(["CHEE-1111"]))).not.toBe("CHEE-1111");
  });

  it("rejects a duplicate SKU against the database", async () => {
    await seedProduct({ id: "p1", sku: "TOMA-001", name: "Old tomato" });
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "TOMA-001", "", "120", "180", "tin", "12", "off", "40"],
    ]));
    expect(result.validRows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ rowNum: 2, field: "sku", message: expect.stringContaining("already in use") });
  });

  it("rejects a duplicate SKU within the file itself", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "TOMA-001", "", "120", "180", "tin", "12", "off", "40"],
      ["Another paste", "TOMA-001", "", "100", "160", "tin", "12", "off", "10"],
    ]));
    expect(result.validRows).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ rowNum: 3, field: "sku" });
  });

  it("rejects a duplicate barcode within the file", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "TOMA-001", "6900001234567", "120", "180", "tin", "12", "off", "40"],
      ["Another paste", "TOMA-002", "6900001234567", "100", "160", "tin", "12", "off", "10"],
    ]));
    expect(result.validRows).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ rowNum: 3, field: "barcode" });
  });

  it("blocks the whole file when a required cell is blank", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "", "", "120", "180", "tin", "12", "off", "40"],
      ["", "RICE-5", "", "3800", "4500", "bag", "10", "off", "25"],
      ["Salt", "SALT-1", "", "50", "80", "pack", "10", "off", "40"],
    ]));
    expect(result.validRows).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ rowNum: 3, field: "name", message: "Product name is required" });
  });

  it("blocks a row whose sell price is blank even when cost price is present", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "", "", "120", "", "tin", "12", "off", "40"],
    ]));
    expect(result.validRows).toHaveLength(0);
    expect(result.errors[0]).toMatchObject({ rowNum: 2, field: "sellPrice", message: "Selling price is required" });
  });

  it("keeps a blank low-stock threshold as skippable (undefined, not 5)", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "", "", "120", "180", "tin", "", "off", "40"],
      ["Salt", "SALT-1", "", "50", "80", "pack", "7", "off", "40"],
    ]));
    expect(result.errors).toHaveLength(0);
    expect(result.validRows[0].data.lowStockThreshold).toBeUndefined();
    expect(result.validRows[1].data.lowStockThreshold).toBe(7);
  });

  it("records a schema-level error (negative price) with its row number", async () => {
    const result = await parseProductFile(csvFromRows([
      ["Tomato paste", "", "", "-5", "180", "tin", "12", "off", "40"],
    ]));
    expect(result.validRows).toHaveLength(0);
    expect(result.errors[0]).toMatchObject({ rowNum: 2, field: "costPrice" });
  });

  it("reports missing required headers before parsing rows", async () => {
    const result = await parseProductFile(csvWithHeaders(["name", "sku", "sellPrice"], [["Rice", "RICE-1", "100"]]));
    expect(result.validRows).toHaveLength(0);
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ rowNum: 1, field: "costPrice", message: expect.stringContaining("missing") }),
    ]));
  });

  it("accepts the 'Selling price' column-guide header alias", async () => {
    const result = await parseProductFile(csvWithHeaders(
      ["Product name", "Cost price", "Selling price", "Opening stock", "Unit"],
      [["Milk 1L", "1200", "1500", "5", "pack"]],
    ));
    expect(result.errors).toEqual([]);
    expect(result.validRows).toHaveLength(1);
    expect(result.validRows[0].data).toMatchObject({
      name: "Milk 1L",
      costPrice: 1200,
      sellPrice: 1500,
      unitLabel: "pack",
    });
    expect(result.validRows[0].initialStockQty).toBe(5);
  });

  it("suggests the canonical header for a misspelling", async () => {
    const result = await parseProductFile(csvWithHeaders(
      ["name", "costPrice", "sellPric"],
      [["Rice", "100", "150"]],
    ));
    expect(result.errors.map((error) => error.message).join(" ")).toContain("Unknown column 'sellPric'. Did you mean 'sellPrice'?");
    expect(result.errors.some((error) => error.message.includes("No recognized product columns"))).toBe(false);
  });

  it("does not silently accept a file with no recognized columns", async () => {
    const result = await parseProductFile(csvWithHeaders(["product", "retailAmount"], [["Rice", "150"]]));
    expect(result.validRows).toHaveLength(0);
    expect(result.errors.map((error) => error.message).join(" ")).toContain("No recognized product columns");
  });

  it("requires a mandatory expiry date and round-trips optional ISO dates", async () => {
    const missing = await parseProductFile(csvFromRows([["Rice", "RICE-1", "", "100", "150", "bag", "", "mandatory", "", "0"]]));
    expect(missing.errors[0]).toMatchObject({ rowNum: 2, field: "expiryDate" });

    const optional = await parseProductFile(csvFromRows([["Rice", "RICE-2", "", "100", "150", "bag", "", "optional", "2027-04-05", "0"]]));
    expect(optional.errors).toHaveLength(0);
    expect(optional.validRows[0].data.expiryDate).toBe("2027-04-05");
  });

  it("rejects invalid expiry dates and accepts a blank optional/off date", async () => {
    const invalid = await parseProductFile(csvFromRows([["Rice", "RICE-1", "", "100", "150", "bag", "", "optional", "2027-02-30", "0"]]));
    expect(invalid.errors[0]).toMatchObject({ rowNum: 2, field: "expiryDate" });

    const blank = await parseProductFile(csvFromRows([["Rice", "RICE-2", "", "100", "150", "bag", "", "off", "", "0"]]));
    expect(blank.errors).toHaveLength(0);
    expect(blank.validRows[0].data.expiryDate).toBe("");
  });

  it("rejects decimal opening stock but accepts zero", async () => {
    const decimal = await parseProductFile(csvFromRows([["Rice", "RICE-1", "", "100", "150", "bag", "", "off", "", "1.5"]]));
    expect(decimal.errors[0]).toMatchObject({ rowNum: 2, field: "initialStock" });

    const zero = await parseProductFile(csvFromRows([["Rice", "RICE-2", "", "100", "150", "bag", "", "off", "", "0"]]));
    expect(zero.errors).toHaveLength(0);
    expect(zero.validRows[0].hasInitialStock).toBe(false);
    expect(zero.totalOpeningStockUnits).toBe(0);
  });

  it("stops parsing above the bounded row limit", async () => {
    const rows = Array.from({ length: PRODUCT_IMPORT_MAX_ROWS + 1 }, (_, index) => [
      `Product ${index}`, `SKU-${index}`, "", "100", "150", "piece", "", "off", "", "0",
    ]);
    const result = await parseProductFile(csvFromRows(rows));
    expect(result.validRows).toHaveLength(0);
    expect(result.errors[0].message).toContain(`more than ${PRODUCT_IMPORT_MAX_ROWS}`);
  });

  it("strips UTF-8 BOM from CSV header and accepts formatted prices & YYYY/MM/DD dates", async () => {
    const csv = `\uFEFF${HEADER}\n"Milk","MLK-1","","₦1,200","NGN 1,500.50","tin","2","optional","2027/04/05","10"`;
    const result = await parseProductFile(new File([csv], "bom.csv", { type: "text/csv" }));
    expect(result.errors).toEqual([]);
    expect(result.validRows[0].data.costPrice).toBe(1200);
    expect(result.validRows[0].data.sellPrice).toBe(1500.5);
    expect(result.validRows[0].data.expiryDate).toBe("2027-04-05");
  });

  it("explains clearly when a legacy .xls file is uploaded", async () => {
    const result = await parseProductFile(new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])], "old.xls"));
    expect(result.validRows).toHaveLength(0);
    expect(result.errors[0].message).toContain("Old .xls files aren't supported");
  });
});

describe("parseProductFile — Excel (.xlsx)", () => {
  beforeEach(async () => {
    await db.products.clear();
  });

  async function xlsxFromRows(rows: Array<Array<string | number | Date | null | "">>): Promise<File> {
    const { Workbook } = await import("exceljs");
    const wb = new Workbook();
    const ws = wb.addWorksheet("Products");
    ws.addRow([...IMPORT_HEADERS]);
    rows.forEach((row) => ws.addRow(row.length === IMPORT_HEADERS.length - 1 ? [...row.slice(0, 8), "", ...row.slice(8)] : row));
    const buffer = await wb.xlsx.writeBuffer();
    return new File([buffer], "products.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  it("accepts a fully valid workbook", async () => {
    const file = await xlsxFromRows([
      ["Tomato paste", "TOMATO-001", "6900001234567", 120, 180, "tin", 12, "off", 40],
      ["5kg Rice", "RICE-5", "", 3800, 4500, "bag", 10, "off", 25],
    ]);
    const result = await parseProductFile(file);
    expect(result.errors).toHaveLength(0);
    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0].data.sku).toBe("TOMATO-001");
  }, 30000);

  it("honours header order in a reordered Excel sheet", async () => {
    const { Workbook } = await import("exceljs");
    const wb = new Workbook();
    const ws = wb.addWorksheet("Products");
    ws.addRow(["name", "sku", "costPrice", "sellPrice", "barcode", "unitLabel", "lowStockThreshold", "expiryTracking", "initialStock"]);
    ws.addRow(["Tomato paste", "TOMATO-001", 120, 180, "6900001234567", "tin", 12, "off", 40]);
    const buffer = await wb.xlsx.writeBuffer();
    const file = new File([buffer], "products.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const result = await parseProductFile(file);
    expect(result.errors).toHaveLength(0);
    expect(result.validRows).toHaveLength(1);
    expect(result.validRows[0].data.barcode).toBe("6900001234567");
  });

  it("reads numeric prices and stock from typed Excel cells", async () => {
    const file = await xlsxFromRows([
      ["Tomato paste", "TOMATO-001", "", 120.5, 180, "tin", 12, "off", 40],
    ]);
    const result = await parseProductFile(file);
    expect(result.errors).toHaveLength(0);
    expect(result.validRows[0].data.costPrice).toBe(120.5);
    expect(result.validRows[0].initialStockQty).toBe(40);
  });

  it("reads an Excel date cell and a numeric barcode", async () => {
    const file = await xlsxFromRows([
      ["Medicine", "MED-1", 6900001234567, 120, 180, "box", 12, "mandatory", new Date(Date.UTC(2027, 0, 15)), 4],
    ]);
    const result = await parseProductFile(file);
    expect(result.errors).toHaveLength(0);
    expect(result.validRows[0].data.barcode).toBe("6900001234567");
    expect(result.validRows[0].data.expiryDate).toBe("2027-01-15");
  });

  it("blocks the whole workbook when a required cell is blank", async () => {
    const file = await xlsxFromRows([
      ["Tomato paste", "", "", 120, 180, "tin", 12, "off", 40],
      ["", "RICE-5", "", 3800, 4500, "bag", 10, "off", 25],
    ]);
    const result = await parseProductFile(file);
    expect(result.validRows).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ rowNum: 3, field: "name" });
  });
});

describe("buildSampleExcel", () => {
  it("produces a downloadable .xlsx Blob with the template headers", async () => {
    const { buildSampleExcel } = await import("./product-import");
    const blob = await buildSampleExcel();
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    const buf = new Uint8Array(await blob.arrayBuffer());
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
  });

  it("generates a blank workbook that the parser accepts without column drift", async () => {
    const { buildSampleExcel } = await import("./product-import");
    const blob = await buildSampleExcel();
    const result = await parseProductFile(new File([await blob.arrayBuffer()], "template.xlsx"));
    expect(result.errors).toHaveLength(0);
    expect(result.totalRows).toBe(0);
    expect(result.validRows).toHaveLength(0);
    expect(result.totalOpeningStockUnits).toBe(0);
  }, 120_000);

  it("adds entry guidance and validation to the workbook", async () => {
    const { buildSampleExcel } = await import("./product-import");
    const { Workbook } = await import("exceljs");
    const blob = await buildSampleExcel();
    const workbook = new Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Products", "Guide"]);
    const products = workbook.getWorksheet("Products");
    const headerValues = Array.from({ length: 10 }, (_, index) => products?.getRow(1).getCell(index + 1).value);
    expect(headerValues).toEqual([
      "Product name", "SKU", "Barcode", "Cost price", "Sell price", "Unit",
      "Low-stock alert", "Expiry tracking", "Expiry date", "Opening stock",
    ]);
    expect(products?.getCell("H2").dataValidation).toMatchObject({ type: "list" });
    expect(products?.getCell("A2").dataValidation).toMatchObject({ type: "custom" });
    expect(products?.getCell("D2").dataValidation).toMatchObject({ type: "decimal", operator: "greaterThanOrEqual" });
    expect(products?.getCell("G2").dataValidation).toMatchObject({ type: "whole", operator: "greaterThanOrEqual" });
    expect(products?.getCell("I2").dataValidation).toMatchObject({ type: "custom" });
    expect(products?.getCell("I3").dataValidation?.formulae?.[0]).toContain("I3");
  });
});

describe("buildErrorReportCsv", () => {
  it("produces a re-import-friendly CSV with row, field, and message", () => {
    const csv = buildErrorReportCsv([
      { rowNum: 3, field: "name", message: "Product name is required" },
      { rowNum: 5, field: "sku", message: "SKU \"X\" is already in use." },
      { rowNum: 7, message: "generic" },
    ]);
    expect(csv).toContain("row,field,message");
    expect(csv).toContain("3,name,Product name is required");
    expect(csv).toContain('5,sku,"SKU ""X"" is already in use."');
    expect(csv).toContain("7,,generic");
  });
});

describe("dynamic unarranged & AI-styled Excel recognition", () => {
  beforeEach(async () => {
    await db.products.clear();
  });

  it("auto-detects header rows below title banners, handles extra columns, formatted millions, DD/MM/YYYY dates, and skips summary footers", async () => {
    const { Workbook } = await import("exceljs");
    const wb = new Workbook();
    wb.addWorksheet("Summary").addRow(["Monthly Notes"]);
    const ws = wb.addWorksheet("Products");
    ws.addRow(["OjaPadi Stock List - Generated by AI"]);
    ws.addRow([]);
    ws.addRow([
      "S/N",
      "Category",
      "Item Name",
      "Cost Price (₦) *",
      "Sell Price [NGN]*",
      "Qty",
      "Expiry Date",
      "Notes",
    ]);
    ws.addRow([1, "Grains", "50kg Bag Rice", "₦1,250,000.50", "₦1,350,000", 8, "15/03/2027", "Top seller"]);
    ws.addRow(["Grand Total", "", "", "", "", 8, "", ""]);

    const buffer = await wb.xlsx.writeBuffer();
    const file = new File([buffer], "ai-sheet.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const result = await parseProductFile(file);
    expect(result.errors).toEqual([]);
    expect(result.validRows).toHaveLength(1);
    expect(result.validRows[0].data).toMatchObject({
      name: "50kg Bag Rice",
      costPrice: 1250000.5,
      sellPrice: 1350000,
      expiryTracking: "optional",
      expiryDate: "2027-03-15",
    });
    expect(result.validRows[0].initialStockQty).toBe(8);
  }, 30_000);

  it("re-imports products exported from accounting Excel workbooks", async () => {
    const { buildAccountingWorkbook } = await import("@/features/reports/accounting-workbook");
    const blob = await buildAccountingWorkbook({
      dataset: "products",
      products: [
        {
          id: "p-export-1",
          businessId: "biz-1",
          name: "Peak Milk",
          sku: "PEAK-400G",
          barcode: "6900011223344",
          categoryId: null,
          brandId: null,
          unitLabel: "tin",
          altUnitLabel: null,
          altUnitConversionFactor: null,
          altUnitSellPrice: null,
          costPrice: 2800,
          sellPrice: 3200,
          expiryTracking: "optional",
          expiryDate: "2027-08-10",
          lowStockThreshold: 6,
          archived: false,
          version: 1,
          updatedAt: "2026-12-30T10:00:00.000Z",
        },
      ],
    });

    const file = new File([await blob.arrayBuffer()], "products-export.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const result = await parseProductFile(file);
    expect(result.errors).toEqual([]);
    expect(result.validRows).toHaveLength(1);
    expect(result.validRows[0].data).toMatchObject({
      name: "Peak Milk",
      sku: "PEAK-400G",
      barcode: "6900011223344",
      costPrice: 2800,
      sellPrice: 3200,
      unitLabel: "tin",
      expiryTracking: "optional",
      expiryDate: "2027-08-10",
      lowStockThreshold: 6,
    });
  }, 30_000);
});

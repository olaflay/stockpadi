import type { Product } from "@/types/product";
import type { Sale } from "@/types/sale";
import type { Column, Workbook as ExcelWorkbook } from "exceljs";
import { fromKobo, toKobo } from "@/lib/kobo";

import type { AuditExportEntry } from "./csv-export";

export type AccountingExport =
  | { dataset: "products"; products: Product[] }
  | { dataset: "sales"; sales: Sale[]; products: Product[] }
  | { dataset: "audit"; logs: AuditExportEntry[] };

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const money = '#,##0.00;[Red](#,##0.00)';

function sheet(workbook: ExcelWorkbook, name: string, columns: Array<Partial<Column>>) {
  const worksheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  worksheet.columns = columns;
  worksheet.getRow(1).font = { bold: true };
  return worksheet;
}

async function resolveWorkbookConstructor(): Promise<typeof ExcelWorkbook> {
  const imported = await import("exceljs");
  const resolved = (imported.default && typeof imported.default === "object"
    ? imported.default
    : imported) as { Workbook?: typeof ExcelWorkbook };
  const Workbook = resolved?.Workbook ?? (imported as { Workbook?: typeof ExcelWorkbook }).Workbook;
  if (!Workbook) throw new Error("Excel engine unavailable");
  return Workbook;
}

export async function buildAccountingWorkbook(input: AccountingExport): Promise<Blob> {
  const Workbook = await resolveWorkbookConstructor();
  const workbook = new Workbook();

  if (input.dataset === "products") {
    const products = sheet(workbook, "Products", [
      { header: "Product ID", width: 38 }, { header: "Product name", width: 32 },
      { header: "SKU", width: 20 }, { header: "Barcode", width: 24 },
      { header: "Cost price", width: 15, style: { numFmt: money } },
      { header: "Sell price", width: 15, style: { numFmt: money } },
      { header: "Unit", width: 16 }, { header: "Category ID", width: 38 },
      { header: "Expiry tracking", width: 18 }, { header: "Expiry date", width: 16 },
      { header: "Low-stock alert", width: 22 }, { header: "Archived", width: 12 },
    ]);
    for (const product of input.products) {
      products.addRow([
        product.id, product.name, product.sku, product.barcode ?? "", product.costPrice, product.sellPrice,
        product.unitLabel, product.categoryId ?? "", product.expiryTracking, product.expiryDate ?? "",
        product.lowStockThreshold ?? "", product.archived ?? false,
      ]);
    }
    if (products.rowCount > 1) {
      products.autoFilter = `A1:L${products.rowCount}`;
    }
  } else if (input.dataset === "audit") {
    const audit = sheet(workbook, "Audit trail", [
      { header: "Timestamp (UTC)", width: 22, style: { numFmt: "yyyy-mm-dd hh:mm:ss" } },
      { header: "Actor", width: 24 },
      { header: "Actor ID", width: 38 },
      { header: "Action", width: 28 },
      { header: "Entity", width: 18 },
      { header: "Entity ID", width: 38 },
      { header: "Details", width: 42 },
    ]);
    for (const log of input.logs) {
      const date = new Date(log.created_at);
      let details = "";
      if (log.after_state !== null && log.after_state !== undefined) {
        try {
          details = typeof log.after_state === "string" ? log.after_state : JSON.stringify(log.after_state);
        } catch {
          details = "";
        }
      }
      audit.addRow([
        Number.isNaN(date.valueOf()) ? log.created_at : date,
        log.actor_name ?? `Actor ${log.actor_user_id.slice(0, 8)}`,
        log.actor_user_id,
        log.action,
        log.entity_type ?? "",
        log.entity_id ?? "",
        details,
      ]);
    }
    if (audit.rowCount > 1) audit.autoFilter = `A1:G${audit.rowCount}`;
  } else {
    const sales = sheet(workbook, "Sales", [
      { header: "Sale ID", width: 38 },
      { header: "Date (UTC)", width: 22, style: { numFmt: "yyyy-mm-dd hh:mm:ss" } },
      { header: "Branch ID", width: 38 }, { header: "Customer ID", width: 38 },
      { header: "Subtotal", width: 15, style: { numFmt: money } },
      { header: "Discount", width: 15, style: { numFmt: money } },
      { header: "Sale total", width: 15, style: { numFmt: money } },
      { header: "Cash", width: 15, style: { numFmt: money } },
      { header: "Transfer", width: 15, style: { numFmt: money } },
      { header: "POS", width: 15, style: { numFmt: money } },
      { header: "Credit", width: 15, style: { numFmt: money } },
    ]);
    const items = sheet(workbook, "Sale items", [
      { header: "Sale ID", width: 38 }, { header: "Product ID", width: 38 },
      { header: "Product name", width: 34 }, { header: "Name source", width: 20 },
      { header: "Current SKU", width: 20 }, { header: "Quantity", width: 14 },
      { header: "Unit", width: 16 }, { header: "Unit price", width: 15, style: { numFmt: money } },
      { header: "Line discount", width: 15, style: { numFmt: money } },
      { header: "Line total", width: 15, style: { numFmt: money } },
    ]);
    const catalog = new Map(input.products.map((product) => [product.id, product]));
    for (const sale of input.sales) {
      if (sale.voidedAt) continue;
      const amounts: Record<"cash" | "transfer" | "pos_terminal" | "credit", number> = {
        cash: 0,
        transfer: 0,
        pos_terminal: 0,
        credit: 0,
      };
      for (const payment of sale.payments ?? []) {
        const key = payment.method in amounts ? payment.method : "cash";
        if (Number.isFinite(payment.amount)) amounts[key] += toKobo(payment.amount);
      }
      const date = new Date(sale.createdAtLocal || sale.createdAt);
      sales.addRow([
        sale.id, Number.isNaN(date.valueOf()) ? (sale.createdAtLocal || "") : date, sale.branchId ?? "", sale.customerId ?? "",
        sale.subtotal, sale.discount, sale.total, ...Object.values(amounts).map(fromKobo),
      ]);
      for (const item of sale.items ?? []) {
        const product = catalog.get(item.productId);
        const unitPrice = Number.isFinite(item.unitPrice) ? item.unitPrice : 0;
        const quantity = Number.isFinite(item.quantity) ? item.quantity : 0;
        const lineDiscount = Number.isFinite(item.discount) ? item.discount : 0;
        items.addRow([
          sale.id, item.productId, item.productNameSnapshot ?? product?.name ?? "Unavailable",
          item.productNameSnapshot ? "At sale" : product ? "Current catalog" : "Unavailable",
          product?.sku ?? "", quantity, item.unitLabel ?? "unit", unitPrice, lineDiscount,
          fromKobo(Math.round(toKobo(unitPrice) * quantity) - toKobo(lineDiscount)),
        ]);
      }
    }
    if (sales.rowCount > 1) sales.autoFilter = `A1:K${sales.rowCount}`;
    if (items.rowCount > 1) items.autoFilter = `A1:J${items.rowCount}`;
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([new Uint8Array(buffer as ArrayBuffer)], { type: XLSX_MIME });
}

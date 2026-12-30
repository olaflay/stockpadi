import type { Product } from "@/types/product";
import type { Sale } from "@/types/sale";
import { fromKobo, toKobo } from "@/lib/kobo";

export function escapeCsvField(field: string | number | null | undefined): string {
  if (field === null || field === undefined) return "";
  const str = typeof field === "string" && /^(?:[\t\r\n]|\s*[=+@-])/.test(field) ? `'${field}` : String(field);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildProductsCsv(products: Product[]): string {
  const headers = [
    "ID",
    "Name",
    "SKU",
    "Barcode",
    "Cost Price",
    "Sell Price",
    "Unit",
    "Category ID",
    "Expiry Tracking",
    "Low Stock Threshold",
  ];
  const rows = products.map((p) => [
    p.id,
    p.name,
    p.sku,
    p.barcode,
    p.costPrice,
    p.sellPrice,
    p.unitLabel,
    p.categoryId,
    p.expiryTracking,
    p.lowStockThreshold,
  ]);

  return [
    headers.map(escapeCsvField).join(","),
    ...rows.map((row) => row.map(escapeCsvField).join(",")),
  ].join("\n");
}

export function buildSalesCsv(sales: Sale[], products: Product[]): string {
  const headers = [
    "Sale ID",
    "Date",
    "Branch ID",
    "Customer ID",
    "Payment Methods",
    "Product Name",
    "SKU",
    "Quantity",
    "Unit Price",
    "Discount",
    "Total",
  ];

  const productMap = new Map(products.map((p) => [p.id, p]));
  const rows: (string | number | null | undefined)[][] = [];

  for (const sale of sales) {
    if (sale.voidedAt) continue;

    const date = sale.createdAtLocal;
    const paymentMethods = sale.payments?.map((p) => p.method).join("; ") || "unknown";

    for (const item of sale.items) {
      const product = productMap.get(item.productId);
      rows.push([
        sale.id,
        date,
        sale.branchId,
        sale.customerId,
        paymentMethods,
        item.productNameSnapshot ?? product?.name ?? "Unknown Product",
        product?.sku || "",
        item.quantity,
        item.unitPrice,
        item.discount,
        fromKobo(Math.round(toKobo(item.unitPrice) * item.quantity) - toKobo(item.discount)),
      ]);
    }
  }

  return [
    headers.map(escapeCsvField).join(","),
    ...rows.map((row) => row.map(escapeCsvField).join(",")),
  ].join("\n");
}

export interface AuditExportEntry {
  id: string;
  action: string;
  actor_user_id: string;
  actor_name?: string | null;
  entity_type?: string | null;
  entity_id: string | null;
  after_state?: unknown;
  created_at: string;
}

function summarizeAuditDetails(afterState: unknown): string {
  if (afterState === null || afterState === undefined) return "";
  if (typeof afterState === "string") return afterState;
  try {
    return JSON.stringify(afterState);
  } catch {
    return "";
  }
}

export function buildAuditCsv(logs: AuditExportEntry[]): string {
  const headers = ["Timestamp", "Actor", "Actor ID", "Action", "Entity", "Entity ID", "Details"];
  const rows = logs.map((log) => [
    log.created_at,
    log.actor_name ?? `Actor ${log.actor_user_id.slice(0, 8)}`,
    log.actor_user_id,
    log.action,
    log.entity_type ?? "",
    log.entity_id ?? "",
    summarizeAuditDetails(log.after_state),
  ]);
  return [
    headers.map(escapeCsvField).join(","),
    ...rows.map((row) => row.map(escapeCsvField).join(",")),
  ].join("\n");
}

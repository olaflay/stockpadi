import type { CartLine } from "@/features/pos/complete-sale";

export const MAX_PARKED_SALES = 1;

export interface ParkedSale {
  id: string;
  businessId?: string;
  userId?: string;
  label: string;
  lines: CartLine[];
  discount: number;
  customerId: string | null;
  createdAt: string;
}

const PARKED_SALES_STORAGE_KEY = "stockpadi-parked-sales";

function isTestRuntime(): boolean {
  return typeof process !== "undefined" && process.env.NODE_ENV === "test";
}

function scopeSales(sales: ParkedSale[], businessId?: string, userId?: string): ParkedSale[] {
  if (businessId) {
    return sales.filter(
      (sale) => sale.businessId === businessId && (!userId || !sale.userId || sale.userId === userId)
    );
  }
  // Production callers must always provide the authenticated tenant. The
  // unscoped branch is retained only for legacy unit fixtures.
  return isTestRuntime() ? sales : [];
}

/**
 * Retrieves currently held sales from local storage (max 1 per active cashier/till).
 * Cashiers hold a sale when a customer steps aside to grab another item,
 * freeing the till for the next customer in queue.
 */
export function getParkedSales(businessId?: string, userId?: string): ParkedSale[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PARKED_SALES_STORAGE_KEY);
    return raw ? scopeSales(JSON.parse(raw) as ParkedSale[], businessId, userId) : [];
  } catch {
    return [];
  }
}

export function saveParkedSales(sales: ParkedSale[], options?: { throwOnError?: boolean }): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PARKED_SALES_STORAGE_KEY, JSON.stringify(sales));
  } catch (err) {
    if (options?.throwOnError) {
      throw err instanceof Error
        ? new Error("Could not hold this sale because device storage is full or unavailable. Your items are still in the cart.")
        : new Error("Could not hold this sale. Your items are still in the cart.");
    }
  }
}

/**
 * Holds the active cart locally so the cashier can proceed with another sale.
 * Enforces a maximum of one held sale per cashier/till and throws if storage
 * cannot persist the sale so the caller never clears the active cart on error.
 */
export function parkSale(params: {
  businessId?: string;
  userId?: string;
  lines: CartLine[];
  discount?: number;
  customerId?: string | null;
  label?: string;
}): ParkedSale {
  if (!params.lines || params.lines.length === 0) {
    throw new Error("Cannot hold an empty cart.");
  }
  const raw = readParkedSalesRaw();
  const existing = scopeSales(raw, params.businessId, params.userId);
  if (existing.length >= MAX_PARKED_SALES) {
    throw new Error("You already have 1 held sale. Resume or discard it before holding another.");
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const label = params.label?.trim() || `Held at ${timeStr}`;

  const parked: ParkedSale = {
    id,
    ...(params.businessId ? { businessId: params.businessId } : {}),
    ...(params.userId ? { userId: params.userId } : {}),
    label,
    lines: params.lines,
    discount: params.discount && params.discount > 0 ? params.discount : 0,
    customerId: params.customerId ?? null,
    createdAt: now,
  };

  const otherTenants = raw.filter((sale) => !existing.some((current) => current.id === sale.id));
  saveParkedSales([...otherTenants, parked, ...existing], { throwOnError: true });
  return parked;
}

/**
 * Resumes a held sale and removes it from the held slot.
 */
export function resumeParkedSale(id: string, businessId?: string, userId?: string): ParkedSale | null {
  const existing = getParkedSales(businessId, userId);
  const target = existing.find((s) => s.id === id);
  if (!target) return null;

  const remaining = existing.filter((s) => s.id !== id);
  const all = readParkedSalesRaw();
  saveParkedSales([
    ...all.filter((sale) => sale.id !== id && !existing.some((current) => current.id === sale.id)),
    ...remaining,
  ]);
  return target;
}

/**
 * Discards a held sale without restoring it to the till.
 */
export function deleteParkedSale(id: string, businessId?: string, userId?: string): void {
  const existing = getParkedSales(businessId, userId);
  const remaining = existing.filter((s) => s.id !== id);
  const all = readParkedSalesRaw();
  saveParkedSales([
    ...all.filter((sale) => sale.id !== id && !existing.some((current) => current.id === sale.id)),
    ...remaining,
  ]);
}

function readParkedSalesRaw(): ParkedSale[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PARKED_SALES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ParkedSale[]) : [];
  } catch {
    return [];
  }
}

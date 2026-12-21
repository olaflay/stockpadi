// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { localDayBounds } from "@/lib/date";
import type { Sale } from "@/types/sale";
import SalesPage from "./page";

const navState = vi.hoisted(() => ({
  push: vi.fn(),
  search: "date=2026-01-15&branch=main&own=1",
  capabilities: ["VIEW_OWN_SALES", "VIEW_BRANCH_SALES"] as string[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/sales",
  useRouter: () => ({ push: navState.push }),
  useSearchParams: () => new URLSearchParams(navState.search),
}));
vi.mock("@/features/auth/use-current-user", () => ({
  useCurrentUser: () => ({
    id: "cashier", accountType: "WORKER", role: "cashier",
    branchIds: ["main", "other"], capabilities: navState.capabilities,
  }),
}));
vi.mock("@/features/auth/authorization", () => ({
  hasCapability: (_user: unknown, ability: string) => navState.capabilities.includes(ability),
}));
vi.mock("@/components/ui/BarcodeScanner", () => ({
  BarcodeScanner: ({ onResult, onCancel }: { onResult: (code: string) => void; onCancel: () => void }) => (
    <div data-testid="sales-scanner">
      <button type="button" onClick={() => onResult("111222333")}>Scan known</button>
      <button type="button" onClick={() => onResult("999000999")}>Scan unknown</button>
      <button type="button" onClick={onCancel}>Close scanner</button>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  navState.push.mockClear();
  navState.search = "date=2026-01-15&branch=main&own=1";
  navState.capabilities = ["VIEW_OWN_SALES", "VIEW_BRANCH_SALES"];
});

it("opens receipts for the dashboard date, branch, and cashier only", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} });
  await db.sales.clear();
  const bounds = localDayBounds("2026-01-15")!;
  const base: Omit<Sale, "id" | "clientId"> = {
    businessId: "test-business", branchId: "main", createdAtLocal: bounds.start,
    createdAt: bounds.start, createdByUserId: "cashier", customerId: null, items: [],
    subtotal: 100, discount: 0, total: 100, voidedAt: null, payments: [{ method: "cash", amount: 100 }],
  };
  await db.sales.bulkAdd([
    { ...base, id: "own-receipt", clientId: "own-receipt" },
    { ...base, id: "other-user", clientId: "other-user", createdByUserId: "teammate" },
    { ...base, id: "other-branch", clientId: "other-branch", branchId: "other" },
    { ...base, id: "next-day", clientId: "next-day", createdAtLocal: bounds.end },
  ]);
  render(<SalesPage />);
  await screen.findByText("15 Jan 2026");
  const receipts = screen.getAllByRole("link")
    .map((link) => link.getAttribute("href"))
    .filter((href) => href?.startsWith("/sales/"));
  expect(receipts).toEqual(["/sales/own-receipt"]);
});

it("gates the sales camera by POS_SELL and routes known barcodes to POS or unknown ones to search", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} });
  await db.sales.clear();
  await db.products.clear();
  await db.products.add({
    id: "p-known",
    businessId: "test-business",
    sku: "SKU-KNOWN",
    barcode: "111222333",
    name: "Known Soda",
    categoryId: null,
    brandId: null,
    unitLabel: "bottle",
    altUnitLabel: null,
    altUnitConversionFactor: null,
    altUnitSellPrice: null,
    costPrice: 100,
    sellPrice: 200,
    expiryTracking: "off",
    expiryDate: null,
    lowStockThreshold: null,
    version: 1,
    updatedAt: new Date().toISOString(),
  });
  const bounds = localDayBounds("2026-01-15")!;
  await db.sales.add({
    id: "s-1", clientId: "s-1", businessId: "test-business", branchId: "main",
    createdAtLocal: bounds.start, createdAt: bounds.start, createdByUserId: "cashier",
    customerId: null, items: [], subtotal: 200, discount: 0, total: 200, voidedAt: null,
    payments: [{ method: "cash", amount: 200 }],
  });

  const { rerender } = render(<SalesPage />);
  await screen.findByText("15 Jan 2026");
  expect(screen.queryByRole("button", { name: "Scan product barcode or QR code" })).not.toBeInTheDocument();

  navState.capabilities = ["VIEW_OWN_SALES", "VIEW_BRANCH_SALES", "POS_SELL"];
  rerender(<SalesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Scan product barcode or QR code" }));
  fireEvent.click(await screen.findByRole("button", { name: "Scan known" }));
  await waitFor(() => expect(navState.push).toHaveBeenCalledWith("/pos?add=p-known"));

  fireEvent.click(screen.getByRole("button", { name: "Scan product barcode or QR code" }));
  let searchedBarcode = "";
  const onSearchDisplay = (event: Event) => { searchedBarcode = (event as CustomEvent<string>).detail; };
  window.addEventListener("sales-search-display", onSearchDisplay, { once: true });
  fireEvent.click(await screen.findByRole("button", { name: "Scan unknown" }));
  await waitFor(() => {
    expect(searchedBarcode).toBe("999000999");
  });
});

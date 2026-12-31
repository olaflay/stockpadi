// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { db } from "@/lib/db";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { CurrentUserContext } from "@/features/auth/AuthProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { CurrentUser } from "@/features/auth/use-current-user";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/products",
}));

vi.mock("@/components/ui/BarcodeScanner", () => ({ BarcodeScanner: () => null }));

vi.mock("@/components/ui/DrawerContext", () => ({
  useSideDrawer: () => ({ openDrawer: vi.fn(), closeDrawer: vi.fn(), isOpen: false }),
}));
vi.mock("@/components/ui/SyncIndicator", () => ({
  SyncIndicator: () => <div data-testid="sync-indicator" />,
}));
vi.mock("@/features/alerts/use-alert-center", () => ({
  useAlertBadgeCount: () => 0,
}));

const { TopStoreHeader } = await import("@/components/ui/TopStoreHeader");
const { default: ProductsPage } = await import("@/app/(app)/products/page");

const OWNER: CurrentUser = {
  id: "owner-1",
  fullName: "Owner",
  role: "owner",
  accountType: "BUSINESS_OWNER",
};

describe("product page action hierarchy", () => {
  beforeEach(async () => {
    await db.products.clear();
    await setLocalBusinessId("biz-1");
    await db.products.add({
      id: "product-1",
      name: "Sample product",
      sku: "SAMPLE-1",
      barcode: null,
      categoryId: null,
      brandId: null,
      unitLabel: "unit",
      altUnitLabel: null,
      altUnitConversionFactor: null,
      altUnitSellPrice: null,
      costPrice: 100,
      sellPrice: 150,
      expiryTracking: "off",
      expiryDate: null,
      lowStockThreshold: null,
      businessId: "biz-1",
      archived: false,
      version: 1,
      updatedAt: new Date().toISOString(),
    });
  });

  afterEach(cleanup);

  it("keeps secondary actions in the expandable action menu and archive selection in the management menu", async () => {
    render(
      <CurrentUserContext.Provider value={OWNER}>
        <ToastProvider>
          <TopStoreHeader />
          <ProductsPage />
        </ToastProvider>
      </CurrentUserContext.Provider>,
    );

    expect(await screen.findByText("Sample product")).toBeInTheDocument();
    const searches = screen.getAllByRole("searchbox");
    expect(searches).toHaveLength(1);
    const search = screen.getByRole("searchbox", { name: "Search products by name, SKU, or barcode" });
    const searchContainer = search.parentElement;
    const manageButton = screen.getByRole("button", { name: "Manage products" });
    expect(searchContainer).toHaveClass("h-[var(--search-height)]", "min-h-[var(--search-height)]", "rounded-full");
    expect(manageButton).toHaveClass("h-[var(--control-compact-height)]", "w-[var(--control-compact-height)]");
    expect(searchContainer?.className).not.toContain("border");
    expect(manageButton.className).not.toContain("border");
    expect(screen.queryByRole("link", { name: "Add product" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import products" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Product actions" }));
    expect(screen.getByRole("link", { name: "Add product" })).toHaveAttribute("href", "/products/new");
    expect(screen.getByRole("button", { name: "Import products" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Restocks" })).toHaveAttribute("href", "/purchases");

    fireEvent.click(screen.getByRole("button", { name: "Import products" }));
    expect(await screen.findByRole("dialog", { name: "Import products" }, { timeout: 5000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close import products" }));
    expect(screen.queryByRole("dialog", { name: "Import products" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Product actions" }));

    fireEvent.click(screen.getByRole("button", { name: "Scan" }));
    expect(screen.getByRole("dialog", { name: "Choose what to scan" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /update from a receipt/i }));
    expect(await screen.findByRole("dialog", { name: "Scan a receipt" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Upload" })).toHaveAttribute("aria-selected", "true");
    const uploadInput = screen.getByLabelText("Upload or take picture");
    expect(uploadInput).toHaveAttribute("type", "file");
    expect(uploadInput).not.toHaveAttribute("capture");
    expect(screen.queryByText("Take picture")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Scan QR" }));
    expect(screen.getByRole("button", { name: "Open camera" })).toBeInTheDocument();
    expect(screen.getByText("Upload QR image")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Enter delivery manually" })).toHaveAttribute("href", "/purchases/new");
    fireEvent.click(screen.getByRole("button", { name: "Close receipt scan" }));
    expect(screen.queryByRole("dialog", { name: "Scan a receipt" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Manage products" }));
    expect(screen.queryByRole("menuitem", { name: "Add product" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Import products" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Select products to archive" }));
    expect(screen.queryByRole("button", { name: "Product actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select all" })).toBeInTheDocument();
  });
});

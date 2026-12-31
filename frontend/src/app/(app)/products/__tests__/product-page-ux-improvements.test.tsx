// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { db } from "@/lib/db";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { CurrentUserContext } from "@/features/auth/AuthProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { CurrentUser } from "@/features/auth/use-current-user";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/products",
}));

vi.mock("@/components/ui/BarcodeScanner", () => ({
  BarcodeScanner: ({ onCancel }: { onCancel: () => void }) => (
    <div data-testid="mock-barcode-scanner">
      <button onClick={onCancel}>Close scanner</button>
    </div>
  ),
}));

const { default: ProductsPage } = await import("@/app/(app)/products/page");

const OWNER_USER: CurrentUser = {
  id: "user-owner",
  fullName: "Shop Owner",
  role: "owner",
  accountType: "BUSINESS_OWNER",
};

const WORKER_USER: CurrentUser = {
  id: "user-worker",
  fullName: "Cashier Alice",
  role: "worker",
  accountType: "WORKER",
  branchIds: ["branch-1"],
  permissions: ["VIEW_PRODUCTS", "POS_SELL"],
};

function renderPage(user: CurrentUser = OWNER_USER) {
  return render(
    <CurrentUserContext.Provider value={user}>
      <ToastProvider>
        <ProductsPage />
      </ToastProvider>
    </CurrentUserContext.Provider>
  );
}

describe("Products Page UX & Role-Safety Improvements", () => {
  beforeEach(async () => {
    await db.branches.clear();
    await db.products.clear();
    await setLocalBusinessId("biz-1");

    await db.products.add({
      id: "prod-1",
      name: "Crispy Crackers",
      sku: "CRK-01",
      barcode: "89012345",
      categoryId: null,
      brandId: null,
      unitLabel: "pack",
      altUnitLabel: null,
      altUnitConversionFactor: null,
      altUnitSellPrice: null,
      costPrice: 400,
      sellPrice: 650,
      expiryTracking: "off",
      expiryDate: null,
      lowStockThreshold: null,
      businessId: "biz-1",
      archived: false,
      version: 1,
      updatedAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("opens row actions in an accessible sheet without exposing owner actions to workers", async () => {
    renderPage(WORKER_USER);

    const actionsBtn = await screen.findByRole("button", { name: "Actions for Crispy Crackers" });
    expect(actionsBtn).toHaveClass("size-12");
    expect(screen.queryByRole("link", { name: "Add product" })).not.toBeInTheDocument();

    fireEvent.click(actionsBtn);
    expect(screen.getByRole("link", { name: "View product" })).toHaveAttribute("href", "/products/prod-1");
    expect(screen.queryByRole("button", { name: /select for archive/i })).not.toBeInTheDocument();
  });

  it("protects confidential business margins from workers on the sales floor", async () => {
    // When worker is viewing the catalog, they see sell price (₦650) but NOT wholesale cost (Cost ₦400) or (+₦250)
    renderPage(WORKER_USER);

    expect(await screen.findByText("Crispy Crackers")).toBeInTheDocument();
    expect(screen.getByText("₦650")).toBeInTheDocument();
    expect(screen.queryByText(/Cost ₦400/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(\+₦250\)/i)).not.toBeInTheDocument();
  });

  it("displays wholesale cost for business owners", async () => {
    renderPage(OWNER_USER);

    expect(await screen.findByText("Crispy Crackers")).toBeInTheDocument();
    expect(screen.getByText("₦650")).toBeInTheDocument();
    expect(await screen.findByText(/Cost ₦400/i)).toBeInTheDocument();
  });

  it("opens Edit and New product inline inside the side detail pane on split-view screens", async () => {
    const originalMatchMedia = window.matchMedia;
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("min-width: 840px"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderPage(OWNER_USER);
      const panel = await screen.findByRole("complementary", { name: "Selected product details" });
      expect(panel).toHaveTextContent("Crispy Crackers");

      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
      expect(await screen.findByRole("heading", { name: "Edit Crispy Crackers" }, { timeout: 5000 })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(await screen.findByRole("heading", { name: "Crispy Crackers" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "New product" }));
      expect(await screen.findByRole("heading", { name: "Add product" }, { timeout: 5000 })).toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

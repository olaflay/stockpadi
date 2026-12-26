// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CartStep } from "@/features/pos/components/CartStep";
import { ToastProvider } from "@/components/ui/Toast";
import type { Product } from "@/types/product";
import type { CartLine } from "@/features/pos/complete-sale";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/pos",
}));

afterEach(cleanup);

const product: Product = {
  id: "white-bread",
  businessId: "business-1",
  name: "White Bread",
  sku: "BREAD-01",
  barcode: null,
  categoryId: null,
  brandId: null,
  unitLabel: "piece",
  altUnitLabel: "small pack",
  altUnitConversionFactor: 10,
  altUnitSellPrice: 500,
  costPrice: 30,
  sellPrice: 60,
  expiryTracking: "off",
  expiryDate: null,
  lowStockThreshold: null,
  version: 1,
  updatedAt: new Date().toISOString(),
};

const lines: CartLine[] = [
  { productId: product.id, quantity: 10, unitPrice: 60, unitLabel: "piece", conversionFactor: 1 },
  { productId: product.id, quantity: 1, unitPrice: 500, unitLabel: "small pack", conversionFactor: 10 },
];

describe("CartStep stock pre-check", () => {
  it("disables payment when combined selling-unit quantities exceed stock", () => {
    render(
      <ToastProvider>
        <CartStep
          cartLines={lines}
          products={[product]}
          itemCount={11}
          total={1100}
          onBack={vi.fn()}
          onClearCart={vi.fn()}
          onIncrement={vi.fn()}
          onDecrement={vi.fn()}
          onContinueToPayment={vi.fn()}
          stockByProduct={{ [product.id]: 15 }}
        />
      </ToastProvider>
    );

    expect(screen.getByRole("button", { name: "Continue to payment" })).toBeDisabled();
    expect(screen.getAllByText(/cart needs/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Combined quantities exceed available stock/i)).toBeInTheDocument();
  });

  it("does not label missing branch stock as zero or allow checkout", () => {
    render(
      <ToastProvider>
        <CartStep
          cartLines={[lines[0]]}
          products={[product]}
          itemCount={1}
          total={60}
          onBack={vi.fn()}
          onClearCart={vi.fn()}
          onIncrement={vi.fn()}
          onDecrement={vi.fn()}
          onContinueToPayment={vi.fn()}
          stockByProduct={{}}
        />
      </ToastProvider>
    );

    expect(screen.getByRole("button", { name: "Continue to payment" })).toBeDisabled();
    expect(screen.getByText(/No stock is recorded for this item at the selected branch/i)).toBeInTheDocument();
  });
});

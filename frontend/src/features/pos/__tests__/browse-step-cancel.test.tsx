// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { BrowseStep } from "../components/BrowseStep";
import { ToastProvider } from "@/components/ui/Toast";
import { NavigationProvider } from "@/components/ui/NavigationContext";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/pos",
}));

describe("BrowseStep floating cart menu and cancel flow", () => {
  afterEach(cleanup);
  const dummyProps = {
    query: "",
    onQueryChange: vi.fn(),
    categories: [],
    selectedCategoryId: null,
    onSelectCategory: vi.fn(),
    filteredProducts: [],
    allProducts: [],
    cart: {},
    onAddToCart: vi.fn(),
    onIncrementLine: vi.fn(),
    onDecrementLine: vi.fn(),
    itemCount: 2,
    total: 3500,
    onReviewCart: vi.fn(),
    onParkSale: vi.fn(),
    canParkSale: true,
    onClearCart: vi.fn(),
    onGoToSettings: vi.fn(),
  };

  function renderBrowseStep(props: Partial<ComponentProps<typeof BrowseStep>> = {}) {
    return render(
      <NavigationProvider>
        <ToastProvider>
          <BrowseStep {...dummyProps} {...props} />
        </ToastProvider>
      </NavigationProvider>
    );
  }

  it("exposes Sale options menu with Hold sale and Cancel sale, and closes on Escape", () => {
    renderBrowseStep();
    expect(screen.getByRole("button", { name: /Open cart with 2 items/i })).toBeInTheDocument();

    const menuTrigger = screen.getByRole("button", { name: "Sale options" });
    expect(menuTrigger).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(menuTrigger);

    expect(screen.getByRole("menuitem", { name: /Hold sale/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Cancel sale/i })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Sale actions" })).not.toBeInTheDocument();
  });

  it("disables Hold sale when a held sale already exists", () => {
    renderBrowseStep({ ...dummyProps, canParkSale: false, parkedSalesCount: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Sale options" }));
    expect(screen.getByRole("menuitem", { name: /Hold sale/i })).toBeDisabled();
  });

  it("opens ConfirmDialog when Cancel sale is clicked and clears only on confirm", () => {
    const onClearCart = vi.fn();
    renderBrowseStep({ ...dummyProps, onClearCart });

    fireEvent.click(screen.getByRole("button", { name: "Sale options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Cancel sale/i }));

    expect(screen.getByText("Cancel current sale?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep items" }));
    expect(onClearCart).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Sale options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Cancel sale/i }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel sale" }));
    expect(onClearCart).toHaveBeenCalledTimes(1);
  });

  it("uses singular item label and hides aria-expanded on single-action barcode FAB", () => {
    renderBrowseStep({ ...dummyProps, itemCount: 1 });
    expect(screen.getByRole("button", { name: /Open cart with 1 item totaling/i })).toBeInTheDocument();
    const fab = screen.getByRole("button", { name: "Scan barcode" });
    expect(fab).not.toHaveAttribute("aria-expanded");
    expect(fab).not.toHaveAttribute("aria-controls");
  });
});

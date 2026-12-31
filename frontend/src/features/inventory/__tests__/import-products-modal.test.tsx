// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CurrentUserContext } from "@/features/auth/AuthProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { CurrentUser } from "@/features/auth/use-current-user";
import { ImportProductsModal } from "../components/ImportProductsModal";

let desktopMatch = false;

vi.mock("@/hooks/use-media-query", () => ({
  useMediaQuery: (query: string) => (query.includes("1200px") ? desktopMatch : false),
}));

const parseMock = vi.fn();
const importMock = vi.fn();

vi.mock("@/features/inventory/product-import", () => ({
  parseProductFile: (...args: unknown[]) => parseMock(...args),
  buildSampleExcel: vi.fn().mockResolvedValue(new Blob(["sample"])),
  buildErrorReportCsv: vi.fn().mockReturnValue("row,error\n"),
}));

vi.mock("@/features/inventory/import-products", () => ({
  importProducts: (...args: unknown[]) => importMock(...args),
}));

vi.mock("@/features/inventory/product-cap", () => ({
  countActiveProducts: vi.fn().mockResolvedValue(0),
}));

const OWNER: CurrentUser = {
  id: "owner-1",
  fullName: "Owner",
  role: "owner",
  accountType: "BUSINESS_OWNER",
};

function renderModal(onClose = vi.fn(), onImported = vi.fn()) {
  return render(
    <CurrentUserContext.Provider value={OWNER}>
      <ToastProvider>
        <ImportProductsModal isOpen onClose={onClose} onImported={onImported} />
      </ToastProvider>
    </CurrentUserContext.Provider>,
  );
}

describe("ImportProductsModal", () => {
  beforeEach(() => {
    desktopMatch = false;
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("renders as a bottom modal on mobile and tablet viewports and closes via X or Escape", () => {
    const onClose = vi.fn();
    renderModal(onClose);

    const dialog = screen.getByRole("dialog", { name: "Import products" });
    expect(dialog).toHaveAttribute("data-import-modal-layout", "bottom");
    expect(dialog.className).toContain("rounded-t-[var(--radius-focus-block)]");
    expect(dialog.parentElement?.className).toContain("items-end");
    expect(dialog.parentElement?.className).toContain("min-[1200px]:justify-end");

    fireEvent.click(screen.getByRole("button", { name: "Close import products" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("switches to a sidebar modal layout on larger desktop/laptop viewports", () => {
    desktopMatch = true;
    renderModal();

    const dialog = screen.getByRole("dialog", { name: "Import products" });
    expect(dialog).toHaveAttribute("data-import-modal-layout", "sidebar");
    expect(dialog.className).toContain("min-[1200px]:h-dvh");
    expect(dialog.className).toContain("min-[1200px]:rounded-l-[var(--radius-focus-block)]");
  });

  it("parses an uploaded spreadsheet and completes import cleanly inside the modal", async () => {
    const onClose = vi.fn();
    const onImported = vi.fn();
    parseMock.mockResolvedValue({
      validRows: [
        {
          rowNum: 2,
          hasInitialStock: false,
          initialStockQty: 0,
          data: { name: "Rice 5kg", sku: "RICE-1", costPrice: 4000, sellPrice: 5000, unitLabel: "bag", expiryTracking: "off" },
        },
      ],
      errors: [],
      totalOpeningStockUnits: 0,
      duplicateWarnings: [],
    });
    importMock.mockResolvedValue(undefined);

    renderModal(onClose, onImported);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["name,cost,sell\nRice 5kg,4000,5000"], "products.csv", { type: "text/csv" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText("Product ready")).toBeInTheDocument();
    const importBtn = screen.getByRole("button", { name: /Import 1 product/i });
    fireEvent.click(importBtn);

    await waitFor(() => expect(importMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onImported).toHaveBeenCalledWith(1);
  });
});

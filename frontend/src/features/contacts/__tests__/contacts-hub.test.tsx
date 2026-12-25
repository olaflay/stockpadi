// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { CurrentUserContext } from "@/features/auth/AuthProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { CurrentUser } from "@/features/auth/use-current-user";

let splitMode = true;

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
  usePathname: () => "/contacts",
}));

vi.mock("@/hooks/use-media-query", () => ({
  useMediaQuery: () => splitMode,
}));

const { ContactsHubView } = await import("../components/ContactsHubView");

const OWNER_USER: CurrentUser = {
  id: "owner-1",
  fullName: "Shop Owner",
  role: "owner",
  accountType: "BUSINESS_OWNER",
};

const WORKER_NO_CUSTOMERS: CurrentUser = {
  id: "worker-1",
  fullName: "Floor Staff",
  role: "worker",
  accountType: "WORKER",
  branchIds: ["branch-1"],
  permissions: ["VIEW_PRODUCTS", "POS_SELL"],
};

function renderHub(user: CurrentUser = OWNER_USER, initialKind: "all" | "debtors" | "customers" | "suppliers" = "debtors") {
  return render(
    <CurrentUserContext.Provider value={user}>
      <ToastProvider>
        <ContactsHubView initialKind={initialKind} />
      </ToastProvider>
    </CurrentUserContext.Provider>,
  );
}

describe("ContactsHubView restructure & ledger consistency", () => {
  beforeEach(async () => {
    splitMode = true;
    await setLocalBusinessId("test-business");
    await Promise.all(db.tables.map((table) => table.clear()));

    const now = "2026-12-20T10:00:00.000Z";
    await db.customers.bulkAdd([
      {
        id: "cust-1",
        businessId: "test-business",
        name: "Ada Okafor",
        phone: "08031234567",
        updatedAt: now,
      },
      {
        id: "cust-2",
        businessId: "test-business",
        name: "Bola Martins",
        phone: null,
        updatedAt: now,
      },
    ]);

    await db.suppliers.add({
      id: "supp-1",
      businessId: "test-business",
      name: "Kano Mills",
      phone: "08090001111",
      updatedAt: now,
    });

    await db.customerCreditMovements.add({
      id: "mov-1",
      clientId: "mov-1",
      businessId: "test-business",
      customerId: "cust-1",
      amountDelta: 4500,
      sourceReferenceId: "sale-123",
      createdAtLocal: "2026-12-19T14:30:00.000Z",
      createdByUserId: "owner-1",
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("loads dated debt movements and valid customer ledger link in desktop split view without nested buttons", async () => {
    const { container } = renderHub(OWNER_USER, "all");

    const aside = await screen.findByRole("complementary", { name: "Selected contact details" });
    await waitFor(() => {
      expect(within(aside).getByText("Credit sale")).toBeInTheDocument();
      expect(within(aside).getByText("+₦4,500")).toBeInTheDocument();
    });

    const fullLedgerLink = within(aside).getByRole("link", { name: /Full ledger/i });
    expect(fullLedgerLink).toHaveAttribute("href", "/customers/cust-1");

    // Verify valid DOM: no button nested inside another button
    expect(container.querySelectorAll("button button")).toHaveLength(0);

    // Selecting a pure supplier shows supplier purchase action and omits customer ledger link
    fireEvent.click(within(container).getByText("Kano Mills").closest("button")!);
    await waitFor(() => {
      expect(within(aside).getByRole("heading", { name: "Kano Mills" })).toBeInTheDocument();
      expect(within(aside).getByRole("link", { name: /Record purchase/i })).toHaveAttribute("href", "/purchases/new");
    });
    expect(within(aside).queryByRole("link", { name: /Full ledger/i })).not.toBeInTheDocument();
  });

  it("supports recording full debt repayment directly from the split detail pane", async () => {
    renderHub(OWNER_USER, "debtors");

    const aside = await screen.findByRole("complementary", { name: "Selected contact details" });
    fireEvent.click(within(aside).getByRole("button", { name: "Record payment" }));

    const dialog = await screen.findByRole("dialog", { name: /Record payment: Ada Okafor/i });
    fireEvent.click(within(dialog).getByRole("button", { name: /Pay full balance/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save payment" }));

    await waitFor(async () => {
      const movements = await db.customerCreditMovements.where("customerId").equals("cust-1").toArray();
      expect(movements.some((m) => m.amountDelta === -4500)).toBe(true);
    });
  });

  it("blocks access cleanly when user lacks VIEW_CUSTOMERS capability", () => {
    renderHub(WORKER_NO_CUSTOMERS, "debtors");
    expect(screen.getByText(/don't have access to this screen/i)).toBeInTheDocument();
  });

  it("opens Contact details sheet on mobile with direct Record payment action", async () => {
    splitMode = false;
    renderHub(OWNER_USER, "debtors");

    const row = await screen.findByText("Ada Okafor");
    fireEvent.click(row.closest("button")!);

    const detailsSheet = await screen.findByRole("dialog", { name: "Contact details" });
    expect(within(detailsSheet).getByText("Credit sale")).toBeInTheDocument();

    fireEvent.click(within(detailsSheet).getByRole("button", { name: "Record payment" }));
    expect(await screen.findByRole("dialog", { name: /Record payment: Ada Okafor/i })).toBeInTheDocument();
  });
});

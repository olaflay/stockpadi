// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { db } from "@/lib/db";
import { localDateKey, localDayBounds } from "@/lib/date";
import type { Sale } from "@/types/sale";
import { DashboardSalesCard } from "./DashboardSalesCard";

afterEach(cleanup);

it("shows the selected day's non-voided sales, scoped to the worker's branch and own receipts", async () => {
  await db.sales.clear();
  const now = new Date();
  const historical = new Date(now.getFullYear(), now.getMonth() - 1, 15);
  const day = localDateKey(historical);
  const bounds = localDayBounds(day)!;
  function sale(id: string, overrides: Partial<Sale> = {}): Sale {
    return {
      id, clientId: id, businessId: "test-business", branchId: "main",
      createdAtLocal: bounds.start, createdAt: bounds.start, createdByUserId: "cashier",
      customerId: null, items: [], subtotal: 100, discount: 0, total: 100, voidedAt: null,
      payments: [{ method: "cash", amount: 60 }, { method: "credit", amount: 30 }, { method: "transfer", amount: 10 }],
      ...overrides,
    };
  }
  await db.sales.bulkAdd([
    sale("own"), sale("different-user", { createdByUserId: "other" }),
    sale("different-branch", { branchId: "other" }),
    sale("voided", { voidedAt: bounds.start }),
    sale("next-day", { createdAtLocal: bounds.end }),
  ]);
  const { rerender } = render(<DashboardSalesCard branchId="main" viewerId="cashier" branchIds={["main"]} canSell />);
  expect(await screen.findByText("0 sales")).toBeInTheDocument();
  expect(screen.getByText(/0 cash$/)).toBeInTheDocument();
  expect(screen.getByText(/0 credit$/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Make first sale" })).toHaveAttribute("href", "/pos");

  rerender(<DashboardSalesCard branchId="main" viewerId="cashier" branchIds={["main"]} canSell={false} />);
  expect(await screen.findByRole("link", { name: "View sales & receipts" })).toHaveAttribute("href", `/sales?date=${localDateKey()}&branch=main&own=1`);

  rerender(<DashboardSalesCard branchId="main" viewerId="cashier" branchIds={["main"]} canSell />);
  fireEvent.change(screen.getByLabelText("Sales date"), { target: { value: day } });
  expect(await screen.findByText("1 sale")).toBeInTheDocument();
  expect(screen.getByText(/60.* cash$/)).toBeInTheDocument();
  expect(screen.getByText(/30.* credit$/)).toBeInTheDocument();
  expect(screen.getByText(/10.* other payments$/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View sales & receipts" })).toHaveAttribute("href", `/sales?date=${day}&branch=main&own=1`);
  expect(screen.getByRole("button", { name: "Back to today" })).toBeInTheDocument();

  // Selecting a past day with zero sales must never offer "Make first sale"
  const emptyPast = new Date(now.getFullYear(), now.getMonth() - 1, 10);
  const emptyPastKey = localDateKey(emptyPast);
  fireEvent.change(screen.getByLabelText("Sales date"), { target: { value: emptyPastKey } });
  expect(await screen.findByText(/No sales recorded on/)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Make first sale" })).not.toBeInTheDocument();
  expect(screen.getByText(/Past day · read-only/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Back to today" }));
  expect(await screen.findByRole("link", { name: "Make first sale" })).toHaveAttribute("href", "/pos");
});

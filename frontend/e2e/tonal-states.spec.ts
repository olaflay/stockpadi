import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

test("Products filters are tonal, keyboard reachable, and offer a way back from an empty result", async ({ page }) => {
  await seedLocalOwner(page);
  await page.goto("/products");

  const filters = page.getByRole("group", { name: "Filter products" });
  await expect(filters).toBeVisible({ timeout: 15_000 });
  const statusFilter = filters.getByRole("button", { name: "All", exact: true });
  await statusFilter.focus();
  await expect(statusFilter).toBeFocused();
  await expect(statusFilter).toHaveCSS("border-top-width", "0px");
  await expect(statusFilter).toHaveCSS("box-shadow", /0px 0px 0px 2px/);
  await statusFilter.press("Enter");
  await expect(statusFilter).toHaveAttribute("aria-expanded", "true");
  const archived = filters.getByRole("option", { name: "Archived", exact: true });
  await expect(archived).toBeVisible();
  await archived.focus();
  await expect(archived).toBeFocused();
  await archived.press("Enter");
  const archivedFilter = filters.getByRole("button", { name: "Archived", exact: true });
  await expect(archivedFilter).toHaveAttribute("aria-expanded", "false");

  const empty = page.getByText("No archived products", { exact: true }).locator("xpath=../..");
  await expect(empty.locator("svg.state-scene")).toBeVisible();
  await expect(empty.locator("svg.state-scene")).toHaveAttribute("aria-hidden", "true");
  await page.getByRole("button", { name: "Show all products" }).click();
  await expect(filters.getByRole("button", { name: "All", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Test item\b/ })).toBeVisible();
});

test("an empty historical sales filter restores the receipt list", async ({ page }) => {
  await seedLocalOwner(page);
  await page.goto("/sales?date=2000-01-01");
  await expect(page.getByText("No sales match these filters")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Show all dates and payments" }).click();
  await expect(page.getByRole("link", { name: /^Sale · 2 items\b/ })).toBeVisible({ timeout: 15_000 });
});

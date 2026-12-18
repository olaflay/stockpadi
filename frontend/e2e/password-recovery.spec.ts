
import { expect, test } from "@playwright/test";

test("requests a reset, submits a recovery link without a session, and clears it", async ({ page }) => {
  const token = "a".repeat(56);
  const address = "owner@example.test";
  const password = "Local-browser-Test1!";
  await page.route("**/api/auth/password/recovery/request", async (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    expect(route.request().postDataJSON()).toEqual({ email: address });
    await route.fulfill({ json: { ok: true } });
  });
  await page.route("https://api.pwnedpasswords.com/**", (route) => route.fulfill({ status: 200, body: "" }));
  await page.route("**/api/auth/password/recovery/complete", async (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    expect(route.request().postDataJSON()).toEqual({ tokenHash: token, password });
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/forgot-password");
  await page.locator("#reset-email").fill(address);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto("/reset-password#token_hash=" + token);
  await page.locator("#reset-password").fill(password);
  await page.getByRole("button", { name: /^Reset password$/i }).click();
  await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/);
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login?force=true");
});

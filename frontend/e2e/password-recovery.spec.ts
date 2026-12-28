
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

test("auth and password screens center cleanly on mobile and use two-column layout on desktop", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  const mobileLogin = await page.evaluate(() => {
    const scroll = document.querySelector("[data-auth-scroll-region]")!;
    const block = scroll.firstElementChild as HTMLElement;
    const rect = block.getBoundingClientRect();
    return {
      top: rect.top,
      bottom: rect.bottom,
      viewportHeight: window.innerHeight,
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
    };
  });
  expect(mobileLogin.noOverflow).toBe(true);
  expect(mobileLogin.top).toBeGreaterThan(80);
  expect(mobileLogin.viewportHeight - mobileLogin.bottom).toBeGreaterThan(60);
  await expect(page.locator("aside")).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("auth-mobile-login-390.png") });

  await page.goto("/forgot-password");
  await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  const mobileForgotTop = await page.evaluate(() => {
    const scroll = document.querySelector("[data-auth-scroll-region]")!;
    return (scroll.firstElementChild as HTMLElement).getBoundingClientRect().top;
  });
  expect(mobileForgotTop).toBeGreaterThan(120);
  await page.screenshot({ path: testInfo.outputPath("auth-mobile-forgot-390.png") });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/login");
  const desktopAside = page.locator("aside");
  await expect(desktopAside).toBeVisible();
  const asideBox = (await desktopAside.boundingBox())!;
  const headingBox = (await page.getByRole("heading", { name: "Welcome back" }).boundingBox())!;
  expect(asideBox.x).toBe(0);
  expect(asideBox.width).toBeGreaterThan(500);
  expect(headingBox.x).toBeGreaterThan(asideBox.width);
  await page.screenshot({ path: testInfo.outputPath("auth-desktop-login-1280.png") });

  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(desktopAside).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("auth-desktop-register-1280.png") });

  await page.goto("/reset-password#token_hash=" + "b".repeat(56));
  await expect(page.getByRole("heading", { name: "Create new password" })).toBeVisible();
  await expect(desktopAside).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("auth-desktop-reset-1280.png") });

  await page.setViewportSize({ width: 390, height: 440 });
  await page.goto("/login");
  const passwordInput = page.locator("#login-password");
  await passwordInput.focus();
  await page.locator("#login-submit").scrollIntoViewIfNeeded();
  await expect(page.locator("#login-submit")).toBeVisible();
  const shortOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(shortOverflow).toBe(true);

  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(desktopAside).toBeHidden();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  await expect(desktopAside).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("auth-desktop-login-dark-1280.png") });
});

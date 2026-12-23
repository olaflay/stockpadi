import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

test.describe("Adaptive viewport architecture (ADR 0002)", () => {
  test("phone portrait, phone landscape, tablet rail, right-side preference, laptop 3-pane, and resize state continuity", async ({ page }, testInfo) => {
    await seedLocalOwner(page);

    // 1. Phone portrait (390x844): bottom bar
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Today's sales" })).toBeVisible({ timeout: 20000 });
    const phoneNav = page.locator("nav[data-bottom-nav]");
    const phoneBox = (await phoneNav.boundingBox())!;
    expect(phoneBox.width).toBeGreaterThan(350);
    expect(phoneBox.height).toBeLessThan(110);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("vp-phone-390.png") });

    // 2. Tablet portrait (768x1024): left collapsed icon rail -> expand overlay -> Settings Right toggle persists
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(150);
    const tabletBox = (await phoneNav.boundingBox())!;
    expect(tabletBox.x).toBe(0);
    expect(tabletBox.width).toBeLessThanOrEqual(84);
    expect(tabletBox.height).toBeGreaterThan(900);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("vp-tablet-left-768.png") });

    // Tablet More opens a side flyout near the More button (not a full-screen bottom sheet)
    await page.getByRole("button", { name: "Open more options menu" }).click();
    const moreFlyout = page.getByRole("menu", { name: "More navigation menu" });
    await expect(moreFlyout).toBeVisible();
    const flyoutBox = (await moreFlyout.boundingBox())!;
    const leftRailBox = (await phoneNav.boundingBox())!;
    expect(flyoutBox.x).toBeGreaterThanOrEqual(leftRailBox.x + leftRailBox.width);
    expect(flyoutBox.width).toBeLessThan(300);
    await page.screenshot({ path: testInfo.outputPath("vp-tablet-more-flyout-768.png") });
    await page.keyboard.press("Escape");
    await expect(moreFlyout).toBeHidden();

    await page.getByRole("button", { name: "Toggle navigation menu" }).click();
    await page.waitForTimeout(220);
    const expandedBox = (await phoneNav.boundingBox())!;
    expect(expandedBox.width).toBeGreaterThanOrEqual(240);
    await expect(page.locator("#side-nav-secondary").getByRole("link", { name: "Expenses" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("vp-tablet-expanded-768.png") });
    await page.keyboard.press("Escape");

    await page.goto("/settings");
    await expect(page.getByRole("group", { name: "Side menu position" })).toBeVisible({ timeout: 20000 });
    await page.getByRole("group", { name: "Side menu position" }).getByRole("button", { name: "Right" }).click();
    await page.waitForTimeout(150);
    const rightBox = (await page.locator("nav[data-bottom-nav]").boundingBox())!;
    expect(Math.round(rightBox.x + rightBox.width)).toBe(768);
    await page.reload();
    await expect(page.locator("nav[data-bottom-nav]")).toBeVisible({ timeout: 20000 });
    expect(await page.evaluate(() => document.documentElement.dataset.navSide)).toBe("end");
    await page.screenshot({ path: testInfo.outputPath("vp-tablet-right-768.png") });

    // Restore left default for subsequent checks
    await page.getByRole("group", { name: "Side menu position" }).getByRole("button", { name: "Left" }).click();
    await page.waitForTimeout(100);

    // Detail pages retain a visible back affordance when the persistent rail
    // replaces the compact hamburger menu.
    await page.goto("/products/fixture-product");
    await expect(page.getByRole("button", { name: "Go back" })).toBeVisible({ timeout: 20000 });

    // 3. Laptop (1280x720): left expanded sidebar + 3-column Dashboard
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Today's sales" })).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(150);
    const laptopNavBox = (await page.locator("nav[data-bottom-nav]").boundingBox())!;
    expect(laptopNavBox.x).toBe(0);
    expect(laptopNavBox.width).toBeGreaterThanOrEqual(220);
    const sidePane = page.getByRole("complementary", { name: "Quick actions and alerts" });
    await expect(sidePane).toBeVisible();
    const heroBox = (await page.getByRole("region", { name: "Today's sales" }).boundingBox())!;
    const sideBox = (await sidePane.boundingBox())!;
    expect(sideBox.x).toBeGreaterThan(heroBox.x + heroBox.width - 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-dashboard-1280.png") });

    // 4. Desktop (1920x1080): centered roomy 3-pane layout
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("vp-desktop-dashboard-1920.png") });

    // 5. Split canonical views & cart state continuity across resize (390 -> 1280 -> 390)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/pos");
    await expect(page.getByText("Test item", { exact: true }).first()).toBeVisible({ timeout: 20000 });
    await page.getByText("Test item", { exact: true }).first().click();
    await expect(page.getByRole("button", { name: /Open cart with 1 item/i })).toBeVisible({ timeout: 5000 });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(150);
    const posNav = page.locator("nav[data-bottom-nav]");
    expect(await posNav.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
    const posNavBox = (await posNav.boundingBox())!;
    expect(posNavBox.x).toBe(0);
    expect(posNavBox.y).toBe(0);
    expect(posNavBox.width).toBeGreaterThanOrEqual(220);
    expect(posNavBox.height).toBeGreaterThanOrEqual(700);
    const topElAtRail = await page.evaluate(() => {
      const el = document.elementFromPoint(100, 200);
      return el?.closest("nav[data-bottom-nav]") ? "nav" : el?.tagName + "." + el?.className;
    });
    expect(topElAtRail).toBe("nav");
    const cartPane = page.getByRole("complementary", { name: "Current sale cart" });
    await expect(cartPane).toBeVisible();
    await expect(cartPane).toContainText("Test item");
    await expect(cartPane.getByRole("button", { name: /Charge/i })).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-pos-1280.png") });

    await page.goto("/sales");
    await expect(page.getByRole("complementary", { name: "Selected sale receipt" })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-sales-1280.png") });

    await page.goto("/products");
    await expect(page.getByRole("complementary", { name: "Selected product details" })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-products-1280.png") });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await expect(page.getByRole("complementary", { name: "Selected product details" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("short landscape touch phone switches to slim side icon rail", async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await seedLocalOwner(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Today's sales" })).toBeVisible({ timeout: 20000 });
    const navBox = (await page.locator("nav[data-bottom-nav]").boundingBox())!;
    expect(navBox.width).toBeLessThanOrEqual(84);
    expect(navBox.height).toBeGreaterThanOrEqual(380);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("vp-phone-landscape-844x390.png") });
    await context.close();
  });

  test("short portrait touch phone with keyboard open keeps full width without side-rail offset", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 410 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await seedLocalOwner(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Today's sales" })).toBeVisible({ timeout: 20000 });
    const shell = await page.evaluate(() => {
      const el = document.querySelector(".app-shell")!;
      const rect = el.getBoundingClientRect();
      return {
        paddingLeft: getComputedStyle(el).paddingLeft,
        mainLeft: document.querySelector("main")!.getBoundingClientRect().left,
        width: rect.width,
        noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
    expect(shell.paddingLeft).toBe("0px");
    expect(shell.mainLeft).toBe(0);
    expect(shell.noOverflow).toBe(true);
    await context.close();
  });

  test("settings page is clean, scannable, and high-contrast on mobile", async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await seedLocalOwner(page);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("group", { name: "Side menu position" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("settings-mobile-390.png"), fullPage: true });
    await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    await page.waitForTimeout(150);
    await page.screenshot({ path: testInfo.outputPath("settings-mobile-dark-390.png"), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(150);
    await expect(page.getByRole("group", { name: "Side menu position" })).toBeHidden();
    await context.close();
  });
});

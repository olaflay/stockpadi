import { expect, test } from "@playwright/test";

test("Home and primary route skeletons match real geometry across mobile, tablet, and desktop in light and dark modes", async ({ page }, testInfo) => {
  await page.route("**/_next/static/**/*.js", (route) => route.abort());

  // 1. Mobile 390x844 — Home Skeleton Light & Dark
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");

  await expect(page.locator("[data-dashboard-canvas]")).toBeVisible();
  const shimmerCount = await page.locator(".animate-shimmer").count();
  expect(shimmerCount).toBeGreaterThan(15);

  const mobileMetrics = await page.evaluate(() => {
    const card = document.querySelector("[data-dashboard-canvas] .rounded-3xl")!;
    const bone = card.querySelector(".animate-shimmer")!;
    const actions = document.querySelector(".dashboard-side-pane .order-2")!;
    const kpiGrid = document.querySelector(".dashboard-main-pane .order-3")!;
    const cardRect = card.getBoundingClientRect();
    const actionsRect = actions.getBoundingClientRect();
    const kpiRect = kpiGrid.getBoundingClientRect();
    return {
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
      cardBg: getComputedStyle(card).backgroundColor,
      boneBg: getComputedStyle(bone).backgroundColor,
      pulseAnim: getComputedStyle(bone).animationName,
      heroBottom: cardRect.bottom,
      actionsTop: actionsRect.top,
      actionsBottom: actionsRect.bottom,
      kpiTop: kpiRect.top,
    };
  });

  expect(mobileMetrics.noOverflow).toBe(true);
  expect(mobileMetrics.boneBg).not.toBe(mobileMetrics.cardBg);
  expect(mobileMetrics.heroBottom).toBeLessThanOrEqual(mobileMetrics.actionsTop + 1);
  expect(mobileMetrics.actionsBottom).toBeLessThanOrEqual(mobileMetrics.kpiTop + 1);

  await page.screenshot({ path: testInfo.outputPath("skeleton-home-light-390.png") });

  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  await page.waitForTimeout(150);
  const darkColors = await page.evaluate(() => {
    const card = document.querySelector("[data-dashboard-canvas] .rounded-3xl")!;
    const bone = card.querySelector(".animate-shimmer")!;
    return {
      cardBg: getComputedStyle(card).backgroundColor,
      boneBg: getComputedStyle(bone).backgroundColor,
    };
  });
  expect(darkColors.boneBg).not.toBe(darkColors.cardBg);
  await page.screenshot({ path: testInfo.outputPath("skeleton-home-dark-390.png") });

  await page.evaluate(() => {
    delete document.documentElement.dataset.theme;
  });

  // Reduced motion disables pulse animation cleanly
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedMotionAnim = await page.evaluate(() => {
    const bone = document.querySelector(".animate-shimmer")!;
    return getComputedStyle(bone).animationName;
  });
  expect(reducedMotionAnim).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // 2. Small phone 320px and Tablet 768px — zero overflow
  for (const size of [
    { width: 320, height: 640 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(size);
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(noOverflow).toBe(true);
  }

  // 3. Desktop 1280x720 — Home 2-column split skeleton + Light/Dark capture
  await page.setViewportSize({ width: 1280, height: 720 });
  const desktopMetrics = await page.evaluate(() => {
    const mainPane = document.querySelector(".dashboard-main-pane")!;
    const actions = document.querySelector(".dashboard-side-pane .order-2")!;
    const analyticsRow = document.querySelector(".dashboard-main-pane .order-6")!;
    const mainRect = mainPane.getBoundingClientRect();
    const actionsRect = actions.getBoundingClientRect();
    return {
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
      sideOnRight: actionsRect.left >= mainRect.right - 2,
      analyticsVisible: getComputedStyle(analyticsRow).display !== "none",
    };
  });
  expect(desktopMetrics.noOverflow).toBe(true);
  expect(desktopMetrics.sideOnRight).toBe(true);
  expect(desktopMetrics.analyticsVisible).toBe(true);

  await page.screenshot({ path: testInfo.outputPath("skeleton-home-light-1280.png") });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: testInfo.outputPath("skeleton-home-dark-1280.png") });
  await page.evaluate(() => {
    delete document.documentElement.dataset.theme;
  });

  // 4. POS, Products, and Reports route-aware skeletons on desktop + mobile
  await page.goto("/pos");
  await expect(page.locator(".app-search-header")).toBeVisible();
  await expect(page.locator(".pos-products-pane")).toBeVisible();
  await expect(page.locator(".pos-cart-pane")).toBeVisible();
  const posFilterBox = (await page.locator("[data-sticky-filter-bar]").boundingBox())!;
  expect(posFilterBox.height).toBeLessThan(64);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("skeleton-pos-1280.png") });

  await page.goto("/products");
  await expect(page.locator(".app-search-header")).toBeVisible();
  await expect(page.locator(".split-list-pane")).toBeVisible();
  await expect(page.locator(".split-detail-pane")).toBeVisible();
  const productsFilterBox = (await page.locator("[data-sticky-filter-bar]").boundingBox())!;
  expect(productsFilterBox.height).toBeLessThan(64);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("skeleton-products-1280.png") });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reports");
  await expect(page.locator(".animate-shimmer").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

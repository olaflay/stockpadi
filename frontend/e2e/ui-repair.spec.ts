import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

for (const width of [320, 390, 768]) {
  test(`catalogue controls remain usable during API failure at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 });
    await seedLocalOwner(page);
    await page.route("**/api/sync/**", route => route.fulfill({ status: 503, json: { error: { code: "UNAVAILABLE", message: "Temporary outage" } } }));
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve,reject) => { const r=indexedDB.open("stockpadi"); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); });
      await new Promise<void>((resolve,reject)=>{ const tx=db.transaction("products","readwrite"); tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
        for(let i=0;i<40;i++) tx.objectStore("products").put({id:`scroll-${i}`,businessId:"dashboard-browser-business",name:`ZZ fixture ${i}`,sku:`S-${i}`,unitLabel:"piece",costPrice:100,sellPrice:150,version:1,updatedAt:new Date().toISOString(),expiryTracking:"off"});
      });db.close();
    });
    await page.goto("/products");
    await expect(page.getByText("Test item", { exact: true })).toBeVisible({ timeout: 20000 });
    const search = page.getByPlaceholder("Search for products");
    const menu = page.getByRole("button", { name: "Open navigation menu" });
    const center = (r: { y: number; height: number }) => r.y + r.height / 2;
    expect(Math.abs(center((await search.boundingBox())!) - center((await menu.boundingBox())!))).toBeLessThan(3);
    const searchBox = (await search.boundingBox())!;
    const menuBox = (await menu.boundingBox())!;
    const syncBox = (await page.getByRole("status", { name: /saved|sync|offline/i }).first().boundingBox())!;
    expect(searchBox.x - (menuBox.x + menuBox.width)).toBeGreaterThanOrEqual(8);
    expect(syncBox.x - (searchBox.x + searchBox.width)).toBeGreaterThanOrEqual(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`catalogue-${width}.png`), fullPage: true });
    const mainBox = (await page.locator("main").boundingBox())!;
    await page.mouse.move(Math.min(width - 24, mainBox.x + mainBox.width - 32), Math.min(300, mainBox.y + 180));
    await page.mouse.wheel(0, 500);
    await expect.poll(() => page.evaluate(() => Math.max(document.querySelector("main")?.scrollTop ?? 0, document.scrollingElement?.scrollTop ?? 0))).toBeGreaterThan(0);
    await page.locator("main").evaluate(el=>{el.scrollTop=0;});
    await page.getByRole("button", { name: "Actions for Test item" }).click();
    const sheet = page.getByRole("dialog", { name: "Test item" });
    await expect(sheet).toBeVisible();
    const layer = await sheet.evaluate(el => Number(getComputedStyle(el.closest("[data-modal-container]")!).zIndex));
    expect(layer).toBeGreaterThan(45);
    await page.keyboard.press("Escape");
    await expect(sheet).not.toBeVisible();
    const before = Date.now();
    await search.fill("missing fixture");
    await expect(page.getByRole("button", { name: "Clear search" })).toHaveCount(1);
    const hidesNativeCancel = await page.evaluate(() => {
      for (const sheet of document.styleSheets) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of rules) {
          if (rule instanceof CSSStyleRule && rule.selectorText.includes(".search-bar-input::-webkit-search-cancel-button")) {
            const { appearance, webkitAppearance, display } = rule.style;
            if (appearance === "none" || webkitAppearance === "none" || display === "none") return true;
          }
        }
      }
      return false;
    });
    expect(hidesNativeCancel).toBe(true);
    await expect(page.getByText(/No products found|No results|Nothing found/).first()).toBeVisible({ timeout: 3000 });
    expect(Date.now() - before).toBeLessThan(3000);
    if (width === 390) {
      await search.focus();
      await search.hover();
      await page.screenshot({ path: testInfo.outputPath("catalogue-search-390.png"), fullPage: true });
    }
  });
}

test("offline Add product stays in-app with a reconnect dialog", async ({ page }) => {
  await seedLocalOwner(page);
  await page.goto("/products");
  await expect(page.getByText("Test item", { exact: true })).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(navigator, "onLine", { configurable: true, value: false }); window.dispatchEvent(new Event("offline")); });
  await page.getByRole("button", { name: "Product actions", exact: true }).click();
  await page.getByRole("link", { name: "Add product", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Connect to continue" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/products");
});

test("Sell and Sales share neutral header search, scanner access, and clean navigation", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seedLocalOwner(page);

  await page.goto("/pos");
  await expect(page.getByText("Test item", { exact: true }).first()).toBeVisible({ timeout: 20000 });
  const header = page.getByRole("banner", { name: "Application header" });
  const sellSearch = header.getByPlaceholder("Search for products");
  const sellMenu = header.getByRole("button", { name: "Open navigation menu" });
  const sellSync = header.getByRole("status", { name: /saved|sync|offline/i }).first();
  const center = (r: { y: number; height: number }) => r.y + r.height / 2;
  expect(Math.abs(center((await sellSearch.boundingBox())!) - center((await sellMenu.boundingBox())!))).toBeLessThan(3);
  expect((await sellSearch.boundingBox())!.x - ((await sellMenu.boundingBox())!.x + (await sellMenu.boundingBox())!.width)).toBeGreaterThanOrEqual(8);
  expect((await sellSync.boundingBox())!.x - ((await sellSearch.boundingBox())!.x + (await sellSearch.boundingBox())!.width)).toBeGreaterThanOrEqual(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole("button", { name: "Scan barcode or QR code" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("sell-390.png"), fullPage: true });

  await sellSearch.fill("Test item");
  await expect(header.getByRole("button", { name: "Clear search" })).toHaveCount(1);
  await header.getByRole("button", { name: "Clear search" }).click();
  await expect(sellSearch).toHaveValue("");

  await page.goto("/sales");
  await expect(page.locator('a[href="/sales/fixture-sale"]')).toBeVisible({ timeout: 20000 });
  const salesSearch = header.getByPlaceholder("Search sales");
  const salesBack = header.getByRole("button", { name: "Go back" });
  const salesSync = header.getByRole("status", { name: /saved|sync|offline/i }).first();
  expect(Math.abs(center((await salesSearch.boundingBox())!) - center((await salesBack.boundingBox())!))).toBeLessThan(3);
  expect((await salesSearch.boundingBox())!.x - ((await salesBack.boundingBox())!.x + (await salesBack.boundingBox())!.width)).toBeGreaterThanOrEqual(8);
  expect((await salesSync.boundingBox())!.x - ((await salesSearch.boundingBox())!.x + (await salesSearch.boundingBox())!.width)).toBeGreaterThanOrEqual(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("sales-390.png"), fullPage: true });

  await salesSearch.fill("Sale-time item");
  await expect(header.getByRole("button", { name: "Clear search" })).toHaveCount(1);
  await expect(page.locator('a[href="/sales/fixture-sale"]')).toBeVisible();
  await header.getByRole("button", { name: "Clear search" }).click();
  await expect(salesSearch).toHaveValue("");
});

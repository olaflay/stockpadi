import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

function readSupabaseRef(): string | null {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) {
    try {
      const env = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
      const match = env.match(/^NEXT_PUBLIC_SUPABASE_URL=(.+)$/m);
      url = match?.[1]?.trim().replace(/^["']|["']$/g, "");
    } catch {
      return null;
    }
  }
  if (!url) return null;
  try {
    return new URL(url).hostname.split(".")[0] || null;
  } catch {
    return null;
  }
}

async function seedSupabaseSession(page: Page) {
  const supabaseRef = readSupabaseRef();
  if (!supabaseRef) return;
  await page.evaluate((ref) => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem(
      `sb-${ref}-auth-token`,
      JSON.stringify({
        access_token: "fixture-owner-token",
        refresh_token: "fixture-owner-refresh",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: expiresAt,
        user: { id: "dashboard-browser-test", aud: "authenticated", role: "authenticated", email: "owner@example.com" },
      }),
    );
  }, supabaseRef);
}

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
    await expect(page.getByText("Test item", { exact: true }).first()).toBeVisible({ timeout: 20000 });
    const search = page.getByPlaceholder("Search for products");
    const syncBox = (await page.getByRole("status", { name: /saved|sync|offline/i }).first().boundingBox())!;
    const searchBox = (await search.boundingBox())!;
    if (width < 600) {
      const menu = page.getByRole("button", { name: "Open navigation menu" });
      const center = (r: { y: number; height: number }) => r.y + r.height / 2;
      const menuBox = (await menu.boundingBox())!;
      expect(Math.abs(center(searchBox) - center(menuBox))).toBeLessThan(3);
      expect(searchBox.x - (menuBox.x + menuBox.width)).toBeGreaterThanOrEqual(8);
    }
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
  await expect(page.getByText("Test item", { exact: true }).first()).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(navigator, "onLine", { configurable: true, value: false }); window.dispatchEvent(new Event("offline")); });
  await page.getByRole("button", { name: "Product actions", exact: true }).click();
  await page.getByRole("link", { name: "Add product", exact: true }).or(page.getByRole("button", { name: "Add product", exact: true })).click();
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
  await expect(page.getByRole("button", { name: "Scan barcode" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("sell-390.png"), fullPage: true });

  // Idle empty search centers icon + label inside the pill without double-rendering native placeholder
  await expect(header.getByTestId("search-centered-prompt")).toHaveAttribute("data-centered", "true");
  await expect(sellSearch).toHaveAttribute("data-centered", "true");
  const placeholderHiddenWhenCentered = await sellSearch.evaluate((el) => {
    const style = getComputedStyle(el, "::placeholder");
    return style.opacity === "0" || style.color === "rgba(0, 0, 0, 0)";
  });
  expect(placeholderHiddenWhenCentered).toBe(true);
  const centeredDelta = await header.getByTestId("search-centered-prompt").evaluate((prompt) => {
    const pill = prompt.parentElement!.getBoundingClientRect();
    const icon = prompt.querySelector("svg")!.getBoundingClientRect();
    const label = prompt.querySelector("span")!.getBoundingClientRect();
    const contentCenter = (icon.left + label.right) / 2;
    const pillCenter = pill.left + pill.width / 2;
    return Math.abs(contentCenter - pillCenter);
  });
  expect(centeredDelta).toBeLessThanOrEqual(2);

  await sellSearch.fill("Test item");
  await expect(header.getByTestId("search-centered-prompt")).toHaveAttribute("data-centered", "false");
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

test("header sync indicator badge and spinner stay circular in compressed search header", async ({ page }, testInfo) => {
  await page.route("**/api/sync/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 15000));
    await route.abort();
  });
  await seedLocalOwner(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("outbox", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore("outbox").put({
        clientId: "sync-ring-fixture",
        businessId: "dashboard-browser-business",
        type: "product",
        status: "pending",
        createdAtLocal: new Date().toISOString(),
        sequence: 1,
        entityId: "fixture-product",
        mutationId: "sync-ring-mutation",
        idempotencyKey: "sync-ring-key",
        payload: {},
      });
    });
    db.close();
  });

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/products");
    const syncBtn = page.getByRole("banner", { name: "Application header" }).getByRole("status", { name: /waiting to save|saving/i });
    await expect(syncBtn).toBeVisible({ timeout: 20000 });

    // Force the worst-case 45deg spin frame so any elliptical distortion shows clearly.
    const geometry = await syncBtn.evaluate((btn) => {
      const badge = btn.firstElementChild as HTMLElement | null;
      const spinner = badge?.querySelector(".animate-spin") as HTMLElement | null;
      if (spinner) {
        spinner.style.animation = "none";
        spinner.style.transform = "rotate(45deg)";
      }
      return {
        btnW: btn.clientWidth,
        btnH: btn.clientHeight,
        badgeW: badge?.offsetWidth ?? 0,
        badgeH: badge?.offsetHeight ?? 0,
        spinnerW: spinner?.offsetWidth ?? 0,
        spinnerH: spinner?.offsetHeight ?? 0,
      };
    });

    expect(geometry.btnH).toBeGreaterThanOrEqual(48);
    expect(geometry.badgeW).toBeGreaterThan(0);
    expect(geometry.badgeW).toBe(geometry.badgeH);
    expect(geometry.badgeW).toBeLessThanOrEqual(geometry.btnW);
    expect(geometry.spinnerW).toBe(geometry.badgeW);
    expect(geometry.spinnerH).toBe(geometry.badgeH);

    await page.getByRole("banner", { name: "Application header" }).screenshot({
      path: testInfo.outputPath(`sync-saving-${width}.png`),
    });
  }
});

test("fluid search text, dashboard metric art, and compact sticky filter bars scale cleanly", async ({ page }, testInfo) => {
  await seedLocalOwner(page);

  // 1. Dashboard artwork grows as viewport widens
  await page.goto("/dashboard");
  const heroArt = page.locator('img[src="/illustrations/retail-store.webp"]');
  await expect(heroArt).toBeVisible({ timeout: 20000 });
  const artSizes: Array<{ hero: number; kpi: number }> = [];
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(100);
    artSizes.push(await page.evaluate(() => ({
      hero: document.querySelector('img[src="/illustrations/retail-store.webp"]')?.getBoundingClientRect().width ?? 0,
      kpi: document.querySelector('img[src="/illustrations/retail-cash.webp"]')?.getBoundingClientRect().width ?? 0,
    })));
  }
  expect(artSizes[0].hero).toBeLessThan(artSizes[1].hero);
  expect(artSizes[1].hero).toBeLessThan(artSizes[2].hero);
  expect(artSizes[0].kpi).toBeLessThan(artSizes[1].kpi);
  expect(artSizes[1].kpi).toBeLessThan(artSizes[2].kpi);
  await page.screenshot({ path: testInfo.outputPath("dashboard-fluid-1280.png"), fullPage: true });

  // 2. Products search text + placeholder scale fluidly; filter buttons match 3-dot height (36px)
  await page.goto("/products");
  const productSearch = page.getByPlaceholder("Search for products");
  await expect(productSearch).toBeVisible({ timeout: 20000 });
  const searchSizes: number[] = [];
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const metrics = await productSearch.evaluate((el) => ({
      input: parseFloat(getComputedStyle(el).fontSize),
      placeholder: parseFloat(getComputedStyle(el, "::placeholder").fontSize),
    }));
    expect(metrics.input).toBeGreaterThanOrEqual(16);
    expect(metrics.placeholder).toBeCloseTo(metrics.input, 1);
    searchSizes.push(metrics.input);
  }
  expect(searchSizes[0]).toBeLessThan(searchSizes[1]);
  expect(searchSizes[1]).toBeLessThan(searchSizes[2]);

  await page.setViewportSize({ width: 390, height: 800 });
  const productRowHeights = await page.evaluate(() => {
    const cat = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("All categories"));
    const status = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === "All");
    const more = document.querySelector('button[aria-label="Manage products"]');
    return [cat, status, more].map((el) => el?.getBoundingClientRect().height ?? 0);
  });
  for (const h of productRowHeights) expect(Math.round(h)).toBe(36);
  await page.screenshot({ path: testInfo.outputPath("products-filters-390.png") });

  // 3. Sales filters share 36px height on one row with Reports, and stay pinned while scrolling
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const now = new Date();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("sales", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (let i = 0; i < 25; i++) {
        const ts = new Date(now.getTime() - i * 3600_000).toISOString();
        tx.objectStore("sales").put({
          id: `sticky-sale-${i}`,
          clientId: `sticky-sale-${i}`,
          businessId: "dashboard-browser-business",
          branchId: "branch-1",
          createdAtLocal: ts,
          createdAt: ts,
          createdByUserId: "owner-1",
          customerId: null,
          items: [{ productId: "p1", productNameSnapshot: "Fixture item", quantity: 1, unitPrice: 500, lineTotal: 500 }],
          subtotal: 500,
          discount: 0,
          total: 500,
          voidedAt: null,
          payments: [{ method: "cash", amount: 500 }],
        });
      }
    });
    db.close();
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/sales");
  await expect(page.getByRole("button", { name: /30 Days/i })).toBeVisible({ timeout: 20000 });
  await expect(page.locator("main a", { hasText: "Reports" })).toBeVisible({ timeout: 20000 });
  const rowStats = await page.evaluate(() => {
    const periodBtn = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("30 Days"));
    const payBtn = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("All payments"));
    const reports = Array.from(document.querySelectorAll("main a")).find((a) => a.textContent?.trim() === "Reports");
    const items = [periodBtn, payBtn, reports].map((el) => {
      const r = el?.getBoundingClientRect();
      return { top: r?.top ?? -1, right: r?.right ?? 0, height: r?.height ?? 0 };
    });
    const scrollBox = payBtn?.parentElement?.getBoundingClientRect();
    return { items, payClipped: scrollBox ? items[1].right > scrollBox.right + 1 : true };
  });
  for (const item of rowStats.items) expect(Math.round(item.height)).toBe(36);
  expect(Math.max(...rowStats.items.map((i) => i.top)) - Math.min(...rowStats.items.map((i) => i.top))).toBeLessThan(1.5);
  expect(rowStats.payClipped).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("sales-filters-top-390.png") });

  await page.locator("main").evaluate((el) => { el.scrollTop = 500; });
  await page.waitForTimeout(100);
  const stickyMetrics = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const periodBtn = Array.from(main.querySelectorAll("button")).find((b) => b.textContent?.includes("30 Days"))!;
    const bar = periodBtn.closest(".sticky")!;
    return { mainTop: main.getBoundingClientRect().top, barTop: bar.getBoundingClientRect().top, scrollTop: main.scrollTop };
  });
  expect(stickyMetrics.scrollTop).toBeGreaterThan(200);
  expect(Math.abs(stickyMetrics.barTop - stickyMetrics.mainTop)).toBeLessThanOrEqual(1.5);
  await page.screenshot({ path: testInfo.outputPath("sales-filters-scrolled-390.png") });

  await page.getByRole("button", { name: /30 Days/i }).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("sales-filters-open-390.png") });

  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Products and Sell horizontal filter bars stick flush beneath the search header while scrolling", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seedLocalOwner(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const now = new Date().toISOString();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["categories", "products"], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (let i = 0; i < 6; i++) {
        tx.objectStore("categories").put({
          id: `cat-sticky-${i}`,
          businessId: "dashboard-browser-business",
          name: `Category ${i + 1}`,
          updatedAt: now,
        });
      }
      for (let i = 0; i < 30; i++) {
        tx.objectStore("products").put({
          id: `sticky-prod-${i}`,
          businessId: "dashboard-browser-business",
          name: `Sticky item ${String(i).padStart(2, "0")}`,
          sku: `STK-${i}`,
          categoryId: `cat-sticky-${i % 6}`,
          unitLabel: "piece",
          costPrice: 100,
          sellPrice: 200,
          version: 1,
          updatedAt: now,
          expiryTracking: "off",
        });
      }
    });
    db.close();
  });

  // Products page: filters + 3-dot bar stick flush under header with 12px gap from search pill
  await page.goto("/products");
  await expect(page.getByRole("button", { name: "Manage products" })).toBeVisible({ timeout: 20000 });
  const prodTopGap = await page.evaluate(() => {
    const search = document.querySelector(".app-header-search")!.getBoundingClientRect();
    const firstFilter = Array.from(document.querySelectorAll("main button")).find((b) => b.textContent?.includes("All categories"))!.getBoundingClientRect();
    return firstFilter.top - search.bottom;
  });
  expect(prodTopGap).toBeGreaterThanOrEqual(8);
  expect(prodTopGap).toBeLessThanOrEqual(14);
  await page.locator("main").evaluate((el) => { el.scrollTop = 500; });
  await page.waitForTimeout(100);
  const prodSticky = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const bar = document.querySelector("[data-sticky-filter-bar]")!;
    return { mainTop: main.getBoundingClientRect().top, barTop: bar.getBoundingClientRect().top, scrollTop: main.scrollTop };
  });
  expect(prodSticky.scrollTop).toBeGreaterThan(200);
  expect(Math.abs(prodSticky.barTop - prodSticky.mainTop)).toBeLessThanOrEqual(1.5);
  await page.screenshot({ path: testInfo.outputPath("products-sticky-scrolled-390.png") });

  // Sell page: horizontal category chips stick flush under header with 12px gap from search pill
  await page.goto("/pos");
  await expect(page.getByRole("button", { name: "All Items" })).toBeVisible({ timeout: 20000 });
  const sellChip = page.getByRole("button", { name: "All Items" });
  expect(Math.round((await sellChip.boundingBox())!.height)).toBe(36);
  const sellTopGap = await page.evaluate(() => {
    const search = document.querySelector(".app-header-search")!.getBoundingClientRect();
    const chip = Array.from(document.querySelectorAll("main button")).find((b) => b.textContent?.trim() === "All Items")!.getBoundingClientRect();
    return chip.top - search.bottom;
  });
  expect(sellTopGap).toBeGreaterThanOrEqual(8);
  expect(sellTopGap).toBeLessThanOrEqual(14);
  await page.locator("main").evaluate((el) => { el.scrollTop = 500; });
  await page.waitForTimeout(100);
  const sellSticky = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const bar = document.querySelector("[data-sticky-filter-bar]")!;
    return { mainTop: main.getBoundingClientRect().top, barTop: bar.getBoundingClientRect().top, scrollTop: main.scrollTop };
  });
  expect(sellSticky.scrollTop).toBeGreaterThan(200);
  expect(Math.abs(sellSticky.barTop - sellSticky.mainTop)).toBeLessThanOrEqual(1.5);
  await page.screenshot({ path: testInfo.outputPath("sell-sticky-scrolled-390.png") });
});

test("Reports period filter menu stays inside the viewport on mobile widths", async ({ page }, testInfo) => {
  await seedLocalOwner(page);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/reports");
    const periodBtn = page.getByRole("button", { name: /This week/i });
    await expect(periodBtn).toBeVisible({ timeout: 20000 });
    await periodBtn.click();
    const listbox = page.getByRole("listbox");
    await expect(listbox).toBeVisible();
    await page.waitForTimeout(300);
    const bounds = await listbox.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, innerWidth: window.innerWidth };
    });
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(bounds.innerWidth);
    if (width === 390) {
      await page.screenshot({ path: testInfo.outputPath("reports-filter-open-390.png") });
    }
  }
});

test("Contacts owing card scrolls away while search and filter pills stick flush under header", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seedLocalOwner(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const now = new Date().toISOString();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["customers", "customerCreditMovements"], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (let i = 0; i < 18; i++) {
        tx.objectStore("customers").put({
          id: `cust-sticky-${i}`,
          businessId: "dashboard-browser-business",
          name: `Customer ${String(i + 1).padStart(2, "0")}`,
          phone: `080300000${String(i).padStart(2, "0")}`,
          notes: "",
          createdAt: now,
          updatedAt: now,
        });
      }
      for (let i = 0; i < 15; i++) {
        tx.objectStore("customerCreditMovements").put({
          id: `credit-sticky-${i}`,
          clientId: `credit-sticky-${i}`,
          businessId: "dashboard-browser-business",
          customerId: `cust-sticky-${i}`,
          amountDelta: 300,
          sourceReferenceId: null,
          createdAtLocal: now,
          createdByUserId: "owner-1",
        });
      }
    });
    db.close();
  });

  await page.goto("/contacts");
  await expect(page.getByText("Money outside (customer debt)")).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: /Who owes you 15/i })).toBeVisible();

  const initial = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const bar = document.querySelector("[data-sticky-filter-bar]")!;
    const owingCard = Array.from(main.querySelectorAll("p")).find((p) => p.textContent?.includes("Money outside"))?.closest("div.rounded-2xl");
    return {
      mainTop: main.getBoundingClientRect().top,
      barTop: bar.getBoundingClientRect().top,
      owingTop: owingCard?.getBoundingClientRect().top ?? -1,
      owingBottom: owingCard?.getBoundingClientRect().bottom ?? -1,
    };
  });
  expect(initial.owingTop).toBeGreaterThanOrEqual(initial.mainTop);
  expect(initial.barTop).toBeGreaterThanOrEqual(initial.owingBottom);

  await page.locator("main").evaluate((el) => { el.scrollTop = 320; });
  await page.waitForTimeout(100);
  const metrics = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const bar = document.querySelector("[data-sticky-filter-bar]")!;
    const owingCard = Array.from(main.querySelectorAll("p")).find((p) => p.textContent?.includes("Money outside"))?.closest("div.rounded-2xl");
    return {
      mainTop: main.getBoundingClientRect().top,
      barTop: bar.getBoundingClientRect().top,
      owingBottom: owingCard?.getBoundingClientRect().bottom ?? -1,
      scrollTop: main.scrollTop,
    };
  });
  expect(metrics.scrollTop).toBeGreaterThan(200);
  expect(metrics.owingBottom).toBeLessThanOrEqual(metrics.mainTop + 1);
  expect(Math.abs(metrics.barTop - metrics.mainTop)).toBeLessThanOrEqual(1.5);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(250);
  await page.screenshot({ path: testInfo.outputPath("contacts-sticky-scrolled-390.png") });

  await page.locator("main").evaluate((el) => { el.scrollTop = 0; });
  await page.waitForTimeout(100);
  const restored = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const bar = document.querySelector("[data-sticky-filter-bar]")!;
    const owingCard = Array.from(main.querySelectorAll("p")).find((p) => p.textContent?.includes("Money outside"))?.closest("div.rounded-2xl");
    return {
      mainTop: main.getBoundingClientRect().top,
      barTop: bar.getBoundingClientRect().top,
      owingTop: owingCard?.getBoundingClientRect().top ?? -1,
      owingBottom: owingCard?.getBoundingClientRect().bottom ?? -1,
      scrollTop: main.scrollTop,
    };
  });
  expect(restored.scrollTop).toBe(0);
  expect(restored.owingTop).toBeGreaterThanOrEqual(restored.mainTop);
  expect(restored.barTop).toBeGreaterThanOrEqual(restored.owingBottom);
  await page.screenshot({ path: testInfo.outputPath("contacts-sticky-top-390.png") });
});

test("Add and Edit product forms keep compact photo row above name and single-line actions", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seedLocalOwner(page);

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/products/new");
    const photoSection = page.locator('section[aria-label="Product photo"]');
    await expect(photoSection).toBeVisible({ timeout: 20000 });

    const addInput = photoSection.getByLabel("Add image");
    expect(await addInput.getAttribute("capture")).toBeNull();
    await expect(photoSection.getByLabel("Take photo")).toHaveCount(0);

    const addMetrics = await page.evaluate(() => {
      const photo = document.querySelector('section[aria-label="Product photo"]')!;
      const nameInput = document.querySelector("#field-product-name")!;
      const labels = Array.from(photo.querySelectorAll("label"));
      const thumb = photo.querySelector('[aria-label^="Image for"]')!;
      const center = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2;
      };
      const footerBtns = Array.from(document.querySelectorAll('[data-testid="product-form-actions"] button'));
      const footerRects = footerBtns.map((b) => ({
        text: b.textContent?.trim(),
        height: b.getBoundingClientRect().height,
        right: b.getBoundingClientRect().right,
        bottom: b.getBoundingClientRect().bottom,
        top: b.getBoundingClientRect().top,
      }));
      return {
        photoHeight: photo.getBoundingClientRect().height,
        photoBottom: photo.getBoundingClientRect().bottom,
        nameTop: nameInput.getBoundingClientRect().top,
        thumbCenter: center(thumb),
        labelCenters: labels.map(center),
        labelHeights: labels.map((l) => l.getBoundingClientRect().height),
        footerRects,
        viewportHeight: window.innerHeight,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
      };
    });

    expect(addMetrics.overflowX).toBe(false);
    expect(addMetrics.photoHeight).toBeLessThanOrEqual(52);
    expect(addMetrics.photoBottom).toBeLessThanOrEqual(addMetrics.nameTop);
    for (const c of addMetrics.labelCenters) {
      expect(Math.abs(c - addMetrics.thumbCenter)).toBeLessThanOrEqual(1.5);
    }
    for (const h of addMetrics.labelHeights) {
      expect(h).toBeLessThanOrEqual(50);
    }
    for (const btn of addMetrics.footerRects) {
      expect(btn.height).toBeLessThanOrEqual(48);
      expect(btn.right).toBeLessThanOrEqual(width + 1);
      expect(btn.top).toBeGreaterThanOrEqual(0);
      expect(btn.bottom).toBeLessThanOrEqual(addMetrics.viewportHeight + 1);
    }

    await page.screenshot({ path: testInfo.outputPath(`add-product-${width}.png`) });
  }

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/products/fixture-product");
  const editPhoto = page.locator('section[aria-label="Product photo"]');
  await expect(editPhoto).toBeVisible({ timeout: 20000 });
  expect(await editPhoto.getByLabel("Add image").getAttribute("capture")).toBeNull();
  await expect(editPhoto.getByLabel("Take photo")).toHaveCount(0);

  const editMetrics = await page.evaluate(() => {
    const photo = document.querySelector('section[aria-label="Product photo"]')!;
    const nameInput = document.querySelector("#field-product-name")!;
    return {
      photoHeight: photo.getBoundingClientRect().height,
      photoBottom: photo.getBoundingClientRect().bottom,
      nameTop: nameInput.getBoundingClientRect().top,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(editMetrics.overflowX).toBe(false);
  expect(editMetrics.photoHeight).toBeLessThanOrEqual(52);
  expect(editMetrics.photoBottom).toBeLessThanOrEqual(editMetrics.nameTop);
  await page.screenshot({ path: testInfo.outputPath("edit-product-390.png") });
});

test("Alerts page pins switching tabs to page header with filters stacked directly beneath while scrolling", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seedLocalOwner(page);
  await seedSupabaseSession(page);
  await page.route("**/api/broadcasts**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        viewerId: "dashboard-browser-test",
        broadcasts: [
          {
            id: "msg-direct-1",
            scope: "direct",
            title: "Welcome Ada",
            content: "Personalized message for your shop.",
            priority: 0,
            created_at: new Date().toISOString(),
          },
          {
            id: "msg-broadcast-1",
            scope: "all",
            title: "System update",
            content: "Offline sync improvements are live.",
            priority: 0,
            created_at: new Date(Date.now() - 60_000).toISOString(),
          },
        ],
        nextCursor: null,
      }),
    }),
  );

  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const now = new Date().toISOString();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["products", "stockMovements"], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (let i = 0; i < 16; i++) {
        const pid = `alert-sticky-prod-${i}`;
        tx.objectStore("products").put({
          id: pid,
          businessId: "dashboard-browser-business",
          name: `Low item ${String(i + 1).padStart(2, "0")}`,
          sku: `AL-${i}`,
          categoryId: "cat-1",
          unitLabel: "piece",
          costPrice: 100,
          sellPrice: 200,
          version: 1,
          updatedAt: now,
          expiryTracking: "off",
        });
        tx.objectStore("stockMovements").put({
          id: `mov-alert-${i}`,
          clientId: `mov-alert-${i}`,
          businessId: "dashboard-browser-business",
          branchId: "fixture-branch",
          productId: pid,
          quantityDelta: 1,
          source: "initial_stock",
          sourceReferenceId: null,
          reasonCode: null,
          createdAt: now,
          createdAtLocal: now,
          createdByUserId: "dashboard-browser-test",
        });
      }
    });
    db.close();
  });

  await page.goto("/alerts");
  const alertsTab = page.getByRole("tab", { name: /^Alerts/i });
  const messagesTab = page.getByRole("tab", { name: /^Messages/i });
  await expect(alertsTab).toBeVisible({ timeout: 20000 });
  await expect(messagesTab).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("alerts-tabs-top-390.png") });

  await page.locator("main").evaluate((el) => { el.scrollTop = 400; });
  await page.waitForTimeout(100);
  const stickyMetrics = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const bar = document.querySelector("[data-sticky-filter-bar]")!;
    const tabBar = document.querySelector("[data-alerts-tab-bar]")!.getBoundingClientRect();
    const filterRow = document.querySelector("[data-alerts-filter-row]")!.getBoundingClientRect();
    return {
      scrollTop: main.scrollTop,
      mainTop: main.getBoundingClientRect().top,
      barTop: bar.getBoundingClientRect().top,
      tabBottom: tabBar.bottom,
      filterTop: filterRow.top,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(stickyMetrics.overflowX).toBe(false);
  expect(stickyMetrics.scrollTop).toBeGreaterThan(200);
  expect(Math.abs(stickyMetrics.barTop - stickyMetrics.mainTop)).toBeLessThanOrEqual(1.5);
  expect(stickyMetrics.filterTop).toBeGreaterThanOrEqual(stickyMetrics.tabBottom - 0.5);
  expect(stickyMetrics.filterTop - stickyMetrics.tabBottom).toBeLessThanOrEqual(12);
  await page.screenshot({ path: testInfo.outputPath("alerts-tabs-scrolled-390.png") });

  await messagesTab.click();
  await expect(messagesTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: /^Direct/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Broadcasts/i })).toBeVisible();
  const messagesPanel = page.getByRole("tabpanel", { name: "Messages list" });
  await expect(messagesPanel.getByText("Welcome Ada")).toBeVisible();
  await expect(messagesPanel.getByText("System update")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("alerts-messages-390.png") });

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
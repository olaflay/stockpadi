import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

async function seedPosCatalog(page: import("@playwright/test").Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const now = new Date().toISOString();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["branches", "products", "stockMovements", "customers"], "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);

        tx.objectStore("branches").put({
          id: "fixture-branch",
          businessId: "dashboard-browser-business",
          name: "Main Branch",
          isPrimary: true,
          isActive: true,
          updatedAt: now,
        });

        tx.objectStore("customers").put({
          id: "fixture-cust-1",
          businessId: "dashboard-browser-business",
          name: "Ada Obi",
          phone: "08031234567",
          updatedAt: now,
        });
        tx.objectStore("customers").put({
          id: "fixture-cust-2",
          businessId: "dashboard-browser-business",
          name: "Tunde Balogun",
          phone: "08029876543",
          updatedAt: now,
        });

        const items = [
          {
            id: "pos-big-item",
            sku: "BIG-1",
            name: "Indomie Instant Noodles Super Pack Chicken Flavour 120g Carton",
            sellPrice: 99_999_999.99,
            stock: 5,
          },
          ...Array.from({ length: 14 }, (_, i) => ({
            id: `pos-item-${i}`,
            sku: `POS-${i}`,
            name: `Retail Item ${String(i + 1).padStart(2, "0")}`,
            sellPrice: 500 + i * 50,
            stock: 20,
          })),
        ];

        for (const item of items) {
          tx.objectStore("products").put({
            id: item.id,
            businessId: "dashboard-browser-business",
            sku: item.sku,
            barcode: `600000000${item.sku}`,
            name: item.name,
            unitLabel: "piece",
            costPrice: Math.round(item.sellPrice * 0.7),
            sellPrice: item.sellPrice,
            expiryTracking: "off",
            expiryDate: null,
            lowStockThreshold: 2,
            version: 1,
            updatedAt: now,
          });
          tx.objectStore("stockMovements").put({
            id: `mv-${item.id}`,
            clientId: `mv-${item.id}`,
            businessId: "dashboard-browser-business",
            branchId: "fixture-branch",
            productId: item.id,
            quantityDelta: item.stock,
            source: "initial_stock",
            sourceReferenceId: null,
            reasonCode: null,
            createdAtLocal: now,
            createdAt: now,
            createdByUserId: "dashboard-browser-test",
          });
        }
      });
    } finally {
      db.close();
    }
  });
}

test("mobile POS flow: floating cart, hold limit, resume confirm, scroll clearance, large total, reduced motion, double-tap safety", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 800 });
  await seedLocalOwner(page);
  await seedPosCatalog(page);

  await page.goto("/pos");
  await expect(page.getByText("Retail Item 01")).toBeVisible({ timeout: 20000 });

  // Add item with large price & long name
  await page.getByRole("button", { name: /Indomie Instant Noodles Super Pack/i }).click();
  const cartTrigger = page.getByRole("button", { name: /Open cart with 1 item totaling/i });
  await expect(cartTrigger).toBeVisible();
  // formatCurrency rounds display to whole naira, verifying every digit renders cleanly without truncation.
  await expect(cartTrigger).toContainText("100,000,000");

  // Reduced motion: count-pop badge has animationName === "none"
  const badgeAnim = await page.evaluate(() => {
    const el = document.querySelector(".animate-count-pop");
    return el ? getComputedStyle(el).animationName : "none";
  });
  expect(badgeAnim).toBe("none");

  await page.screenshot({ path: testInfo.outputPath("pos-mobile-cart-390.png") });
  const wideCartWidth = (await cartTrigger.boundingBox())!.width;

  // Open Sale options menu (left side of Review cart card), hold sale
  const optionsBtn = page.getByRole("button", { name: "Sale options" });
  const optionsBox = (await optionsBtn.boundingBox())!;
  const cartBox = (await cartTrigger.boundingBox())!;
  expect(optionsBox.x).toBeLessThan(cartBox.x);
  await optionsBtn.click();
  await expect(page.getByRole("menu", { name: "Sale actions" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("pos-mobile-menu-390.png") });
  await page.getByRole("menuitem", { name: /Hold sale/i }).click();

  await expect(page.getByRole("button", { name: /Open 1 held sale/i })).toBeVisible();

  // Add another item, verify Hold sale is disabled while 1 sale is held
  await page.getByRole("button", { name: /Add Retail Item 01 for/i }).click();
  await page.getByRole("button", { name: "Sale options" }).click();
  await expect(page.getByRole("menuitem", { name: /Hold sale/i })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "Sale actions" })).toBeHidden();

  // Resume held sale with non-empty active cart asks confirmation; Keep current preserves cart
  await page.getByRole("button", { name: /Open 1 held sale/i }).click();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Replace current sale?")).toBeVisible();
  await page.getByRole("button", { name: "Keep current" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /Open cart with 1 item totaling ₦500/i })).toBeVisible();
  const compactCartWidth = (await page.getByRole("button", { name: /Open cart with 1 item totaling ₦500/i }).boundingBox())!.width;
  expect(compactCartWidth).toBeLessThan(wideCartWidth - 20);
  await page.screenshot({ path: testInfo.outputPath("pos-mobile-held-and-cart-light-390.png") });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(200);
  await page.screenshot({ path: testInfo.outputPath("pos-mobile-held-and-cart-dark-390.png") });
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });

  // Scroll to bottom row: last product must stay clear above held pill + floating cart card + FAB
  await page.locator("main").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(150);
  const clearance = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll("main ul li")).filter(
      (li) => li.textContent?.includes("Retail Item 14")
    );
    const last = items[items.length - 1];
    const floating = document.querySelector(".pos-mobile-review-bar");
    return {
      lastBottom: last?.getBoundingClientRect().bottom ?? 9999,
      floatingTop: floating?.getBoundingClientRect().top ?? 0,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(clearance.overflowX).toBe(false);
  expect(clearance.lastBottom).toBeLessThanOrEqual(clearance.floatingTop + 2);

  // Navigate Cart -> Payment (check clean tab label without clipped currency)
  await page.getByRole("button", { name: /Open cart with 1 item totaling ₦500/i }).click();
  await expect(page.getByRole("radio", { name: "Payment", exact: true })).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(150);
  const cartFooterBox = await page.getByRole("button", { name: "Continue to payment" }).boundingBox();
  expect(cartFooterBox).not.toBeNull();
  expect(cartFooterBox!.y + cartFooterBox!.height).toBeLessThanOrEqual(844 - 16);
  await page.screenshot({ path: testInfo.outputPath("pos-cart-dark-390.png") });

  await page.getByRole("button", { name: "Continue to payment" }).click();
  await page.waitForTimeout(350);
  const payBtnBox = await page.getByRole("button", { name: "Complete sale" }).boundingBox();
  expect(payBtnBox).not.toBeNull();
  expect(payBtnBox!.y + payBtnBox!.height).toBeLessThanOrEqual(844 - 16);
  await page.screenshot({ path: testInfo.outputPath("pos-payment-cash-dark-390.png") });

  // Verify Credit step reveal shows saved customers immediately without typing, and Add new collapses payment methods
  await page.getByRole("button", { name: /Credit/i }).click();
  await expect(page.getByText("Customer owing")).toBeVisible();
  await expect(page.getByRole("button", { name: /Ada Obi/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Tunde Balogun/i })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("pos-payment-credit-dark-390.png") });
  await page.getByRole("button", { name: "Add new debtor for credit" }).click();
  const addCustomerDialog = page.getByRole("dialog", { name: "Add customer" });
  await expect(addCustomerDialog).toBeVisible();
  const addSelectBox = await addCustomerDialog.getByRole("button", { name: "Add & select" }).boundingBox();
  expect(addSelectBox).not.toBeNull();
  expect(addSelectBox!.y + addSelectBox!.height).toBeLessThanOrEqual(844 - 16);
  await page.screenshot({ path: testInfo.outputPath("pos-payment-add-customer-dark-390.png") });
  // Closing with Escape returns straight to Credit without losing payment state
  await page.keyboard.press("Escape");
  await expect(addCustomerDialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Ada Obi/i })).toBeVisible();
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: testInfo.outputPath("pos-payment-credit-light-390.png") });
  await page.getByRole("button", { name: "Cash", exact: true }).click();
  await page.waitForTimeout(150);

  // Double-tap Complete sale rapidly -> exactly 1 new sale & 1 new outbox row
  const completeBtn = page.getByRole("button", { name: "Complete sale" });
  await expect(completeBtn).toBeEnabled();
  await page.evaluate(() => {
    const btn = document.querySelector("#tour-pos-checkout") as HTMLButtonElement | null;
    btn?.click();
    btn?.click();
  });
  await expect(page.getByText(/Sale completed/i)).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: testInfo.outputPath("pos-payment-toast-390.png") });

  const counts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const sales = await new Promise<number>((res) => {
      const req = db.transaction("sales", "readonly").objectStore("sales").count();
      req.onsuccess = () => res(req.result);
    });
    const outbox = await new Promise<number>((res) => {
      const req = db.transaction("outbox", "readonly").objectStore("outbox").count();
      req.onsuccess = () => res(req.result);
    });
    db.close();
    return { sales, outbox };
  });
  // seedLocalOwner already seeds 1 sale ("fixture-sale"), so total must be 2 (not 3).
  expect(counts.sales).toBe(2);
  expect(counts.outbox).toBe(1);
});

test("desktop POS split view hides mobile floating cart and confirms Cancel", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await seedLocalOwner(page);
  await seedPosCatalog(page);

  await page.goto("/pos");
  await expect(page.getByText("Retail Item 01")).toBeVisible({ timeout: 20000 });

  await page.getByRole("button", { name: /Add Retail Item 01 for/i }).click();
  const cartAside = page.getByRole("complementary", { name: "Current sale cart" });
  await expect(cartAside).toBeVisible();
  await expect(cartAside).toContainText("Retail Item 01");

  const mobileBarVisible = await page.evaluate(() => {
    const bar = document.querySelector(".pos-mobile-review-bar");
    return bar ? getComputedStyle(bar).display !== "none" : false;
  });
  expect(mobileBarVisible).toBe(false);

  await page.screenshot({ path: testInfo.outputPath("pos-desktop-split-1280.png") });

  // Cancel asks confirmation and keeps items when declined
  await cartAside.getByRole("button", { name: "Cancel sale" }).click();
  await expect(page.getByText("Cancel current sale?")).toBeVisible();
  await page.getByRole("button", { name: "Keep items" }).click();
  await expect(cartAside).toContainText("Retail Item 01");

  await cartAside.getByRole("button", { name: "Cancel sale" }).click();
  await page.getByRole("button", { name: "Cancel sale" }).last().click();
  await expect(cartAside).toContainText("Tap products on the left");
});

test("motion-enabled mobile Sell keeps Held sale and Review cart pinned to viewport above Camera FAB while scrolling", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 800 });
  await seedLocalOwner(page);
  await seedPosCatalog(page);

  await page.goto("/pos");
  await expect(page.getByText("Retail Item 01")).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(350);

  // Add item -> hold sale (0 items in cart, 1 held sale): Held sale must sit above Camera FAB even at scrollTop=0
  await page.getByRole("button", { name: /Add Retail Item 01 for/i }).click();
  await page.getByRole("button", { name: "Sale options" }).click();
  await page.getByRole("menuitem", { name: /Hold sale/i }).click();

  const heldBtn = page.getByRole("button", { name: /Open 1 held sale/i });
  const fabBtn = page.getByRole("button", { name: "Scan barcode" });
  await expect(heldBtn).toBeVisible();
  await expect(fabBtn).toBeVisible();

  const heldOnlyBefore = await page.evaluate(() => {
    const held = document.querySelector('[data-pos-floating-stack]')!.getBoundingClientRect();
    const fab = document.querySelector('button[aria-label="Scan barcode"]')!.getBoundingClientRect();
    return { stackBottom: held.bottom, stackTop: held.top, fabTop: fab.top, innerH: window.innerHeight };
  });
  expect(heldOnlyBefore.stackBottom).toBeLessThanOrEqual(heldOnlyBefore.fabTop);
  expect(heldOnlyBefore.stackBottom).toBeLessThanOrEqual(heldOnlyBefore.innerH);

  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: testInfo.outputPath("pos-fixed-held-only-dark-390.png") });

  // Scroll down: Held sale must stay pinned to the exact same viewport Y coordinate
  await page.locator("main").evaluate((el) => { el.scrollTop = 350; });
  await page.waitForTimeout(150);
  const heldOnlyAfter = await page.evaluate(() => {
    const held = document.querySelector('[data-pos-floating-stack]')!.getBoundingClientRect();
    const scrollTop = document.querySelector("main")!.scrollTop;
    return { stackTop: held.top, scrollTop };
  });
  expect(heldOnlyAfter.scrollTop).toBeGreaterThan(200);
  expect(Math.abs(heldOnlyAfter.stackTop - heldOnlyBefore.stackTop)).toBeLessThanOrEqual(1.5);

  // Scroll back to top, add 2nd active item -> both Held sale + Review cart stay pinned above Camera FAB while scrolling
  await page.locator("main").evaluate((el) => { el.scrollTop = 0; });
  await page.getByRole("button", { name: /Add Retail Item 02 for/i }).click();
  await page.waitForTimeout(200);

  const bothBefore = await page.evaluate(() => {
    const stack = document.querySelector('[data-pos-floating-stack]')!.getBoundingClientRect();
    const fab = document.querySelector('button[aria-label="Scan barcode"]')!.getBoundingClientRect();
    return { stackTop: stack.top, stackBottom: stack.bottom, fabTop: fab.top, innerH: window.innerHeight };
  });
  expect(bothBefore.stackBottom).toBeLessThanOrEqual(bothBefore.fabTop);
  expect(bothBefore.stackBottom).toBeLessThanOrEqual(bothBefore.innerH);
  await page.screenshot({ path: testInfo.outputPath("pos-fixed-both-top-dark-390.png") });

  await page.locator("main").evaluate((el) => { el.scrollTop = 350; });
  await page.waitForTimeout(150);
  const bothAfter = await page.evaluate(() => {
    const stack = document.querySelector('[data-pos-floating-stack]')!.getBoundingClientRect();
    return { stackTop: stack.top, scrollTop: document.querySelector("main")!.scrollTop };
  });
  expect(bothAfter.scrollTop).toBeGreaterThan(200);
  expect(Math.abs(bothAfter.stackTop - bothBefore.stackTop)).toBeLessThanOrEqual(1.5);
  await page.screenshot({ path: testInfo.outputPath("pos-fixed-both-scrolled-dark-390.png") });
});

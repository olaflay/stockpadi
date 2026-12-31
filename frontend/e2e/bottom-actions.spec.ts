import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

test.describe("Sticky & fixed bottom action bars across routes and viewports", () => {
  test("stays flush at viewport or split-pane bottom with zero nav overlap and zero overflow", async ({ page }, testInfo) => {
    test.slow();
    await seedLocalOwner(page);

    async function measure(buttonLabel: string, scroll?: { main?: number; aside?: number }) {
      return await page.evaluate(({ label, scroll }) => {
        const main = document.querySelector("main.app-shell-main");
        const aside = document.querySelector("aside.split-detail-pane");
        if (scroll?.main !== undefined && main) main.scrollTop = scroll.main;
        if (scroll?.aside !== undefined && aside) aside.scrollTop = scroll.aside;

        const btn = Array.from(document.querySelectorAll("button, a")).find(
          (el) => el.textContent?.trim().includes(label) && (el as HTMLElement).offsetParent !== null,
        );
        const bar = btn?.closest("[data-bottom-action-bar], [data-sticky-inline-actions]");
        const nav = document.querySelector("nav[data-bottom-nav]");
        const navStyle = nav ? getComputedStyle(nav) : null;
        const navRect = nav && navStyle?.display !== "none" && navStyle?.opacity !== "0" ? nav.getBoundingClientRect() : null;
        const barRect = bar?.getBoundingClientRect() ?? btn?.getBoundingClientRect() ?? null;
        const asideRect = aside?.getBoundingClientRect() ?? null;
        const mainRect = main?.getBoundingClientRect() ?? null;

        return {
          viewport: { w: window.innerWidth, h: window.innerHeight },
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          btnRect: btn ? btn.getBoundingClientRect().toJSON() : null,
          barRect: barRect ? barRect.toJSON() : null,
          navRect: navRect ? navRect.toJSON() : null,
          asideRect: asideRect ? asideRect.toJSON() : null,
          mainRect: mainRect ? mainRect.toJSON() : null,
        };
      }, { label: buttonLabel, scroll });
    }

    // 1. Add product standalone @ 320px (zero overflow) and 390px (scrolled & unscrolled)
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/products/new");
    await expect(page.getByRole("button", { name: "Save product", exact: true })).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(300);
    const add320 = await measure("Save product");
    expect(add320.overflowX).toBe(false);
    expect(add320.barRect.bottom).toBeLessThanOrEqual(640 + 1);
    expect(add320.barRect.bottom).toBeGreaterThanOrEqual(638);
    expect(add320.navRect).toBeNull();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const add390Scrolled = await measure("Save product", { main: 220 });
    expect(add390Scrolled.btnRect.top).toBeGreaterThanOrEqual(0);
    expect(add390Scrolled.btnRect.bottom).toBeLessThanOrEqual(844);
    expect(add390Scrolled.barRect.bottom).toBeGreaterThanOrEqual(842);
    await page.screenshot({ path: testInfo.outputPath("add-product-fixed-390.png") });

    // 2. Edit product standalone @ 390px and 768px (no dead side gutter!)
    await page.goto("/products/fixture-product");
    await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(300);
    const edit390 = await measure("Save changes", { main: 200 });
    expect(edit390.btnRect.bottom).toBeLessThanOrEqual(844);
    expect(edit390.barRect.bottom).toBeGreaterThanOrEqual(842);
    expect(edit390.navRect).toBeNull();

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(250);
    const edit768 = await measure("Save changes");
    expect(edit768.mainRect.left).toBe(0);
    expect(edit768.navRect).toBeNull();
    expect(edit768.barRect.bottom).toBeGreaterThanOrEqual(1022);
    await page.screenshot({ path: testInfo.outputPath("edit-product-fixed-768.png") });

    // 3. Split-view inline Add & Edit product @ 1280x720 (sticky flush with aside bottom while scrolling)
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/products?panel=new");
    await expect(page.getByRole("complementary", { name: "Selected product details" }).getByRole("button", { name: "Save product", exact: true })).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(300);
    const splitAddMid = await measure("Save product", { aside: 140 });
    expect(Math.abs(splitAddMid.barRect.bottom - splitAddMid.asideRect.bottom)).toBeLessThanOrEqual(1.5);
    await page.screenshot({ path: testInfo.outputPath("add-product-split-fixed-1280.png") });

    await page.goto("/products?selected=fixture-product&panel=edit");
    await expect(page.getByRole("complementary", { name: "Selected product details" }).getByRole("button", { name: "Save changes", exact: true })).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(300);
    const splitEditMid = await measure("Save changes", { aside: 140 });
    expect(Math.abs(splitEditMid.barRect.bottom - splitEditMid.asideRect.bottom)).toBeLessThanOrEqual(1.5);
    await page.screenshot({ path: testInfo.outputPath("edit-product-split-fixed-1280.png") });

    // Seed businessProfile so Business settings renders its editable form
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("stockpadi");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(["businessProfile"], "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          tx.objectStore("businessProfile").put({
            id: "dashboard-browser-business",
            businessId: "dashboard-browser-business",
            name: "Fixture Shop",
            businessTypeId: "general_retail",
            currency: "NGN",
          });
        });
      } finally {
        db.close();
      }
    });

    // 4. Sibling forms & screens @ 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    for (const check of [
      { url: "/expenses/new", label: "Save expense", expectNav: false },
      { url: "/settings/business", label: "Save changes", expectNav: false },
      { url: "/purchases/new", label: "Save delivery", expectNav: false },
      { url: "/sales/fixture-sale", label: "Share receipt", expectNav: true },
      { url: "/sales/fixture-sale/share", label: "Share PDF", expectNav: true },
      { url: "/welcome", label: "Add product & try a sale", expectNav: false },
    ]) {
      await page.goto(check.url);
      await expect(page.getByRole(check.url === "/sales/fixture-sale" ? "link" : "button", { name: check.label })).toBeVisible({ timeout: 20000 });
      await page.waitForTimeout(300);
      const m = await measure(check.label);
      expect(m.overflowX).toBe(false);
      expect(m.barRect.bottom).toBeLessThanOrEqual(844 + 1);
      if (check.expectNav) {
        expect(m.navRect).not.toBeNull();
        expect(m.barRect.bottom).toBeLessThanOrEqual(m.navRect.top + 2);
      } else {
        expect(m.navRect).toBeNull();
        expect(m.barRect.bottom).toBeGreaterThanOrEqual(842);
      }
    }

    // 5. Update stock dirty save bar @ 390px and 1280px
    await page.goto("/purchases/update-stock");
    const stockInput = page.locator('input[type="number"]').first();
    await stockInput.waitFor({ timeout: 20000 });
    await stockInput.fill("25");
    await page.waitForTimeout(300);
    const update390 = await measure("Save 1 change");
    expect(update390.barRect.bottom).toBeLessThanOrEqual(update390.navRect.top + 2);
    expect(update390.btnRect.top).toBeGreaterThan(600);
    await page.screenshot({ path: testInfo.outputPath("update-stock-fixed-390.png") });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(250);
    const update1280 = await measure("Save 1 change");
    expect(update1280.barRect.left).toBeGreaterThanOrEqual(update1280.navRect.right - 1);
    expect(update1280.barRect.bottom).toBeGreaterThanOrEqual(718);
  });
});

import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

test("Home has compact actions and decorative artwork without covering controls", async ({ page }, testInfo) => {
  await seedLocalOwner(page);
  await page.goto("/dashboard");
  const card = page.getByRole("region", { name: "Today's sales" });
  await expect(card).toBeVisible();
  const image = card.locator('img[src="/illustrations/retail-store.webp"]');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const cta = card.getByRole("link");
  expect((await cta.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  const corners = await card.evaluate((el) => {
    const outer = parseFloat(getComputedStyle(el).borderTopLeftRadius);
    const inset = parseFloat(getComputedStyle(el).paddingLeft);
    const inner = parseFloat(getComputedStyle(el.querySelector("a")!).borderTopLeftRadius);
    return { outer, inset, inner };
  });
  expect(corners.outer - corners.inner).toBeCloseTo(corners.inset, 0);
  expect((await image.boundingBox())!.y + (await image.boundingBox())!.height).toBeLessThanOrEqual((await cta.boundingBox())!.y);
  const quickActions = page.getByRole("region", { name: "Quick actions" });
  const boxes = await quickActions.locator("a,button").evaluateAll(nodes => nodes.map(n => { const r=n.getBoundingClientRect(); return {top:r.top,bottom:r.bottom,shadow:getComputedStyle(n).boxShadow}; }));
  expect(boxes.length).toBeGreaterThan(0);
  const viewportWidth = page.viewportSize()?.width ?? 1280;
  if (viewportWidth < 1200) {
    expect(Math.max(...boxes.map(b=>b.top))-Math.min(...boxes.map(b=>b.top))).toBeLessThan(2);
  }
  expect(boxes.every(b => b.shadow === "none")).toBe(true);
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: /Home/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("home.png"), fullPage:true });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(250);
  await page.screenshot({ path: testInfo.outputPath("home-dark.png"), fullPage:true });
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });

  // Verify large totals and breakdowns wrap inside the left column without overlapping the storefront image.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("stockpadi");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const now = new Date().toISOString();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("sales", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore("sales").put({
        id: "large-figure-check",
        clientId: "large-figure-check",
        businessId: "dashboard-browser-business",
        branchId: "branch-1",
        createdAtLocal: now,
        createdAt: now,
        createdByUserId: "owner-1",
        customerId: null,
        items: [{ productId: "p1", productNameSnapshot: "Bulk carton", quantity: 148, unitPrice: 84127, lineTotal: 12450800 }],
        subtotal: 12450800,
        discount: 0,
        total: 12450800,
        voidedAt: null,
        payments: [{ method: "cash", amount: 9200000 }, { method: "credit", amount: 3250800 }],
      });
    });
    db.close();
  });
  await page.reload();
  await expect(page.getByRole("region", { name: "Today's sales" }).getByText(/12,45[01]/)).toBeVisible({ timeout: 20000 });
  const overlap = await page.getByRole("region", { name: "Today's sales" }).evaluate((el) => {
    const img = el.querySelector('img[src="/illustrations/retail-store.webp"]')!.getBoundingClientRect();
    const list = el.querySelector("ul")!.getBoundingClientRect();
    const total = el.querySelector("p.font-number")!.getBoundingClientRect();
    return { listRight: list.right, totalRight: total.right, imgLeft: img.left, imgBottom: img.bottom, ctaTop: el.querySelector("a")!.getBoundingClientRect().top };
  });
  expect(overlap.listRight).toBeLessThanOrEqual(overlap.imgLeft + 1);
  expect(overlap.totalRight).toBeLessThanOrEqual(overlap.imgLeft + 1);
  expect(overlap.imgBottom).toBeLessThanOrEqual(overlap.ctaTop + 1);
  await page.screenshot({ path: testInfo.outputPath("home-large-numbers.png") });

  // Switch to an empty past day: calm read-only state, never "Make first sale", and live KPIs labeled clearly
  const past = new Date();
  past.setDate(past.getDate() - 2);
  const pastKey = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, "0")}-${String(past.getDate()).padStart(2, "0")}`;
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.getByLabel("Sales date").fill(pastKey);
  await expect(page.getByText(/Past day · read-only/)).toBeVisible();
  await expect(page.getByText(/No sales recorded on/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Make first sale" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Back to today" })).toBeVisible();
  await expect(page.getByText("Today · after expenses")).toBeVisible();
  await page.waitForTimeout(150);
  await page.screenshot({ path: testInfo.outputPath("home-past-day-empty-dark.png") });
});

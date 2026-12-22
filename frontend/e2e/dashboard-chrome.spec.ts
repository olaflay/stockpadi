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
  expect(Math.max(...boxes.map(b=>b.top))-Math.min(...boxes.map(b=>b.top))).toBeLessThan(2);
  expect(boxes.every(b => b.shadow === "none")).toBe(true);
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: /Home/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("home.png"), fullPage:true });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.screenshot({ path: testInfo.outputPath("home-dark.png"), fullPage:true });
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });
});

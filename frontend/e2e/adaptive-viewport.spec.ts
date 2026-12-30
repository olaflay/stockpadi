import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

test.describe("Adaptive viewport architecture (ADR 0002)", () => {
  test("phone portrait, phone landscape, tablet rail, right-side preference, laptop 3-pane, and resize state continuity", async ({ page }, testInfo) => {
    test.slow();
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

    // Tablet rail opens full sidebar navigation cleanly via Expand sidebar (with Settings & secondary links inline)
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await page.waitForTimeout(220);
    const expandedBox = (await phoneNav.boundingBox())!;
    expect(expandedBox.width).toBeGreaterThanOrEqual(240);
    await expect(page.locator("#side-nav-secondary").getByRole("link", { name: "Expenses" })).toBeVisible();
    await expect(page.locator("nav[data-bottom-nav]").getByRole("link", { name: "Settings" })).toBeVisible();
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

    // 3. Laptop (1280x720): navigate before resizing so /products/[id] wide redirect cannot race with /dashboard
    await page.goto("/dashboard");
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.getByRole("region", { name: "Today's sales" })).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(150);
    const laptopNavBox = (await page.locator("nav[data-bottom-nav]").boundingBox())!;
    expect(laptopNavBox.x).toBe(0);
    expect(laptopNavBox.width).toBeGreaterThanOrEqual(220);
    await expect(page.locator("nav[data-bottom-nav]").getByRole("link", { name: "Debtors" })).toBeVisible();
    await expect(page.locator("nav[data-bottom-nav]").getByRole("link", { name: /Contacts/i })).toHaveCount(0);
    const collapseBtn = page.locator("nav[data-bottom-nav]").getByRole("button", { name: "Collapse sidebar" });
    await expect(collapseBtn).toBeVisible();
    const collapseGeometry = await collapseBtn.evaluate((btn) => {
      const btnRect = btn.getBoundingClientRect();
      const svgRect = btn.querySelector("svg")!.getBoundingClientRect();
      const homePill = btn.closest("nav")!.querySelector(".app-nav-pill")!.getBoundingClientRect();
      return {
        text: (btn as HTMLElement).innerText.trim(),
        svgW: svgRect.width,
        svgH: svgRect.height,
        centerDelta: Math.abs((btnRect.left + btnRect.width / 2) - (homePill.left + homePill.width / 2)),
      };
    });
    expect(collapseGeometry.text).toBe("");
    expect(collapseGeometry.svgW).toBeGreaterThanOrEqual(18);
    expect(collapseGeometry.svgH).toBeGreaterThanOrEqual(18);
    expect(collapseGeometry.centerDelta).toBeLessThanOrEqual(2);
    const sidePane = page.getByRole("complementary", { name: "Quick actions and alerts" });
    await expect(sidePane).toBeVisible();
    const heroBox = (await page.getByRole("region", { name: "Today's sales" }).boundingBox())!;
    const sideBox = (await sidePane.boundingBox())!;
    expect(sideBox.x).toBeGreaterThan(heroBox.x + heroBox.width - 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const dashboardScroll = await page.evaluate(() => {
      const mainEl = document.querySelector("main")!;
      const mainPane = document.querySelector(".dashboard-main-pane") as HTMLElement;
      const rightPane = document.querySelector(".dashboard-side-pane") as HTMLElement;
      const rightChild = rightPane.firstElementChild as HTMLElement | null;
      const prevMinHeight = rightChild?.style.minHeight ?? "";
      if (rightChild) rightChild.style.minHeight = "1200px";
      rightPane.scrollTop = 160;
      const rightScrolled = rightPane.scrollTop;
      const mainPaneScrolled = mainPane.scrollTop;
      const mainScrolled = mainEl.scrollTop;
      rightPane.scrollTop = 0;
      if (rightChild) rightChild.style.minHeight = prevMinHeight;
      return {
        mainOverflowY: getComputedStyle(mainEl).overflowY,
        mainPaneOverflowY: getComputedStyle(mainPane).overflowY,
        rightPaneOverflowY: getComputedStyle(rightPane).overflowY,
        rightPaneHeight: rightPane.getBoundingClientRect().height,
        rightScrolled,
        mainPaneScrolled,
        mainScrolled,
      };
    });
    expect(dashboardScroll.mainOverflowY).toBe("hidden");
    expect(dashboardScroll.mainPaneOverflowY).toBe("auto");
    expect(dashboardScroll.rightPaneOverflowY).toBe("auto");
    expect(dashboardScroll.rightPaneHeight).toBeLessThanOrEqual(720);
    expect(dashboardScroll.rightScrolled).toBeGreaterThan(100);
    expect(dashboardScroll.mainPaneScrolled).toBe(0);
    expect(dashboardScroll.mainScrolled).toBe(0);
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
    const salesSplit = await page.evaluate(() => ({
      mainOverflowY: getComputedStyle(document.querySelector("main")!).overflowY,
      listOverflowY: getComputedStyle(document.querySelector(".split-list-pane")!).overflowY,
      detailOverflowY: getComputedStyle(document.querySelector(".split-detail-pane")!).overflowY,
    }));
    expect(salesSplit.mainOverflowY).toBe("hidden");
    expect(salesSplit.listOverflowY).toBe("auto");
    expect(salesSplit.detailOverflowY).toBe("auto");
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-sales-1280.png") });

    await page.goto("/products");
    await expect(page.getByRole("complementary", { name: "Selected product details" })).toBeVisible({ timeout: 20000 });
    const productsSplit = await page.evaluate(() => ({
      mainOverflowY: getComputedStyle(document.querySelector("main")!).overflowY,
      listOverflowY: getComputedStyle(document.querySelector(".split-list-pane")!).overflowY,
      detailOverflowY: getComputedStyle(document.querySelector(".split-detail-pane")!).overflowY,
    }));
    expect(productsSplit.mainOverflowY).toBe("hidden");
    expect(productsSplit.listOverflowY).toBe("auto");
    expect(productsSplit.detailOverflowY).toBe("auto");
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-products-1280.png") });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await expect(page.getByRole("complementary", { name: "Selected product details" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // 6. Contacts & Debtors across desktop (1280x720), tablet split (840x1024), and customer ledger (/customers/[id])
    await page.evaluate(async () => {
      const req = indexedDB.open("stockpadi");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const now = new Date().toISOString();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["customers", "customerCreditMovements", "suppliers"], "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore("customers").put({
          id: "fixture-debtor",
          businessId: "dashboard-browser-business",
          name: "Ada Okafor",
          phone: "08031234567",
          updatedAt: now,
        });
        tx.objectStore("customerCreditMovements").put({
          id: "fixture-debtor-move",
          clientId: "fixture-debtor-move",
          businessId: "dashboard-browser-business",
          customerId: "fixture-debtor",
          amountDelta: 7500,
          sourceReferenceId: "fixture-sale",
          createdAtLocal: now,
          createdByUserId: "dashboard-browser-test",
        });
        tx.objectStore("suppliers").put({
          id: "fixture-supplier",
          businessId: "dashboard-browser-business",
          name: "Kano Mills",
          phone: "08091112222",
          updatedAt: now,
        });
      });
      db.close();
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/contacts");
    const contactDetailPane = page.getByRole("complementary", { name: "Selected contact details" });
    await expect(contactDetailPane).toBeVisible({ timeout: 20000 });
    await expect(page.locator("nav[data-bottom-nav]")).not.toContainText("Contacts");
    await expect(contactDetailPane.getByText("Credit sale")).toBeVisible();
    await expect(contactDetailPane.getByRole("link", { name: /Full ledger/i })).toHaveAttribute("href", "/customers/fixture-debtor");
    const contactsSplit = await page.evaluate(() => ({
      mainOverflowY: getComputedStyle(document.querySelector("main")!).overflowY,
      listOverflowY: getComputedStyle(document.querySelector(".split-list-pane")!).overflowY,
      detailOverflowY: getComputedStyle(document.querySelector(".split-detail-pane")!).overflowY,
    }));
    expect(contactsSplit.mainOverflowY).toBe("hidden");
    expect(contactsSplit.listOverflowY).toBe("auto");
    expect(contactsSplit.detailOverflowY).toBe("auto");
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-contacts-1280.png") });

    await page.setViewportSize({ width: 840, height: 1024 });
    await page.waitForTimeout(150);
    await expect(contactDetailPane).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("vp-tablet-contacts-840.png") });

    await page.goto("/customers/fixture-debtor");
    await expect(page.getByRole("button", { name: "Record payment" })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: testInfo.outputPath("vp-tablet-customer-ledger-840.png") });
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

  test("desktop and tablet preserve 3-grid split panes, inline flows, redirects, and independent column scroll", async ({ page }, testInfo) => {
    await seedLocalOwner(page);

    // Desktop (1280x720): inline Products add/edit + redirects + independent column scroll
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/products");
    const productPane = page.getByRole("complementary", { name: "Selected product details" });
    await expect(productPane).toBeVisible({ timeout: 20000 });
    await expect(productPane.getByRole("heading", { name: "Test item" })).toBeVisible();
    await productPane.getByRole("button", { name: /Edit/i }).click();
    await expect(productPane.locator('input[name="name"]')).toHaveValue("Test item");

    const productScroll = await page.evaluate(() => {
      const mainEl = document.querySelector("main")!;
      const listPane = document.querySelector(".split-list-pane") as HTMLElement;
      const detailPane = document.querySelector(".split-detail-pane") as HTMLElement;
      const listChild = listPane.firstElementChild as HTMLElement | null;
      const detailChild = detailPane.firstElementChild as HTMLElement | null;
      const prevListMin = listChild?.style.minHeight ?? "";
      const prevDetailMin = detailChild?.style.minHeight ?? "";
      if (listChild) listChild.style.minHeight = "1400px";
      if (detailChild) detailChild.style.minHeight = "1400px";
      detailPane.scrollTop = 180;
      const detailScrolled = detailPane.scrollTop;
      const listBefore = listPane.scrollTop;
      listPane.scrollTop = 140;
      const listScrolled = listPane.scrollTop;
      const mainScrolled = mainEl.scrollTop;
      detailPane.scrollTop = 0;
      listPane.scrollTop = 0;
      if (listChild) listChild.style.minHeight = prevListMin;
      if (detailChild) detailChild.style.minHeight = prevDetailMin;
      return {
        mainOverflowY: getComputedStyle(mainEl).overflowY,
        detailScrolled,
        listBefore,
        listScrolled,
        mainScrolled,
      };
    });
    expect(productScroll.mainOverflowY).toBe("hidden");
    expect(productScroll.detailScrolled).toBeGreaterThan(100);
    expect(productScroll.listBefore).toBe(0);
    expect(productScroll.listScrolled).toBeGreaterThan(100);
    expect(productScroll.mainScrolled).toBe(0);
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-products-inline-1280.png") });

    // Wide redirects keep user inside 3-grid workspace
    await page.goto("/products/new");
    await page.waitForURL(/\/products\?panel=new/);
    await expect(productPane).toBeVisible();
    await expect(productPane.getByRole("button", { name: "Save product", exact: true })).toBeVisible();

    await page.goto("/products/fixture-product");
    await page.waitForURL(/\/products\?selected=fixture-product/);
    await expect(productPane.getByRole("heading", { name: "Test item" })).toBeVisible();

    // Sales inline receipt + wide redirect
    await page.goto("/sales/fixture-sale");
    await page.waitForURL(/\/sales\?selected=fixture-sale/);
    const salePane = page.getByRole("complementary", { name: "Selected sale receipt" });
    await expect(salePane).toBeVisible({ timeout: 20000 });
    await expect(salePane).toContainText("Sale-time item name");
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-sales-inline-1280.png") });

    // Purchases, Expenses, and Staff 3-grid split panes
    await page.goto("/purchases");
    await expect(page.getByRole("complementary", { name: "Selected delivery details" })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-purchases-1280.png") });

    await page.goto("/expenses");
    await expect(page.getByRole("complementary", { name: "Selected expense details" })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-expenses-1280.png") });

    await page.goto("/staff");
    const staffPane = page.getByRole("complementary", { name: "Selected staff member" });
    await expect(staffPane).toBeVisible({ timeout: 20000 });
    await expect(staffPane).toContainText("Fixture Owner");
    await page.screenshot({ path: testInfo.outputPath("vp-laptop-staff-1280.png") });

    // Tablet split (840x1024): products & expenses stay 3-grid with collapsed side rail
    await page.setViewportSize({ width: 840, height: 1024 });
    await page.goto("/products");
    await expect(page.getByRole("complementary", { name: "Selected product details" })).toBeVisible({ timeout: 20000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("vp-tablet-products-840.png") });
  });
});

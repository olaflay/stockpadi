import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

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

test("admin pages are clean, interactive, and responsive", async ({ page }, testInfo) => {
  const ref = readSupabaseRef();
  await page.route("**/api/version", (route) =>
    route.fulfill({ json: { build: "fixture", minClient: "0.1.0" } })
  );
  await page.route("**/api/admin", async (route) => {
    const body = route.request().postDataJSON() as { action?: string };
    if (body.action === "list_businesses") {
      return route.fulfill({
        json: {
          businesses: [
            {
              id: "biz-1111-2222-3333",
              name: "Kola Provisions",
              business_type: "grocery",
              currency: "NGN",
              is_active: true,
              status: "verified",
              created_at: "2026-11-12T10:00:00Z",
              owner_name: "Kola Adeyemi",
              owner_email: "kola@example.com",
            },
            {
              id: "biz-4444-5555-6666",
              name: "Bright Pharmacy",
              business_type: "pharmacy",
              currency: "NGN",
              is_active: true,
              status: "pending",
              created_at: "2026-12-20T09:30:00Z",
              owner_name: "Amina Bello",
              owner_email: "amina@example.com",
            },
            {
              id: "biz-7777-8888-9999",
              name: "Corner Electronics",
              business_type: "electronics",
              currency: "NGN",
              is_active: false,
              status: "suspended",
              created_at: "2026-09-02T14:15:00Z",
              owner_name: "Tunde Ojo",
              owner_email: "tunde@example.com",
            },
          ],
        },
      });
    }
    if (body.action === "list_broadcasts") {
      return route.fulfill({
        json: {
          broadcasts: [
            {
              id: "bc-1111-2222-3333",
              scope: "global",
              content: "Scheduled maintenance tonight from 2:00 AM to 2:15 AM. Offline sales remain available.",
              priority: 0,
              status: "published",
              created_at: "2026-12-21T18:00:00Z",
            },
            {
              id: "bc-4444-5555-6666",
              scope: "global",
              content: "New receipt export option is now live in Reports.",
              priority: 0,
              status: "published",
              created_at: "2026-12-10T09:15:00Z",
            },
          ],
        },
      });
    }
    if (body.action === "get_system_stats") {
      return route.fulfill({
        json: {
          stats: {
            total_tenants: 14,
            verified_tenants: 11,
            suspended_tenants: 1,
            pending_tenants: 2,
            total_users: 42,
            total_products: 1840,
            total_broadcasts: 5,
            status: "healthy",
            checked_at: "2026-12-22T19:00:00Z",
          },
        },
      });
    }
    if (body.action === "get_business") {
      return route.fulfill({
        json: {
          business: {
            id: "biz-1111-2222-3333",
            name: "Kola Provisions",
            business_type: "grocery",
            currency: "NGN",
            is_active: true,
            status: "verified",
            created_at: "2026-11-12T10:00:00Z",
            owner_name: "Kola Adeyemi",
            owner_id: "usr-kola-1234-5678",
            owner_email: "kola@example.com",
            owner_email_verified: true,
            branch_count: 2,
            product_count: 148,
            worker_count: 4,
            branches: [
              { id: "br-1", name: "Main Branch", is_active: true },
              { id: "br-2", name: "Lekki Express", is_active: true },
            ],
          },
        },
      });
    }
    return route.fulfill({ json: { ok: true, welcomeEmailSent: true } });
  });

  await page.goto("/dashboard");
  await page.waitForURL("**/login?force=true");
  await page.evaluate(async (supabaseRef) => {
    const adminId = "admin-browser-test";
    if (supabaseRef) {
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      localStorage.setItem(
        `sb-${supabaseRef}-auth-token`,
        JSON.stringify({
          access_token: "fixture-token",
          refresh_token: "fixture-refresh",
          token_type: "bearer",
          expires_in: 3600,
          expires_at: expiresAt,
          user: { id: adminId, aud: "authenticated", role: "authenticated", email: "admin@example.com" },
        })
      );
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("stockpadi");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["session", "localUsers"], "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        const now = new Date().toISOString();
        tx.objectStore("localUsers").put({
          id: adminId,
          fullName: "Admin Tester",
          accountType: "ADMIN",
          isActive: true,
          emailVerified: true,
          updatedAt: now,
        });
        tx.objectStore("session").put({
          id: "current",
          userId: adminId,
          deviceId: "fixture",
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        });
      });
    } finally {
      db.close();
    }
  }, ref);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Businesses" })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Kola Provisions")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-desktop-1280.png") });

  // Clicking Pending tile filters the list cleanly
  await page.getByRole("button", { name: /Pending\s*1/i }).click();
  await expect(page.getByText("Bright Pharmacy")).toBeVisible();
  await expect(page.getByText("Kola Provisions")).toBeHidden();
  await page.getByRole("button", { name: /Total\s*3/i }).click();
  await expect(page.getByText("Kola Provisions")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-mobile-390.png") });

  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: testInfo.outputPath("admin-mobile-dark-390.png") });

  // Reset light mode for desktop screenshots of the other 3 admin pages
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });

  // Announcements (/admin/broadcasts)
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin/broadcasts");
  await expect(page.getByRole("heading", { name: "Announcements", exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Scheduled maintenance tonight")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-broadcasts-1280.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-broadcasts-390.png"), fullPage: true });

  // Health (/admin/settings)
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin/settings");
  await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("1840")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-health-1280.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-health-dark-390.png"), fullPage: true });

  // Business detail (/admin/businesses/[id])
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin/businesses/biz-1111-2222-3333");
  await expect(page.getByRole("heading", { name: "Kola Provisions", exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Lekki Express")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-business-detail-1280.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("admin-business-detail-390.png"), fullPage: true });

  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: testInfo.outputPath("admin-business-detail-dark-390.png"), fullPage: true });
});

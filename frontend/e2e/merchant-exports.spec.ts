import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { Workbook } from "exceljs";
import { readFile } from "node:fs/promises";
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

test("downloads real Excel workbooks with intact identifiers and recorded sales amounts", async ({ page }, testInfo) => {
  await seedLocalOwner(page);
  await page.goto("/settings/data");
  await expect(page.getByRole("tablist", { name: "Export format" }).getByRole("tab", { name: /Excel/i })).toHaveAttribute("aria-selected", "true");
  const productsDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Products", exact: true }).click();
  const productsFile = await productsDownload;
  expect(productsFile.suggestedFilename()).toMatch(/^products-.*\.xlsx$/);
  const products = new Workbook();
  await products.xlsx.readFile((await productsFile.path())!);
  const catalog = products.getWorksheet("Products")!;
  expect(catalog.getCell("D2").value).toBe("000012345678901234");
  expect(catalog.getCell("F2").value).toBe(150);
  expect(catalog.views[0].state).toBe("frozen");

  const salesDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Sales this month" }).click();
  const salesFile = await salesDownload;
  expect(salesFile.suggestedFilename()).toMatch(/^sales-.*\.xlsx$/);
  const sales = new Workbook();
  await sales.xlsx.readFile((await salesFile.path())!);
  const register = sales.getWorksheet("Sales")!;
  const lines = sales.getWorksheet("Sale items")!;
  expect(register.getCell("A2").value).toBe("fixture-sale");
  expect(register.getCell("B2").value).toBeInstanceOf(Date);
  expect(register.getCell("G2").value).toBe(250);
  expect(register.getCell("H2").value).toBe(250);
  expect(lines.getCell("C2").value).toBe("Sale-time item name");
  expect(lines.getCell("J2").value).toBe(250);
  await salesFile.saveAs(testInfo.outputPath("sales.xlsx"));
});

test("downloads portrait PDF and image receipts and uses one back button", async ({ page }, testInfo) => {
  await seedLocalOwner(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await page.goto("/sales/fixture-sale/share");
  const back = page.getByRole("button", { name: "Go back" });
  await expect(back).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Share receipt" })).toHaveCount(1);
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Share PDF" }).click();
  const pdfFile = await pdfDownload;
  const pdf = await readFile((await pdfFile.path())!, "latin1");
  const dimensions = /\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/.exec(pdf);
  expect(dimensions).not.toBeNull();
  expect(Number(dimensions![1])).toBeCloseTo(226.77, 1);
  expect(Number(dimensions![2])).toBeGreaterThan(Number(dimensions![1]));
  await pdfFile.saveAs(testInfo.outputPath("receipt.pdf"));

  const imageDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Share image" }).click();
  const imageFile = await imageDownload;
  const bytes = await readFile((await imageFile.path())!);
  const ratio = await page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(data)], { type: "image/jpeg" }));
    return image.height / image.width;
  }, [...bytes]);
  expect(ratio).toBeGreaterThan(1);

  await back.click();
  await expect(page).toHaveURL(/\/sales\/fixture-sale$/);
});

test("exports backup JSON, enforces unsynced-outbox warning on file-picker restore, and restores clean state", async ({ page }, testInfo) => {
  await seedLocalOwner(page);
  await page.goto("/settings/data");

  const backupDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  const backupFile = await backupDownload;
  const backupPath = testInfo.outputPath("backup-restore.json");
  await backupFile.saveAs(backupPath);

  // Add an unsynced outbox entry and wipe local products to simulate unpushed sales + cleared catalog
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("stockpadi");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const now = new Date().toISOString();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["outbox", "products"], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore("outbox").put({
        id: "unsynced-restore-guard",
        clientId: "unsynced-restore-guard",
        mutationId: "unsynced-restore-guard",
        idempotencyKey: "unsynced-restore-guard",
        payloadVersion: 1,
        businessId: "dashboard-browser-business",
        type: "sale",
        payload: { id: "unsynced-restore-guard" },
        createdAtLocal: now,
        status: "pending",
        attemptCount: 0,
        lastError: null,
      });
      tx.objectStore("products").clear();
    });
    db.close();
  });

  const fileInput = page.locator('input[type="file"][accept="application/json"]');
  await fileInput.setInputFiles(backupPath);
  await expect(page.getByRole("dialog", { name: "Restore backup?" })).toBeVisible();
  await page.getByRole("button", { name: "Restore backup" }).click();

  // Dirty-outbox guard warns and preserves pending changes on Keep unsynced
  await expect(page.getByRole("dialog", { name: "Discard unsynced changes?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep unsynced" }).click();
  await expect(page.getByRole("dialog", { name: "Discard unsynced changes?" })).toBeHidden();

  // Clear outbox cleanly, re-pick backup file, and confirm full restore recovers deleted product
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("stockpadi");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["outbox"], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore("outbox").clear();
    });
    db.close();
  });

  await fileInput.setInputFiles(backupPath);
  await expect(page.getByRole("dialog", { name: "Restore backup?" })).toBeVisible();
  await Promise.all([
    page.waitForEvent("load"),
    page.getByRole("button", { name: "Restore backup" }).click(),
  ]);

  await page.goto("/products");
  await expect(page.getByText("Test item", { exact: true }).first()).toBeVisible({ timeout: 20000 });
});

test("filters audit log and downloads authenticated full audit trail Excel workbook", async ({ page }) => {
  await seedLocalOwner(page);
  const supabaseRef = readSupabaseRef();
  if (supabaseRef) {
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
  const auditLogs = [
    {
      id: "audit-row-1",
      action: "void_sale",
      actor_user_id: "dashboard-browser-test",
      actor_name: "Fixture Owner",
      entity_type: "sales",
      entity_id: "fixture-sale",
      after_state: { reason: "customer returned item" },
      created_at: "2026-12-30T10:15:00.000Z",
    },
  ];
  await page.route("**/api/workers/audit", (route) =>
    route.fulfill({ json: { logs: auditLogs } }),
  );
  await page.route("**/api/workers/audit?*", (route) =>
    route.fulfill({ json: { logs: auditLogs } }),
  );
  await page.route("**/api/workers/audit/export", (route) =>
    route.fulfill({
      json: {
        logs: auditLogs,
        exportedAt: "2026-12-30T10:20:00.000Z",
        format: "xlsx",
        count: 1,
      },
    }),
  );

  await page.goto("/staff/audit");
  await expect(page.getByText("Sale cancelled")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("main").getByText(/Fixture Owner ·/)).toBeVisible();

  const auditDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export audit trail" }).click();
  const auditFile = await auditDownload;
  expect(auditFile.suggestedFilename()).toMatch(/^audit-trail-.*\.xlsx$/);

  const wb = new Workbook();
  await wb.xlsx.readFile((await auditFile.path())!);
  const sheet = wb.getWorksheet("Audit trail")!;
  expect(sheet.getCell("B2").value).toBe("Fixture Owner");
  expect(sheet.getCell("D2").value).toBe("void_sale");
});

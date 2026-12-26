import { expect, test } from "@playwright/test";
import { seedLocalOwner } from "./local-owner";

test("switching users on one device keeps store profiles and products scoped", async ({ page }) => {
  test.setTimeout(60_000);
  await seedLocalOwner(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("stockpadi");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(["businessProfile", "localUsers"], "readwrite");
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    const profiles = tx.objectStore("businessProfile");
    for (const [id, businessId, name] of [
      ["singleton", "dashboard-browser-business", "Wrong legacy store"],
      ["dashboard-browser-business", "dashboard-browser-business", "Original store"],
      ["second-business", "second-business", "Second store"],
    ]) profiles.put({ id, businessId, name, businessTypeId: "retail", currency: "NGN" });
    tx.objectStore("localUsers").put({
      id: "second-owner", businessId: "second-business", fullName: "Second Owner",
      accountType: "BUSINESS_OWNER", isActive: true, emailVerified: true,
      businessStatus: "verified", updatedAt: new Date().toISOString(),
    });
    await finished;
    db.close();
  });

  const switchTo = async (userId: string) => {
    await page.evaluate(async (userId) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("stockpadi");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("session", "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore("session").put({
          id: "current", userId, deviceId: "fixture",
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        });
      });
      db.close();
    }, userId);
  };

  await page.goto("/more");
  await expect(page.getByRole("link", { name: /Original store/ })).toBeVisible({ timeout: 15_000 });
  await switchTo("second-owner");
  await page.reload();
  await expect(page.getByRole("link", { name: /Second store/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Original store", { exact: true })).toHaveCount(0);
  await page.goto("/products");
  await expect(page.getByText("Your shelf is empty")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Test item", { exact: true })).toHaveCount(0);
  await switchTo("dashboard-browser-test");
  await page.reload();
  await expect(page.getByRole("link", { name: /^Test item\b/ })).toBeVisible({ timeout: 15_000 });
  await page.goto("/more");
  await expect(page.getByRole("link", { name: /Original store/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Wrong legacy store", { exact: true })).toHaveCount(0);
});

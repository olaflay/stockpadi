// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  isOnboardingDone,
  markOnboardingDone,
  resolvePostLoginDestination,
} from "../post-approval-route";

describe("resolvePostLoginDestination", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await db.products.clear();
    await db.sales.clear();
  });

  it("sends newly approved owner with no products, sales, or completion flag to /onboarding", async () => {
    const dest = await resolvePostLoginDestination({
      accountType: "BUSINESS_OWNER",
      businessId: "biz-new",
      businessStatus: "verified",
      emailVerified: true,
    });
    expect(dest).toBe("/onboarding");
  });

  it("sends unverified or pending owners to /verify-email or /pending-approval", async () => {
    expect(
      await resolvePostLoginDestination({
        accountType: "BUSINESS_OWNER",
        businessId: "biz-unverified",
        businessStatus: "verified",
        emailVerified: false,
      })
    ).toBe("/verify-email");

    expect(
      await resolvePostLoginDestination({
        accountType: "BUSINESS_OWNER",
        businessId: "biz-pending",
        businessStatus: "pending",
        emailVerified: true,
      })
    ).toBe("/pending-approval");
  });

  it("sends returning owner who completed or skipped onboarding straight to /dashboard", async () => {
    markOnboardingDone("biz-done");
    expect(isOnboardingDone("biz-done")).toBe(true);
    expect(
      await resolvePostLoginDestination({
        accountType: "BUSINESS_OWNER",
        businessId: "biz-done",
        businessStatus: "verified",
        emailVerified: true,
      })
    ).toBe("/dashboard");
  });

  it("sends returning owner with existing products straight to /dashboard and marks onboarding done", async () => {
    await db.products.add({
      id: "p-1",
      businessId: "biz-existing",
      sku: "SKU-1",
      barcode: null,
      name: "Bread",
      categoryId: null,
      brandId: null,
      unitLabel: "piece",
      altUnitLabel: null,
      altUnitConversionFactor: null,
      altUnitSellPrice: null,
      costPrice: 400,
      sellPrice: 600,
      expiryTracking: "off",
      expiryDate: null,
      lowStockThreshold: null,
      version: 1,
      updatedAt: new Date().toISOString(),
    });
    expect(
      await resolvePostLoginDestination({
        accountType: "BUSINESS_OWNER",
        businessId: "biz-existing",
        businessStatus: "verified",
        emailVerified: true,
      })
    ).toBe("/dashboard");
    expect(isOnboardingDone("biz-existing")).toBe(true);
  });

  it("sends workers to /dashboard and admins to /admin (or review route)", async () => {
    expect(
      await resolvePostLoginDestination({
        accountType: "WORKER",
        businessId: "biz-new",
        businessStatus: "verified",
        emailVerified: true,
      })
    ).toBe("/dashboard");
    expect(
      await resolvePostLoginDestination({
        accountType: "ADMIN",
        reviewRoute: "/admin/businesses/1",
      })
    ).toBe("/admin/businesses/1");
  });
});

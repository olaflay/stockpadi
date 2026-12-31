// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AdminOverviewSkeleton,
  CatalogListSkeleton,
  DashboardSkeleton,
  FormDetailSkeleton,
  PosSkeleton,
  ReceiptDetailSkeleton,
  ReportsSkeleton,
  SettingsListSkeleton,
  SplitWorkspaceSkeleton,
} from "./ScreenSkeletons";

describe("ScreenSkeletons", () => {
  it("renders DashboardSkeleton with One UI interleaved order classes and borderless tonal silhouettes", () => {
    const { container } = render(<DashboardSkeleton kpiCount={4} />);

    expect(container.querySelector("[data-dashboard-canvas]")).not.toBeNull();
    expect(container.querySelector("[data-dashboard-split]")).not.toBeNull();
    expect(container.querySelector(".rounded-3xl.p-4")).not.toBeNull();
    expect(container.querySelector(".dashboard-main-pane > .order-1")).not.toBeNull();
    expect(container.querySelector(".dashboard-side-pane > .order-2")).not.toBeNull();
    expect(container.querySelector(".dashboard-main-pane > .order-3")).not.toBeNull();
    expect(container.querySelector(".dashboard-quick-actions-grid")).not.toBeNull();
    expect(container.querySelectorAll(".animate-shimmer").length).toBeGreaterThan(15);
    expect(container.querySelectorAll('[class*="border-outline-variant"], [class*="divide-outline-variant"]').length).toBe(0);
    expect(container.textContent?.trim()).toBe("");
  });

  it("adapts DashboardSkeleton KPI count cleanly for worker accounts", () => {
    const { container } = render(<DashboardSkeleton kpiCount={1} />);
    const grid = container.querySelector(".order-3");
    expect(grid?.className).toContain("grid-cols-1");
    expect(grid?.children.length).toBe(1);
  });

  it("renders split workspace, POS, Reports, Catalog, Detail, Settings, and Admin skeletons cleanly without visible text", () => {
    const cases = [
      <PosSkeleton key="pos" />,
      <SplitWorkspaceSkeleton key="products" variant="products" />,
      <SplitWorkspaceSkeleton key="sales" variant="sales" />,
      <SplitWorkspaceSkeleton key="contacts" variant="contacts" />,
      <SplitWorkspaceSkeleton key="expenses" variant="expenses" />,
      <ReportsSkeleton key="reports" />,
      <CatalogListSkeleton key="catalog" showTabs showFilterBar showHero />,
      <ReceiptDetailSkeleton key="receipt" />,
      <FormDetailSkeleton key="form" />,
      <SettingsListSkeleton key="settings" />,
      <AdminOverviewSkeleton key="admin" />,
    ];

    for (const element of cases) {
      const { container } = render(element);
      expect(container.querySelectorAll(".animate-shimmer").length).toBeGreaterThan(5);
      expect(container.textContent?.trim()).toBe("");
      expect(container.querySelectorAll('[class*="border-outline-variant"], [class*="divide-outline-variant"]').length).toBe(0);
    }
  });
});

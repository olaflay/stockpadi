// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { BottomNav } from "../BottomNav";
import type { CurrentUser } from "@/features/auth/use-current-user";

let currentPath = "/dashboard";
let currentUser: CurrentUser = {
  id: "user-owner",
  fullName: "Owner User",
  accountType: "BUSINESS_OWNER",
};

vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/features/auth/use-current-user", () => ({
  useCurrentUser: () => currentUser,
}));

vi.mock("@/components/ui/NavigationContext", () => ({
  useNavigation: () => ({ isNavVisible: true }),
}));

describe("BottomNav component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentPath = "/dashboard";
    currentUser = {
      id: "user-owner",
      fullName: "Owner User",
      accountType: "BUSINESS_OWNER",
    };
  });

  afterEach(() => {
    cleanup();
  });

  it("delicately does not render when on a full-screen creation form or wizard", () => {
    currentPath = "/products/new";
    const { container } = render(<BottomNav />);
    expect(container.firstChild).toBeNull();

    cleanup();

    currentPath = "/expenses/new";
    const { container: expenseContainer } = render(<BottomNav />);
    expect(expenseContainer.firstChild).toBeNull();

    cleanup();

    currentPath = "/close-day";
    const { container: closeDayContainer } = render(<BottomNav />);
    expect(closeDayContainer.firstChild).toBeNull();
  });

  it("renders on settings sub-routes and secondary hubs with More active", () => {
    currentPath = "/settings/branches";
    render(<BottomNav />);

    const moreButton = screen.getByRole("button", { name: /open more options menu/i });
    expect(moreButton).toBeDefined();
    expect(moreButton.className).toContain("font-semibold text-on-surface");
  });

  it.each([
    ["/more/import-catalog", "More"],
    ["/products/import", "Products"],
  ])("selects only the origin tab for %s", (path, label) => {
    currentPath = path;
    const { container } = render(<BottomNav />);
    const current = container.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(label);
  });

  it("renders 5 owner tabs when user is a business owner", () => {
    currentPath = "/dashboard";
    render(<BottomNav />);

    expect(screen.getByText("Home")).toBeDefined();
    expect(screen.getByText("Products")).toBeDefined();
    expect(screen.getByText("Sell")).toBeDefined();
    expect(screen.getByText("Reports")).toBeDefined();
    expect(screen.getByText("More")).toBeDefined();

    // Sell sits in the center slot (index 2); Products sits in slot 1.
    const labels = screen.getAllByRole("link").map((el) => el.textContent?.trim());
    expect(labels.slice(0, 4)).toEqual(["Home", "Products", "Sell", "Reports"]);

    // Active tab has aria-current="page"
    const dashboardLink = screen.getByRole("link", { name: /home/i });
    expect(dashboardLink.getAttribute("aria-current")).toBe("page");

    const sellLink = screen.getByRole("link", { name: /sell/i });
    expect(sellLink.getAttribute("aria-current")).toBeNull();
  });

  it("renders worker tabs including Stock count for worker", () => {
    currentUser = {
      id: "user-worker",
      fullName: "Staff Worker",
      accountType: "WORKER",
      permissions: ["POS_SELL", "VIEW_PRODUCTS", "SUBMIT_STOCK_COUNT"],
    };
    currentPath = "/stock-count";

    render(<BottomNav />);

    expect(screen.getByText("Home")).toBeDefined();
    expect(screen.getByText("Sell")).toBeDefined();
    expect(screen.getByText("Products")).toBeDefined();
    expect(screen.getByText("Stock")).toBeDefined();
    expect(screen.getByText("More")).toBeDefined();
    expect(screen.queryByText("Reports")).toBeNull();

    const stockLink = screen.getByRole("link", { name: /stock/i });
    expect(stockLink.getAttribute("aria-current")).toBe("page");
  });

  it("omits tabs when worker lacks capabilities", () => {
    currentUser = {
      id: "user-limited",
      fullName: "Limited Worker",
      accountType: "WORKER",
      permissions: [], // No permissions
    };
    currentPath = "/more";

    render(<BottomNav />);

    expect(screen.getByText("Home")).toBeDefined();
    expect(screen.getByText("More")).toBeDefined();
    expect(screen.queryByText("Sell")).toBeNull();
    expect(screen.queryByText("Stock")).toBeNull();
    expect(screen.queryByText("Products")).toBeNull();
  });

  it("strictly binds navbar, safe-area padding, and downward chin blanket to bg-surface-container", () => {
    currentPath = "/dashboard";
    const { container } = render(<BottomNav />);
    const nav = container.querySelector("nav[data-bottom-nav]") as HTMLElement;

    expect(nav).toBeDefined();
    // Nav element binds to design system surface container and pseudo-element blanket
    expect(nav.className).toContain("bg-surface-container");
    expect(nav.style.paddingBottom).toContain("safe-area-inset-bottom");
    expect(nav.style.paddingBottom).toContain("0.35rem");

    // Downward chin blanket element is present and binds to bg-surface-container
    const blanket = nav.querySelector("div[aria-hidden]") as HTMLElement;
    expect(blanket).toBeDefined();
    expect(blanket.className).toContain("bg-surface-container");
    expect(blanket.className).toContain("top-full");
  });

  it("renders green unhighlighted outlined Sell icon when inactive and filled highlighted Sell icon when active", () => {
    currentPath = "/dashboard";
    const { container, rerender } = render(<BottomNav />);

    const homeIcon = container.querySelector('[data-nav-icon="home"]');
    const sellIcon = container.querySelector('[data-nav-icon="sell"]');
    const sellLink = screen.getByRole("link", { name: /sell/i });
    const sellPill = container.querySelector('[data-nav-pill="sell"]');

    expect(homeIcon?.getAttribute("data-variant")).toBe("filled");
    expect(sellIcon?.getAttribute("data-variant")).toBe("outlined");
    expect(sellLink.className).toContain("text-brand-accent");
    const inactiveTokens = Array.from(sellPill?.classList ?? []);
    expect(inactiveTokens).toContain("text-brand-accent");
    expect(
      inactiveTokens.some(
        (cls) => cls.startsWith("bg-") || cls.startsWith("ring-") || cls.startsWith("shadow-"),
      ),
    ).toBe(false);

    currentPath = "/pos";
    rerender(<BottomNav />);

    const activeHomeIcon = container.querySelector('[data-nav-icon="home"]');
    const activeSellIcon = container.querySelector('[data-nav-icon="sell"]');
    const activeSellPill = container.querySelector('[data-nav-pill="sell"]');

    expect(activeHomeIcon?.getAttribute("data-variant")).toBe("outlined");
    expect(activeSellIcon?.getAttribute("data-variant")).toBe("filled");
    expect(activeSellPill?.className).toContain("bg-brand-accent text-brand-accent-contrast");
  });
});

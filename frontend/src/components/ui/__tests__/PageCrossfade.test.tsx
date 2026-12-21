// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const navState = vi.hoisted(() => ({ pathname: "/business" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navState.pathname,
}));

const { PageCrossfade } = await import("../PageCrossfade");

describe("PageCrossfade", () => {
  afterEach(() => {
    cleanup();
    navState.pathname = "/business";
  });

  it("remounts the crossfade container when switching pages", () => {
    const { rerender } = render(
      <PageCrossfade>
        <span>Home page</span>
      </PageCrossfade>,
    );

    const initialWrapper = screen.getByText("Home page").parentElement;
    expect(initialWrapper).toHaveClass("animate-page-crossfade", "flex", "min-h-0", "flex-1", "flex-col");

    // Re-rendering on the same route preserves the node without re-triggering the fade.
    rerender(
      <PageCrossfade>
        <span>Home page updated</span>
      </PageCrossfade>,
    );
    expect(screen.getByText("Home page updated").parentElement).toBe(initialWrapper);

    // Navigating to a different route creates a new keyed wrapper to run the crossfade.
    navState.pathname = "/business/products";
    rerender(
      <PageCrossfade>
        <span>Products page</span>
      </PageCrossfade>,
    );

    const nextWrapper = screen.getByText("Products page").parentElement;
    expect(nextWrapper).toHaveClass("animate-page-crossfade");
    expect(nextWrapper).not.toBe(initialWrapper);
  });
});

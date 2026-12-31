// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const navState = vi.hoisted(() => ({ pathname: "/business" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navState.pathname,
}));

const { PageCrossfade, resolveRouteTransition } = await import("../PageCrossfade");

describe("PageCrossfade", () => {
  afterEach(() => {
    cleanup();
    navState.pathname = "/business";
  });

  it("remounts the crossfade container with M3 transition semantics when switching pages", () => {
    const { rerender } = render(
      <PageCrossfade>
        <span>Home page</span>
      </PageCrossfade>,
    );

    const initialWrapper = screen.getByText("Home page").parentElement;
    expect(initialWrapper).toHaveClass("animate-page-crossfade", "flex", "shrink-0", "flex-col");
    expect(initialWrapper).toHaveAttribute("data-transition", "fade-through");

    // Re-rendering on the same route preserves the node without re-triggering the transition.
    rerender(
      <PageCrossfade>
        <span>Home page updated</span>
      </PageCrossfade>,
    );
    expect(screen.getByText("Home page updated").parentElement).toBe(initialWrapper);

    // Navigating between sibling top-level tabs uses M3 fade-through.
    navState.pathname = "/business/products";
    rerender(
      <PageCrossfade>
        <span>Products page</span>
      </PageCrossfade>,
    );

    const productsWrapper = screen.getByText("Products page").parentElement;
    expect(productsWrapper).toHaveClass("animate-page-crossfade");
    expect(productsWrapper).toHaveAttribute("data-transition", "fade-through");
    expect(productsWrapper).not.toBe(initialWrapper);

    // Drilling into a product detail uses forward shared-axis glide.
    navState.pathname = "/business/products/prod-1";
    rerender(
      <PageCrossfade>
        <span>Product detail</span>
      </PageCrossfade>,
    );
    expect(screen.getByText("Product detail").parentElement).toHaveAttribute("data-transition", "forward");

    // Returning to Home or parent uses back glide.
    navState.pathname = "/business";
    rerender(
      <PageCrossfade>
        <span>Home again</span>
      </PageCrossfade>,
    );
    expect(screen.getByText("Home again").parentElement).toHaveAttribute("data-transition", "back");
  });

  it("classifies forward, back, and fade-through route relationships cleanly", () => {
    expect(resolveRouteTransition(null, "/dashboard")).toBe("fade-through");
    expect(resolveRouteTransition("/products", "/dashboard")).toBe("fade-through");
    expect(resolveRouteTransition("/pos", "/dashboard")).toBe("fade-through");
    expect(resolveRouteTransition("/dashboard", "/alerts")).toBe("forward");
    expect(resolveRouteTransition("/alerts", "/dashboard")).toBe("back");
    expect(resolveRouteTransition("/more", "/expenses")).toBe("forward");
    expect(resolveRouteTransition("/expenses", "/more")).toBe("back");
    expect(resolveRouteTransition("/contacts", "/customers/cust-1")).toBe("forward");
    expect(resolveRouteTransition("/customers/cust-1", "/contacts")).toBe("back");
  });
});

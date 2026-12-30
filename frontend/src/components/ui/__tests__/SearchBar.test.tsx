// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { SearchBar } from "../SearchBar";

describe("SearchBar component", () => {
  it("renders with placeholder, tokenized radius, and responds to change", () => {
    const handleChange = vi.fn();
    const { container } = render(
      <SearchBar
        value=""
        onChange={handleChange}
        placeholder="Search products..."
      />
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("h-[var(--search-height)]");
    expect(root.className).toContain("min-h-[var(--search-height)]");
    expect(root.className).toContain("rounded-full");

    const input = screen.getByPlaceholderText("Search products...");
    expect(input).toBeDefined();

    fireEvent.change(input, { target: { value: "malt" } });
    expect(handleChange).toHaveBeenCalledWith("malt");
  });

  it("shows clear button with accessible touch target and tactile press feedback", () => {
    const handleChange = vi.fn();
    render(
      <SearchBar
        value="malt"
        onChange={handleChange}
        placeholder="Search products..."
      />
    );

    const clearBtn = screen.getByLabelText("Clear search");
    expect(clearBtn).toBeDefined();

    // Accessible touch target
    expect(clearBtn.className).toContain("min-h-[44px]");
    expect(clearBtn.className).toContain("min-w-[44px]");
    expect(clearBtn.className).toContain("h-10");
    expect(clearBtn.className).toContain("w-10");

    // Tactile press states
    expect(clearBtn.className).toContain("active:scale-[0.98]");
    expect(clearBtn.className).toContain("active:bg-surface-container-highest");
    expect(clearBtn.className).toContain("duration-[var(--motion-duration-short)]");
    expect(clearBtn.className).toContain("ease-[var(--easing-standard)]");

    fireEvent.click(clearBtn);
    expect(handleChange).toHaveBeenCalledWith("");
  });

  it("renders trailing action if provided", () => {
    render(
      <SearchBar
        value=""
        onChange={() => {}}
        placeholder="Search..."
        trailingAction={<button data-testid="scan-btn">Scan</button>}
      />
    );

    expect(screen.getByTestId("scan-btn")).toBeDefined();
  });

  it("uses tonal, stroke-free shapes for every compatibility variant", () => {
    const { container: startContainer } = render(
      <SearchBar
        value=""
        onChange={() => {}}
        placeholder="Search..."
        shape="segmented-start"
      />
    );
    expect((startContainer.firstElementChild as HTMLElement).className).toContain("rounded-[var(--radius-control)]");
    expect((startContainer.firstElementChild as HTMLElement).className).not.toContain("border");

    const { container: middleContainer } = render(
      <SearchBar
        value=""
        onChange={() => {}}
        placeholder="Search..."
        shape="segmented-middle"
      />
    );
    expect((middleContainer.firstElementChild as HTMLElement).className).toContain("rounded-[var(--radius-control)]");

    const { container: endContainer } = render(
      <SearchBar
        value=""
        onChange={() => {}}
        placeholder="Search..."
        shape="segmented-end"
      />
    );
    expect((endContainer.firstElementChild as HTMLElement).className).toContain("rounded-[var(--radius-control)]");

    const { container: standaloneContainer } = render(
      <SearchBar
        value=""
        onChange={() => {}}
        placeholder="Search..."
        shape="standalone"
      />
    );
    expect((standaloneContainer.firstElementChild as HTMLElement).className).toContain("rounded-full");
  });

  it("centers icon and placeholder while idle and switches left-aligned on focus or non-empty value", () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const { container, rerender } = render(
      <SearchBar
        value=""
        onChange={() => {}}
        placeholder="Search for products"
        onFocus={onFocus}
        onBlur={onBlur}
      />
    );

    const view = within(container);
    const input = view.getByPlaceholderText("Search for products");
    const centeredPrompt = view.getByTestId("search-centered-prompt");
    const leadingIcon = view.getByTestId("search-leading-icon");

    // Idle empty: centered icon + text visible, leading left icon hidden, native placeholder transparent
    expect(centeredPrompt.getAttribute("data-centered")).toBe("true");
    expect(centeredPrompt.className).toContain("opacity-100");
    expect(leadingIcon.getAttribute("class")).toContain("opacity-0");
    expect(input.className).toContain("placeholder:text-transparent");

    // Focus: immediately hides centered prompt and reveals left-aligned icon + placeholder
    fireEvent.focus(input);
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(centeredPrompt.getAttribute("data-centered")).toBe("false");
    expect(centeredPrompt.className).toContain("opacity-0");
    expect(leadingIcon.getAttribute("class")).toContain("opacity-100");
    expect(input.className).toContain("placeholder:text-on-surface-muted");

    // Blur while empty: returns cleanly to centered idle state
    fireEvent.blur(input);
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(centeredPrompt.getAttribute("data-centered")).toBe("true");
    expect(centeredPrompt.className).toContain("opacity-100");

    // Non-empty value stays left-aligned even when unfocused
    rerender(
      <SearchBar
        value="Rice"
        onChange={() => {}}
        placeholder="Search for products"
      />
    );
    expect(centeredPrompt.getAttribute("data-centered")).toBe("false");
    expect(leadingIcon.getAttribute("class")).toContain("opacity-100");
  });
});

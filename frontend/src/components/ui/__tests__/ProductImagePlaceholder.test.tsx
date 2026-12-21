// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ProductImagePlaceholder } from "../ProductImagePlaceholder";

const branding = vi.hoisted(() => ({ logoUrl: null as string | null }));

vi.mock("@/config/branding", () => ({
  getBrandingConfig: () => ({
    businessName: "Test Store",
    accentColor: "#0B7A55",
    logoUrl: branding.logoUrl,
    appUrl: "http://localhost:3000",
    supportEmail: "",
    currency: "NGN",
  }),
}));

describe("ProductImagePlaceholder", () => {
  afterEach(() => {
    cleanup();
    branding.logoUrl = null;
  });

  it("renders initial letter fallback when brand logo is unset", () => {
    render(<ProductImagePlaceholder name="Peak Milk" />);
    expect(screen.getByLabelText("Image for Peak Milk")).toHaveTextContent("P");
  });

  it("renders configured brand logo and falls back to initial on load error", () => {
    branding.logoUrl = "https://cdn.example.test/logo.png";
    const { container } = render(<ProductImagePlaceholder name="Milo" />);

    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://cdn.example.test/logo.png");

    fireEvent.error(img!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByLabelText("Image for Milo")).toHaveTextContent("M");
  });
});

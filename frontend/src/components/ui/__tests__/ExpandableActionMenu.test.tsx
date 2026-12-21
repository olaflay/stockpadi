// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Camera, Plus } from "lucide-react";
import { ExpandableActionMenu } from "../ExpandableActionMenu";

afterEach(() => { cleanup(); document.body.innerHTML = ""; });

it("blocks page interaction while expanded and restores it after Escape", () => {
  const main = document.createElement("main");
  document.body.appendChild(main);
  const select = vi.fn();
  render(<ExpandableActionMenu id="products-test" label="Product actions" actions={[{ label: "Add product", icon: Plus, onSelect: select }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Product actions" }));
  expect(main).toHaveAttribute("inert");
  expect(screen.getByRole("button", { name: "Close actions" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Close product actions" })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(main).not.toHaveAttribute("inert");
  fireEvent.click(screen.getByRole("button", { name: "Product actions" }));
  fireEvent.click(screen.getByRole("button", { name: "Add product" }));
  expect(select).toHaveBeenCalledOnce();
  expect(main).not.toHaveAttribute("inert");
});

it("opens the Sell scanner directly without expanding an action menu", () => {
  const scan = vi.fn();
  render(<ExpandableActionMenu id="sell-test" label="Scan barcode or QR code" triggerIcon={Camera} singleAction actions={[{ label: "Scan", icon: Camera, onSelect: scan }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Scan barcode or QR code" }));
  expect(scan).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Close actions" })).not.toBeInTheDocument();
});

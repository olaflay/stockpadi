// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ProductImageField } from "../ProductImageField";

afterEach(cleanup);

vi.mock("@/lib/use-object-url", () => ({
  useObjectUrl: (file: File | null) => (file ? "blob:preview-url" : null),
}));

vi.mock("@/lib/use-online-status", () => ({
  useOnlineStatus: () => true,
}));

describe("ProductImageField", () => {
  it("shows a single Add image button without forcing camera-only capture", () => {
    const onSelect = vi.fn();
    render(
      <ProductImageField
        name="Indomie"
        selectedFile={null}
        onSelect={onSelect}
      />,
    );

    const imageInput = screen.getByLabelText("Add image") as HTMLInputElement;
    expect(imageInput.type).toBe("file");
    expect(imageInput.hasAttribute("capture")).toBe(false);
    expect(screen.queryByLabelText("Take photo")).toBeNull();
    expect(screen.queryByText("Optional")).toBeNull();
    expect(screen.queryByLabelText("Remove photo")).toBeNull();

    const file = new File(["img"], "noodles.png", { type: "image/png" });
    fireEvent.change(imageInput, { target: { files: [file] } });
    expect(onSelect).toHaveBeenCalledWith(file);
  });

  it("shows Edit image and Remove photo when an image already exists", () => {
    const onRemove = vi.fn();
    render(
      <ProductImageField
        name="Indomie"
        imageUrl="https://cdn.example/indomie.webp"
        selectedFile={null}
        onSelect={vi.fn()}
        onRemove={onRemove}
      />,
    );

    expect(screen.queryByLabelText("Add image")).toBeNull();
    const editInput = screen.getByLabelText("Edit image") as HTMLInputElement;
    expect(editInput.type).toBe("file");
    expect(editInput.hasAttribute("capture")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

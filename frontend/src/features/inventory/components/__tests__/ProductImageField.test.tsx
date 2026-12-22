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
  it("opens the gallery for Add photo and the rear camera for Take photo", () => {
    const onSelect = vi.fn();
    render(
      <ProductImageField
        name="Indomie"
        selectedFile={null}
        onSelect={onSelect}
      />,
    );

    const galleryInput = screen.getByLabelText("Add photo") as HTMLInputElement;
    const cameraInput = screen.getByLabelText("Take photo") as HTMLInputElement;

    expect(galleryInput.type).toBe("file");
    expect(galleryInput.hasAttribute("capture")).toBe(false);
    expect(cameraInput.type).toBe("file");
    expect(cameraInput.getAttribute("capture")).toBe("environment");

    expect(screen.queryByText("Optional")).toBeNull();
    expect(screen.queryByLabelText("Remove photo")).toBeNull();

    const file = new File(["img"], "noodles.png", { type: "image/png" });
    fireEvent.change(galleryInput, { target: { files: [file] } });
    expect(onSelect).toHaveBeenCalledWith(file);
  });

  it("shows Change, Take photo, and Remove photo when an image is selected", () => {
    const onRemove = vi.fn();
    render(
      <ProductImageField
        name="Indomie"
        selectedFile={new File(["img"], "noodles.png", { type: "image/png" })}
        onSelect={vi.fn()}
        onRemove={onRemove}
      />,
    );

    expect(screen.getByLabelText("Change").hasAttribute("capture")).toBe(false);
    expect(screen.getByLabelText("Take photo").getAttribute("capture")).toBe("environment");

    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

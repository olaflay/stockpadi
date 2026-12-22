import { afterEach, expect, it, vi } from "vitest";
import { uploadProductImage } from "./product-image-upload";
import { db } from "@/lib/db";

afterEach(() => vi.unstubAllGlobals());
it("rejects offline photo changes without creating an offline photo record", async () => {
  vi.stubGlobal("navigator", { onLine: false });
  const put = vi.spyOn(db.productImages, "put");
  await expect(uploadProductImage("product-id", "business-id", null)).rejects.toThrow("Connect to the internet");
  expect(put).not.toHaveBeenCalled();
  put.mockRestore();
});

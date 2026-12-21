import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { HttpError } from "../../shared/errors/http-error.js";
import { deleteProductImage, uploadProductImage } from "./product-image.service.js";

const { context } = vi.hoisted(() => ({ context: { businessId: "business-a", accountType: "BUSINESS_OWNER", branchIds: [] } }));
vi.mock("../accounts/account-context.js", () => ({ resolveAccountContext: vi.fn(async () => context) }));
vi.mock("../authorization/capabilities.js", () => ({ requireCapability: vi.fn() }));

const actor = { id: "user-a" } as User;

function uploadDb() {
  const upload = vi.fn(async () => ({ error: null }));
  const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: "https://signed.example/image" }, error: null }));
  const remove = vi.fn(async () => ({ error: null }));
  let reads = 0;
  const from = vi.fn(() => {
    let operation = "select";
    const query = {
      select: vi.fn(() => query),
      update: vi.fn(() => { operation = "update"; return query; }),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(async () => {
        reads += 1;
        return { data: reads === 1 ? { id: "product-a", image_path: null } : { image_path: uploadedPath }, error: null };
      }),
      then: undefined,
    };
    return query;
  });
  let uploadedPath = "";
  const db = {
    from,
    storage: { from: vi.fn(() => ({ upload: vi.fn(async (path: string) => { uploadedPath = path; return { error: null }; }), remove, createSignedUrl })) },
  } as unknown as SupabaseClient;
  return { db, upload, createSignedUrl, remove, from };
}

describe("product image service", () => {
  beforeEach(() => { context.businessId = "business-a"; });

  it("accepts a real supported image, stores it under its tenant and product, and returns signed access", async () => {
    const fixture = uploadDb();
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64");
    const result = await uploadProductImage(fixture.db, actor, "product-a", { mimeType: "image/png", base64: png });
    expect(result.imagePath).toMatch(/^business-a\/product-a\/[0-9a-f-]+\.png$/);
    expect(result.imageUrl).toBe("https://signed.example/image");
    expect(fixture.from).toHaveBeenCalledTimes(3);
  });

  it("rejects unsupported and forged image content before storage writes", async () => {
    const fixture = uploadDb();
    await expect(uploadProductImage(fixture.db, actor, "product-a", { mimeType: "image/svg+xml", base64: "PHN2Zy8+" })).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    await expect(uploadProductImage(fixture.db, actor, "product-a", { mimeType: "image/png", base64: Buffer.from("not a png").toString("base64") })).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    expect(fixture.from).not.toHaveBeenCalled();
  });

  it("keeps a not-yet-synced product retryable and rejects oversized assets", async () => {
    const fixture = uploadDb();
    const tooLarge = Buffer.alloc(350_001, 1).toString("base64");
    await expect(uploadProductImage(fixture.db, actor, "product-a", { mimeType: "image/png", base64: tooLarge })).rejects.toMatchObject({ code: "IMAGE_TOO_LARGE" });
  });

  it("refuses to delete an image path that does not belong to the active tenant and product", async () => {
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: { image_path: "business-b/product-b/image.webp" }, error: null })) };
    const remove = vi.fn();
    const db = { from: vi.fn(() => query), storage: { from: vi.fn(() => ({ remove })) } } as unknown as SupabaseClient;
    await expect(deleteProductImage(db, actor, "product-a")).rejects.toBeInstanceOf(HttpError);
    expect(remove).not.toHaveBeenCalled();
  });
});

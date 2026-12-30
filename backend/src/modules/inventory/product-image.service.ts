import type { SupabaseClient, User } from "@supabase/supabase-js";
import { HttpError } from "../../shared/errors/http-error.js";
import { resolveAccountContext } from "../accounts/account-context.js";
import { requireCapability } from "../authorization/capabilities.js";

const BUCKET = "product-images";
const MAX_BYTES = 350_000;
const MIME_EXTENSIONS: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

function objectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "INVALID_BODY", "Image data is required");
  return value as Record<string, unknown>;
}

export async function uploadProductImage(db: SupabaseClient, actor: User, productId: string, input: unknown) {
  const context = await resolveAccountContext(db, actor);
  if (!context.businessId) throw new HttpError(403, "FORBIDDEN", "A business account is required");
  requireCapability(context, "MANAGE_PRODUCTS");
  const body = objectBody(input);
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
  const extension = MIME_EXTENSIONS[mimeType];
  if (!extension || typeof body.base64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.base64)) {
    throw new HttpError(400, "INVALID_IMAGE", "Choose a supported product image.");
  }
  const bytes = Buffer.from(body.base64, "base64");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new HttpError(413, "IMAGE_TOO_LARGE", "Product images must be 350 KB or smaller.");
  const validSignature = mimeType === "image/webp"
    ? bytes.length > 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
    : mimeType === "image/jpeg"
      ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!validSignature) throw new HttpError(400, "INVALID_IMAGE", "The selected file is not a valid image.");
  const { data: product, error: productError } = await db.from("products").select("id, image_path").eq("id", productId).eq("business_id", context.businessId).maybeSingle();
  if (productError) throw new HttpError(500, "PRODUCT_IMAGE_FAILED", productError.message);
  if (!product) throw new HttpError(409, "PRODUCT_NOT_SYNCED", "Product details are still syncing. The photo will retry automatically.");

  const path = `${context.businessId}/${productId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: mimeType, upsert: true, cacheControl: "3600" });
  if (uploadError) throw new HttpError(502, "PRODUCT_IMAGE_UPLOAD_FAILED", uploadError.message);
  const { error: updateError } = await db.from("products").update({ image_path: path, updated_at: new Date().toISOString() }).eq("id", productId).eq("business_id", context.businessId);
  if (updateError) {
    await db.storage.from(BUCKET).remove([path]);
    throw new HttpError(500, "PRODUCT_IMAGE_SAVE_FAILED", updateError.message);
  }
  const { data: current } = await db.from("products").select("image_path").eq("id", productId).eq("business_id", context.businessId).maybeSingle();
  if ((current?.image_path as string | null) !== path) {
    await db.storage.from(BUCKET).remove([path]);
    const currentPath = current?.image_path as string | null;
    if (!currentPath) return { imagePath: null, imageUrl: null };
    const { data: currentSigned } = await db.storage.from(BUCKET).createSignedUrl(currentPath, 60 * 60 * 24 * 7);
    return { imagePath: currentPath, imageUrl: currentSigned?.signedUrl ?? "" };
  }
  if (product.image_path && product.image_path !== path) await db.storage.from(BUCKET).remove([product.image_path]);
  const { data: signed, error: signError } = await db.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 7);
  if (signError || !signed) throw new HttpError(502, "PRODUCT_IMAGE_URL_FAILED", "The photo was saved but could not be opened yet.");
  return { imagePath: path, imageUrl: signed.signedUrl };
}

export async function deleteProductImage(db: SupabaseClient, actor: User, productId: string) {
  const context = await resolveAccountContext(db, actor);
  if (!context.businessId) throw new HttpError(403, "FORBIDDEN", "A business account is required");
  requireCapability(context, "MANAGE_PRODUCTS");
  const { data: product, error } = await db.from("products").select("image_path").eq("id", productId).eq("business_id", context.businessId).maybeSingle();
  if (error) throw new HttpError(500, "PRODUCT_IMAGE_FAILED", error.message);
  if (!product) return { imagePath: null, imageUrl: null };
  const path = product.image_path as string | null;
  if (path && !path.startsWith(`${context.businessId}/${productId}/`)) throw new HttpError(403, "FORBIDDEN", "Product image path is outside this business.");
  if (path) {
    const { error: removeError } = await db.storage.from(BUCKET).remove([path]);
    if (removeError) throw new HttpError(502, "PRODUCT_IMAGE_DELETE_FAILED", removeError.message);
  }
  const { error: updateError } = await db.from("products").update({ image_path: null, updated_at: new Date().toISOString() }).eq("id", productId).eq("business_id", context.businessId);
  if (updateError) throw new HttpError(500, "PRODUCT_IMAGE_SAVE_FAILED", updateError.message);
  return { imagePath: null, imageUrl: null };
}

import { db, type LocalProductImage } from "@/lib/db";
import { serverDelete, serverPut, BackendRequestError } from "@/platform/api/backend-client";
import { getLocalBusinessId } from "@/lib/local-tenant";

const MAX_IMAGE_BYTES = 350_000;
let flushing = false;

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not prepare this photo."));
    reader.onload = () => {
      const value = String(reader.result ?? "");
      const comma = value.indexOf(",");
      if (comma < 0) reject(new Error("Could not prepare this photo."));
      else resolve(value.slice(comma + 1));
    };
    reader.readAsDataURL(blob);
  });
}

async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("This browser cannot prepare product photos.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const width of [1280, 1024, 800, 640]) {
      const resize = Math.min(1, width / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * resize));
      canvas.height = Math.max(1, Math.round(bitmap.height * resize));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.76, 0.58, 0.42]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
        if (blob && blob.size <= MAX_IMAGE_BYTES) return blob;
      }
    }
    throw new Error("This photo is too large to prepare. Choose a smaller image.");
  } finally {
    bitmap.close();
  }
}

export async function queueProductImage(productId: string, businessId: string, file: File | null): Promise<void> {
  const now = new Date().toISOString();
  if (!file) {
    await db.productImages.put({ productId, businessId, blob: null, mimeType: null, imagePath: null, imageUrl: null, status: "remove-pending", updatedAt: now, lastError: null });
    await db.products.update(productId, { imagePath: null, imageUrl: null, imagePending: true });
    void flushProductImageQueue();
    return;
  }
  const blob = await compressImage(file);
  const row: LocalProductImage = { productId, businessId, blob, mimeType: blob.type, imagePath: null, imageUrl: null, status: "pending", updatedAt: now, lastError: null };
  await db.productImages.put(row);
  await db.products.update(productId, { imageUrl: null, imagePending: true });
  void flushProductImageQueue();
}

export async function flushProductImageQueue(): Promise<void> {
  if (flushing || typeof navigator !== "undefined" && navigator.onLine === false) return;
  flushing = true;
  try {
    const businessId = await getLocalBusinessId();
    if (!businessId) return;
    const pending = (await db.productImages.toArray()).filter((image) => image.businessId === businessId && (image.status === "pending" || image.status === "remove-pending"));
    for (const image of pending) {
      try {
        if (image.status === "remove-pending") {
          await serverDelete(`/api/products/${encodeURIComponent(image.productId)}/image`);
          await db.transaction("rw", db.productImages, db.products, async () => {
            const latest = await db.productImages.get(image.productId);
            if (latest?.updatedAt !== image.updatedAt || latest.status !== "remove-pending") return;
            await db.productImages.delete(image.productId);
            await db.products.update(image.productId, { imagePath: null, imageUrl: null, imagePending: false });
          });
          continue;
        }
        if (!image.blob) throw new Error("The queued photo is missing. Choose the image again.");
        const base64 = typeof FileReader === "undefined"
          ? Buffer.from(await image.blob.arrayBuffer()).toString("base64")
          : await dataUrl(image.blob);
        const result = await serverPut<{ imagePath: string; imageUrl: string }>(`/api/products/${encodeURIComponent(image.productId)}/image`, { mimeType: image.mimeType, base64 }, { timeoutMs: 30_000 });
        await db.transaction("rw", db.productImages, db.products, async () => {
          const latest = await db.productImages.get(image.productId);
          if (latest?.updatedAt !== image.updatedAt || latest.status !== "pending") return;
          await db.productImages.put({ ...image, status: "synced", imagePath: result.imagePath, imageUrl: result.imageUrl, updatedAt: new Date().toISOString(), lastError: null });
          await db.products.update(image.productId, { imagePath: result.imagePath, imageUrl: result.imageUrl, imagePending: false });
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Photo upload will retry when the connection is ready.";
        await db.productImages.update(image.productId, { lastError: message });
        if (error instanceof BackendRequestError && error.status !== 409 && error.status < 500) continue;
      }
    }
  } finally {
    flushing = false;
  }
}

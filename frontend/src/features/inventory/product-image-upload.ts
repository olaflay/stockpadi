import { db } from "@/lib/db";
import { BackendRequestError, serverDelete, serverPut } from "@/platform/api/backend-client";
import { runSyncCycle } from "@/features/sync/SyncCoordinator";

const MAX_IMAGE_BYTES = 350_000;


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

async function encodeCanvasBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mimeType, quality));
}

async function compressImage(file: File): Promise<Blob> {
  if (file.type && !file.type.startsWith("image/")) throw new Error("Choose an image file.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("This browser cannot prepare product photos.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const mimeType of ["image/webp", "image/jpeg"] as const) {
      for (const width of [1280, 1024, 800, 640]) {
        const resize = Math.min(1, width / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * resize));
        canvas.height = Math.max(1, Math.round(bitmap.height * resize));
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.76, 0.58, 0.42]) {
          const blob = await encodeCanvasBlob(canvas, mimeType, quality);
          if (blob && blob.type === mimeType && blob.size <= MAX_IMAGE_BYTES) return blob;
        }
      }
    }
    throw new Error("This photo is too large to prepare. Choose a smaller image.");
  } finally {
    bitmap.close();
  }
}

/** Online-only upload. Photos never enter IndexedDB or the domain outbox. */
export async function uploadProductImage(productId: string, _businessId: string, file: File | null): Promise<void> {
  if (!navigator.onLine) throw new Error("Connect to the internet to change product photos.");
  const blob = file ? await compressImage(file) : null;
  // Product metadata must exist on the server before attaching its image.
  await runSyncCycle("manual");

  const putImage = async () => {
    if (!blob) {
      return serverDelete<{ imagePath: null; imageUrl: null }>(`/api/products/${encodeURIComponent(productId)}/image`);
    }
    const base64 = await dataUrl(blob);
    const body = { mimeType: blob.type || "image/webp", base64 };
    try {
      return await serverPut<{ imagePath: string; imageUrl: string }>(`/api/products/${encodeURIComponent(productId)}/image`, body, { timeoutMs: 30_000 });
    } catch (error) {
      if (error instanceof BackendRequestError && error.status === 409) {
        await runSyncCycle("manual");
        return serverPut<{ imagePath: string; imageUrl: string }>(`/api/products/${encodeURIComponent(productId)}/image`, body, { timeoutMs: 30_000 });
      }
      throw error;
    }
  };

  const result = await putImage();
  await db.products.update(productId, { imagePath: result.imagePath, imageUrl: result.imageUrl, imagePending: false });
}

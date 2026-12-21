"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { getBrandingConfig } from "@/config/branding";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";

/** Lightweight, white-label image slot used until a product has its own photo. */
export function ProductImagePlaceholder({ name, productId, imageUrl, imagePending = false, className = "" }: { name: string; productId?: string; imageUrl?: string | null; imagePending?: boolean; className?: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const [cachedBlobUrl, setCachedBlobUrl] = useState<string | null>(null);
  const logoUrl = getBrandingConfig().logoUrl;
  const shouldReadCache = Boolean(productId && (imageUrl || imagePending));
  const cached = useLiveQuery(() => shouldReadCache && productId ? db.productImages.get(productId) : undefined, [productId, shouldReadCache]);

  useEffect(() => {
    if (!cached?.blob) {
      setCachedBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(cached.blob);
    setCachedBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [cached?.blob]);

  useEffect(() => {
    if (!productId || !imageUrl || cached?.blob || typeof fetch !== "function") return;
    const controller = new AbortController();
    void fetch(imageUrl, { signal: controller.signal, cache: "force-cache" }).then(async (response) => {
      if (!response.ok) return;
      const blob = await response.blob();
      if (!blob.type.startsWith("image/")) return;
      const product = await db.products.get(productId);
      if (!product?.businessId || controller.signal.aborted) return;
      const existing = await db.productImages.get(productId);
      if (existing && existing.status !== "synced") return;
      await db.productImages.put({ productId, businessId: product.businessId, blob, mimeType: blob.type, imagePath: product.imagePath ?? null, imageUrl, status: "synced", updatedAt: new Date().toISOString(), lastError: null });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [productId, imageUrl, cached?.blob]);

  const source = imageFailed ? cachedBlobUrl ?? logoUrl : imageUrl ?? cachedBlobUrl ?? logoUrl;

  return (
    <div
      aria-label={`Image for ${name}`}
      className={`relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] bg-surface-container-high text-on-surface-muted ${className}`}
    >
      {source && !imageFailed ? (
        <Image
          src={source}
          alt=""
          fill
          sizes="48px"
          unoptimized
          onError={() => setImageFailed(true)}
          className="object-cover"
        />
      ) : (
        <span aria-hidden className="text-[length:var(--font-size-label)] font-semibold">
          {name.trim().slice(0, 1).toLocaleUpperCase()}
        </span>
      )}
    </div>
  );
}

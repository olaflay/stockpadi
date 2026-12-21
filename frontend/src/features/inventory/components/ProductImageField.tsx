"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { ProductImagePlaceholder } from "@/components/ui/ProductImagePlaceholder";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";

export function ProductImageField({ name, productId, imageUrl, selectedFile, onSelect, onRemove, error }: {
  name: string;
  productId?: string;
  imageUrl?: string | null;
  selectedFile: File | null;
  onSelect: (file: File) => void;
  onRemove?: () => void;
  error?: string | null;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const queuedImage = useLiveQuery(() => productId ? db.productImages.get(productId) : undefined, [productId]);
  useEffect(() => {
    if (!selectedFile) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);
  const shownUrl = previewUrl ?? imageUrl;

  return (
    <section className="flex items-center gap-3 rounded-[var(--radius-card)] bg-surface-container-low p-3" aria-label="Product photo">
      {shownUrl ? (
        <div className="relative size-16 shrink-0 overflow-hidden rounded-[var(--radius-control)] bg-surface-container-high">
          <ProductImagePlaceholder name={name} productId={productId} imageUrl={shownUrl} className="size-16" />
        </div>
      ) : <ProductImagePlaceholder name={name} productId={productId} />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-on-surface">Product photo</p>
        <p className="mt-0.5 text-xs text-on-surface-muted">Optional · compressed on this device and synced when online</p>
        {queuedImage?.status === "pending" && <p role="status" className="mt-1 text-xs text-warning">Photo saved on this device · waiting to sync</p>}
        {queuedImage?.status === "remove-pending" && <p role="status" className="mt-1 text-xs text-warning">Photo removal will sync when online</p>}
        {(error || queuedImage?.lastError) && <p role="status" className="mt-1 text-xs text-warning">{error || queuedImage?.lastError}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="inline-flex min-h-[var(--touch-target-min)] cursor-pointer items-center gap-2 rounded-[var(--radius-control)] bg-surface-container-high px-3 text-sm font-medium text-on-surface hover:bg-surface-container-highest focus-within:ring-2 focus-within:ring-brand-accent">
            <ImagePlus size={17} aria-hidden />
            <span>{shownUrl ? "Change photo" : "Add photo"}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onSelect(file); event.currentTarget.value = ""; }} className="sr-only" />
          </label>
          {shownUrl && onRemove && (
            <button type="button" onClick={onRemove} className="inline-flex min-h-[var(--touch-target-min)] items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm font-medium text-danger hover:bg-danger/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger">
              <Trash2 size={16} aria-hidden /> Remove
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

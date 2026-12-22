"use client";

import type { ChangeEvent } from "react";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { ProductImagePlaceholder } from "@/components/ui/ProductImagePlaceholder";
import { useObjectUrl } from "@/lib/use-object-url";

const ACCEPTED_TYPES = "image/jpeg,image/png,image/webp";

export function ProductImageField({ name, productId, imageUrl, selectedFile, onSelect, onRemove, error }: {
  name: string;
  productId?: string;
  imageUrl?: string | null;
  selectedFile: File | null;
  onSelect: (file: File) => void;
  onRemove?: () => void;
  error?: string | null;
}) {
  const previewUrl = useObjectUrl(selectedFile);
  const shownUrl = previewUrl ?? imageUrl;

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (file) onSelect(file);
    event.currentTarget.value = "";
  };

  const actionClass =
    "inline-flex min-h-[var(--touch-target-min)] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] bg-surface-container-high px-2.5 text-[length:var(--font-size-label)] font-medium text-on-surface transition-colors hover:bg-surface-container-highest active:scale-[0.98] has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-accent";

  return (
    <section className="flex flex-col gap-1.5" aria-label="Product photo">
      <div className="flex items-center gap-2.5">
        {shownUrl ? (
          <div className="relative size-12 shrink-0 overflow-hidden rounded-[var(--radius-control)] bg-surface-container-high">
            <ProductImagePlaceholder name={name} productId={productId} imageUrl={shownUrl} className="size-12" />
          </div>
        ) : (
          <ProductImagePlaceholder name={name} productId={productId} />
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {/* No `capture` attribute so Android Chrome opens the gallery directly. */}
          <label className={actionClass}>
            <ImagePlus size={16} aria-hidden />
            <span>{shownUrl ? "Change" : "Add photo"}</span>
            <input type="file" accept={ACCEPTED_TYPES} onChange={handleFileChange} className="sr-only" />
          </label>
          {/* `capture="environment"` launches the phone's rear camera directly. */}
          <label className={actionClass}>
            <Camera size={16} aria-hidden />
            <span>Take photo</span>
            <input type="file" accept={ACCEPTED_TYPES} capture="environment" onChange={handleFileChange} className="sr-only" />
          </label>
          {shownUrl && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label="Remove photo"
              className="inline-flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-danger/10 text-danger transition-colors hover:bg-danger/15 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
            >
              <Trash2 size={16} aria-hidden />
            </button>
          )}
        </div>
      </div>
      {error && <p role="status" className="text-[length:var(--font-size-caption)] text-warning">{error}</p>}
    </section>
  );
}

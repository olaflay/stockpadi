"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Camera, ImagePlus, X } from "lucide-react";
import { RippleButton } from "@/components/ui/Ripple";

/** Receipt capture shell for the separately developed OCR engine integration. */
export function ReceiptCaptureDialog({ onClose, mode = "receipt" }: { onClose: () => void; mode?: "receipt" | "purchase-document" }) {
  const isPurchaseDocument = mode === "purchase-document";
  const [preview, setPreview] = useState<{ url: string } | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const url = preview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [preview]);

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-capture-title"
        className="w-full max-w-lg rounded-t-[var(--radius-focus-block)] bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-elevation-3 sm:rounded-[var(--radius-focus-block)]"
      >
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 id="receipt-capture-title" className="text-[length:var(--font-size-title)] font-semibold text-on-surface">
            {isPurchaseDocument ? "Scan a supplier document" : "Scan a receipt"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt scan"
            className="flex min-h-[var(--touch-target-min)] min-w-[var(--touch-target-min)] items-center justify-center rounded-full text-on-surface-muted hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
          >
            <X size={20} aria-hidden />
          </button>
        </header>

        {preview ? (
          <Image src={preview.url} alt="Receipt photo preview" width={960} height={640} unoptimized className="max-h-[45dvh] w-full rounded-[var(--radius-card)] bg-surface-container object-contain" />
        ) : (
          <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] bg-surface-container-low px-5 text-center text-on-surface-muted">
            <ImagePlus size={30} aria-hidden />
            <p className="text-[length:var(--font-size-body)]">
              {isPurchaseDocument ? "Take a clear photo of the supplier invoice or choose an image." : "Take a clear photo of the receipt or choose an image."}
            </p>
          </div>
        )}

        <div className="mt-4 grid gap-2">
          <label className="flex min-h-[var(--touch-target-min)] cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] bg-brand-accent px-4 text-[length:var(--font-size-body)] font-medium text-brand-accent-contrast focus-within:ring-2 focus-within:ring-brand-accent focus-within:ring-offset-2">
            <Camera size={18} aria-hidden />
            <span>{preview ? "Retake or choose another photo" : "Take or choose a photo"}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                setPreview(file ? { url: URL.createObjectURL(file) } : null);
              }}
              className="sr-only"
            />
          </label>
          <RippleButton
            type="button"
            onClick={onClose}
            className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-surface-container-high px-4 text-[length:var(--font-size-body)] font-medium text-on-surface"
          >
            Close
          </RippleButton>
          <Link href="/purchases/new" onClick={onClose} className="py-2 text-center text-[length:var(--font-size-body)] font-medium text-brand-accent">
            Enter delivery manually
          </Link>
        </div>
        <p className="mt-3 text-center text-[length:var(--font-size-caption)] text-on-surface-muted">
          OCR processing is not available yet. You can continue with manual delivery entry.
        </p>
      </section>
    </div>
  );
}

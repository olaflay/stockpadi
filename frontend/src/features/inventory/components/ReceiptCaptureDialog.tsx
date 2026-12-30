"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Camera, ImagePlus, QrCode, X } from "lucide-react";
import { RippleButton } from "@/components/ui/Ripple";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

type CaptureTab = "upload" | "qr";

interface ReceiptCaptureDialogProps {
  onClose: () => void;
  mode?: "receipt" | "purchase-document";
  /** Switch cleanly to the live camera barcode / QR viewfinder. */
  onSwitchToScanner?: () => void;
  /** Called if the user uploads an image containing a readable barcode or QR code. */
  onDecodedCode?: (code: string) => void;
}

/** Tabbed capture and upload dialog supporting QR scan, camera photo, and gallery upload. */
export function ReceiptCaptureDialog({
  onClose,
  mode = "receipt",
  onSwitchToScanner,
  onDecodedCode,
}: ReceiptCaptureDialogProps) {
  const isPurchaseDocument = mode === "purchase-document";
  const [activeTab, setActiveTab] = useState<CaptureTab>("upload");
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const [qrStatus, setQrStatus] = useState<string | null>(null);
  const [decodingQr, setDecodingQr] = useState(false);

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

  const handlePhotoSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setPreview({ url: URL.createObjectURL(file), name: file.name });
  };

  const handleDecodeQrImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setDecodingQr(true);
    setQrStatus(null);
    const objectUrl = URL.createObjectURL(file);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/library");
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(objectUrl);
      const code = result.getText().trim();
      if (code) {
        if (onDecodedCode) {
          onDecodedCode(code);
          onClose();
          return;
        }
        setQrStatus(`Detected code: ${code}`);
      } else {
        setQrStatus("No barcode or QR code found in that image.");
      }
    } catch {
      setQrStatus("No barcode or QR code found in that image. Try a clearer photo or use the live camera.");
    } finally {
      URL.revokeObjectURL(objectUrl);
      setDecodingQr(false);
    }
  };

  return (
    <div
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center bg-scrim p-0 animate-modal-scrim-in sm:items-center sm:p-4"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-capture-title"
        className="w-full max-w-lg rounded-t-[var(--radius-focus-block)] bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-elevation-3)] animate-sheet-up sm:rounded-[var(--radius-focus-block)] sm:p-5 sm:animate-dialog-pop"
      >
        <header className="mb-3.5 flex items-center justify-between gap-3">
          <h2 id="receipt-capture-title" className="text-[length:var(--font-size-title)] font-semibold text-on-surface">
            {isPurchaseDocument ? "Scan a supplier document" : "Scan a receipt"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt scan"
            className="flex min-h-[var(--touch-target-min)] min-w-[var(--touch-target-min)] items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
          >
            <X size={20} aria-hidden />
          </button>
        </header>

        <div className="mb-4">
          <SegmentedControl
            options={[
              { value: "upload", label: "Upload" },
              { value: "qr", label: "Scan QR" },
            ]}
            selected={activeTab}
            onChange={(value) => {
              setActiveTab(value as CaptureTab);
              setQrStatus(null);
            }}
            size="compact"
            ariaLabel="Capture mode"
          />
        </div>

        {activeTab === "upload" ? (
          <div role="tabpanel" aria-label="Upload photo" className="flex flex-col gap-3.5">
            {preview ? (
              <div className="relative overflow-hidden rounded-[var(--radius-card)] bg-surface-container-low">
                <Image
                  src={preview.url}
                  alt="Selected document preview"
                  width={960}
                  height={640}
                  unoptimized
                  className="max-h-[38dvh] w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  aria-label="Clear selected photo"
                  className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-surface-container-high/90 text-on-surface shadow-elevation-1 hover:bg-surface-container-highest"
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
            ) : (
              <div className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed border-outline-variant/60 bg-surface-container-low px-5 py-5 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-high text-on-surface-muted">
                  <ImagePlus size={22} aria-hidden />
                </span>
                <p className="text-sm font-medium text-on-surface">
                  {isPurchaseDocument ? "Add a photo of your invoice" : "Add a photo of your receipt"}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              {/* No `capture` attribute so mobile opens the photo gallery / file picker directly. */}
              <label className="flex min-h-[var(--touch-target-min)] cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] bg-surface-container-high px-3 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest active:scale-[0.98] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-accent">
                <ImagePlus size={18} aria-hidden />
                <span>Upload image</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="sr-only"
                />
              </label>
              {/* `capture="environment"` opens the rear camera directly. */}
              <label className="flex min-h-[var(--touch-target-min)] cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] bg-brand-accent px-3 text-sm font-semibold text-brand-accent-contrast transition-transform hover:brightness-105 active:scale-[0.98] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-accent has-[:focus-visible]:ring-offset-2">
                <Camera size={18} aria-hidden />
                <span>Take picture</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoSelect}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        ) : (
          <div role="tabpanel" aria-label="Scan QR" className="flex flex-col gap-3.5">
            <div className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] bg-surface-container-low px-5 py-5 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-container text-on-brand-container">
                <QrCode size={22} aria-hidden />
              </span>
              <p className="text-sm font-medium text-on-surface">
                Scan a barcode or QR code
              </p>
            </div>

            {qrStatus && (
              <p role="status" className="rounded-[var(--radius-control)] bg-surface-container px-3 py-2 text-center text-xs font-medium text-on-surface">
                {qrStatus}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {onSwitchToScanner && (
                <RippleButton
                  type="button"
                  onClick={() => {
                    onClose();
                    onSwitchToScanner();
                  }}
                  className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast transition-transform hover:brightness-105"
                >
                  <Camera size={18} aria-hidden />
                  <span>Open camera</span>
                </RippleButton>
              )}
              <label className={`flex min-h-[var(--touch-target-min)] cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest ${!onSwitchToScanner ? "sm:col-span-2" : ""}`}>
                <ImagePlus size={18} aria-hidden />
                <span>{decodingQr ? "Reading code…" : "Upload QR image"}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={decodingQr}
                  onChange={(event) => void handleDecodeQrImage(event)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/30 pt-3">
          <Link
            href="/purchases/new"
            onClick={onClose}
            className="inline-flex min-h-10 items-center text-xs font-semibold text-brand-accent hover:underline"
          >
            Enter delivery manually
          </Link>
          <RippleButton
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-[var(--radius-control)] bg-surface-container px-4 text-xs font-semibold text-on-surface hover:bg-surface-container-high"
          >
            Cancel
          </RippleButton>
        </div>
      </section>
    </div>
  );
}

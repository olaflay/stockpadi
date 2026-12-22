"use client";

import { Modal } from "./Modal";
import { FileText, QrCode, ReceiptText } from "lucide-react";

export type ScannerMode = "code" | "receipt" | "purchase-document";

type ScannerModePickerProps = {
  allowDocuments: boolean;
  onSelect: (mode: ScannerMode) => void;
  onClose: () => void;
  intent?: "general" | "products";
};

export function ScannerModePicker({
  allowDocuments,
  onSelect,
  onClose,
  intent = "general",
}: ScannerModePickerProps) {
  const isProductFlow = intent === "products";
  const options = [
    { mode: "code" as const, label: "Barcode or QR code", description: isProductFlow ? "Find a product or update its details" : "Find or add a product", icon: QrCode },
    ...(allowDocuments
      ? [
          { mode: "receipt" as const, label: isProductFlow ? "Update from a receipt" : "Receipt", description: "Add delivered items to stock", icon: ReceiptText },
          { mode: "purchase-document" as const, label: isProductFlow ? "Update from a supplier document" : "Supplier document", description: "Capture an invoice or delivery note", icon: FileText },
        ]
      : []),
  ];

  return (
    <Modal isOpen onClose={onClose} title="Choose what to scan">
        <div className="flex flex-col gap-1">
          {options.map((option) => {
            const Icon = option.icon;
            return (
              <button key={option.mode} type="button" onClick={() => onSelect(option.mode)} className="flex min-h-[var(--touch-target-min)] items-center gap-3 rounded-[var(--radius-control)] px-3 text-left text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-muted"><Icon size={19} aria-hidden /></span>
                <span className="min-w-0"><span className="block text-sm font-medium">{option.label}</span><span className="block text-xs text-on-surface-muted">{option.description}</span></span>
              </button>
            );
          })}
        </div>
        {allowDocuments && <p className="mt-2 px-3 text-xs text-on-surface-muted">Document capture is ready for the scan and stock update flow. Text recognition is not connected yet.</p>}
    </Modal>
  );
}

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
    {
      mode: "code" as const,
      label: "Barcode or QR code",
      description: "Scan to find a product",
      icon: QrCode,
      badgeClass: "bg-brand-container text-on-brand-container",
    },
    ...(allowDocuments
      ? [
          {
            mode: "receipt" as const,
            label: isProductFlow ? "Update from a receipt" : "Receipt",
            description: "Upload or snap a photo",
            icon: ReceiptText,
            badgeClass: "bg-secondary-container text-on-secondary-container",
          },
          {
            mode: "purchase-document" as const,
            label: isProductFlow ? "Update from a supplier document" : "Supplier document",
            description: "Invoice or delivery note",
            icon: FileText,
            badgeClass: "bg-surface-container-highest text-on-surface",
          },
        ]
      : []),
  ];

  return (
    <Modal isOpen onClose={onClose} title="Choose what to scan">
      <div className="flex flex-col gap-1.5">
        {options.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.mode}
              type="button"
              onClick={() => onSelect(option.mode)}
              className="flex min-h-[var(--touch-target-min)] items-center gap-3 rounded-[var(--radius-control)] p-2.5 text-left text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${option.badgeClass}`}>
                <Icon size={19} aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{option.label}</span>
                <span className="block text-xs text-on-surface-muted">{option.description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

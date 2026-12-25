"use client";

import { useState } from "react";
import { FileImage, FileText } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RippleButton } from "@/components/ui/Ripple";
import { useToast } from "@/components/ui/Toast";
import type { CustomerCreditMovement } from "@/lib/db";
import {
  shareCreditStatementImage,
  shareCreditStatementPdf,
} from "@/features/customers/credit-statement-share";

export interface ShareStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessName: string;
  customerName: string;
  customerPhone: string | null;
  balance: number;
  movements: CustomerCreditMovement[];
}

/**
 * Shared sheet for exporting or sharing a customer's dated credit statement as PDF or image.
 */
export function ShareStatementModal({
  isOpen,
  onClose,
  businessName,
  customerName,
  customerPhone,
  balance,
  movements,
}: ShareStatementModalProps) {
  const { showToast } = useToast();
  const [sharing, setSharing] = useState<"pdf" | "image" | null>(null);

  async function handleShare(kind: "pdf" | "image") {
    setSharing(kind);
    try {
      const statement = {
        businessName,
        customerName,
        customerPhone,
        balance: Math.max(balance, 0),
        generatedAt: new Date(),
        movements,
      };
      const outcome =
        kind === "pdf"
          ? await shareCreditStatementPdf(statement)
          : await shareCreditStatementImage(statement);
      showToast(outcome === "shared" ? "Statement shared" : "Statement downloaded", "success");
      onClose();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      showToast("Couldn't prepare the statement. Try again.", "danger");
    } finally {
      setSharing(null);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Share debt statement" variant="sheet">
      <div className="flex flex-col gap-3">
        <p className="text-[length:var(--font-size-body)] text-on-surface-muted leading-relaxed">
          Choose a format. On supported phones the share menu opens automatically; otherwise the file downloads.
        </p>
        <RippleButton
          type="button"
          onClick={() => void handleShare("pdf")}
          disabled={sharing !== null}
          className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-credit px-4 text-sm font-semibold text-on-credit disabled:opacity-50"
        >
          <FileText size={18} aria-hidden />
          <span>{sharing === "pdf" ? "Preparing PDF..." : "Share PDF"}</span>
        </RippleButton>
        <RippleButton
          type="button"
          onClick={() => void handleShare("image")}
          disabled={sharing !== null}
          className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-credit-container px-4 text-sm font-semibold text-on-credit-container disabled:opacity-50"
        >
          <FileImage size={18} aria-hidden />
          <span>{sharing === "image" ? "Preparing image..." : "Share image"}</span>
        </RippleButton>
      </div>
    </Modal>
  );
}

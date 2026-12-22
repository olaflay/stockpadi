import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { formatCurrency } from "@/lib/format";
import { fromKobo, toKobo } from "@/lib/kobo";
import type { ParkedSale } from "@/features/pos/parked-sales";

export function ParkedSalesModal(props: {
  isOpen: boolean;
  onClose: () => void;
  parkedSales: ParkedSale[];
  hasActiveCart?: boolean;
  onResume: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [saleToDiscard, setSaleToDiscard] = useState<string | null>(null);
  const [saleToReplace, setSaleToReplace] = useState<string | null>(null);

  function handleResumeClick(id: string) {
    if (props.hasActiveCart) {
      setSaleToReplace(id);
      return;
    }
    props.onResume(id);
    props.onClose();
  }

  return (
    <Modal
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={props.parkedSales.length <= 1 ? "Held sale" : "Held sales"}
    >
      <div className="flex flex-col gap-3">
        <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
          Resume or discard your held sale.
        </p>
        {props.parkedSales.length === 0 ? (
          <p className="py-4 text-center text-xs text-on-surface-muted">No held sale.</p>
        ) : (
          <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
            {props.parkedSales.map((sale) => {
              const saleQty = sale.lines.reduce((sum, line) => sum + line.quantity, 0);
              const saleSubtotalKobo = sale.lines.reduce(
                (sum, line) => sum + toKobo(line.unitPrice) * line.quantity,
                0
              );
              const saleTotal = Math.max(0, fromKobo(saleSubtotalKobo - toKobo(sale.discount)));

              return (
                <li
                  key={sale.id}
                  className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-surface-container p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate font-semibold text-on-surface">{sale.label}</span>
                    <span className="shrink-0 font-number font-bold tabular-nums text-on-surface">
                      {formatCurrency(saleTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 text-on-surface-muted">
                    <span>{saleQty} item{saleQty === 1 ? "" : "s"}{sale.discount > 0 ? ` (incl. −${formatCurrency(sale.discount)} discount)` : ""}</span>
                    <span className="shrink-0 text-[length:var(--font-size-caption)]">{new Date(sale.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <div className="flex gap-2 border-t border-border/40 pt-2">
                    <button
                      type="button"
                      onClick={() => handleResumeClick(sale.id)}
                      className="min-h-[var(--touch-target-min)] flex-1 rounded-[var(--radius-control)] bg-brand-accent px-3 py-1.5 font-semibold text-brand-accent-contrast transition-opacity hover:opacity-90"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => setSaleToDiscard(sale.id)}
                      className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-danger/10 px-3 py-1.5 font-medium text-danger transition-colors hover:bg-danger/20"
                    >
                      Discard
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        isOpen={saleToReplace !== null}
        onClose={() => setSaleToReplace(null)}
        onConfirm={() => {
          if (saleToReplace) {
            props.onResume(saleToReplace);
            props.onClose();
          }
          setSaleToReplace(null);
        }}
        title="Replace current sale?"
        description="Resuming this held sale will replace the items currently in your cart."
        confirmLabel="Replace sale"
        cancelLabel="Keep current"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={saleToDiscard !== null}
        onClose={() => setSaleToDiscard(null)}
        onConfirm={() => {
          if (saleToDiscard) props.onDelete(saleToDiscard);
          setSaleToDiscard(null);
        }}
        title="Discard held sale?"
        description="This held sale will be permanently deleted."
        confirmLabel="Discard sale"
        cancelLabel="Keep"
        variant="danger"
      />
    </Modal>
  );
}

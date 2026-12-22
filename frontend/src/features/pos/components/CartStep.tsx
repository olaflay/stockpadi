import { useState } from "react";
import Link from "next/link";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { RippleButton } from "@/components/ui/Ripple";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { formatCurrency } from "@/lib/format";
import { cartLineKey } from "@/features/pos/use-cart";
import type { CartLine } from "@/features/pos/complete-sale";
import type { Product } from "@/types/product";

export function CartStep(props: {
  cartLines: CartLine[];
  products: Product[];
  itemCount: number;
  subtotal?: number;
  discount?: number;
  total: number;
  onBack: () => void;
  onClearCart: () => void;
  onIncrement: (key: string) => void;
  onDecrement: (key: string) => void;
  onSetQuantity?: (key: string, qty: number) => void;
  onRemoveLine?: (key: string) => void;
  onSetDiscount?: (amount: number) => void;
  onParkSale?: () => void;
  canParkSale?: boolean;
  onContinueToPayment: () => void;
  stockByProduct?: Record<string, number>;
  hideHeader?: boolean;
}) {
  const {
    cartLines,
    products,
    itemCount,
    subtotal = props.total,
    discount = 0,
    total,
    onBack,
    onClearCart,
    onIncrement,
    onDecrement,
    onSetQuantity,
    onRemoveLine,
    onSetDiscount,
    onParkSale,
    canParkSale = true,
    onContinueToPayment,
    stockByProduct,
    hideHeader = false,
  } = props;

  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [discountInput, setDiscountInput] = useState(discount > 0 ? String(discount) : "");
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // `undefined` means the stock query has not resolved yet. It must NOT be
  // read as "no problem": unresolved blocks checkout and increment.
  // Once resolved, untracked products (stock === undefined) are not artificially clamped to 0.
  const isStockResolved = stockByProduct !== undefined;
  const invalidLines = isStockResolved
    ? cartLines.filter((l) => {
        const stock = stockByProduct?.[l.productId];
        if (stock === undefined) return false; // Untracked inventory does not fail the clamp
        return stock < l.quantity * l.conversionFactor;
      })
    : [];
  const hasOutOfStockItem = invalidLines.length > 0;

  function applyDiscount() {
    const val = parseFloat(discountInput);
    if (!Number.isFinite(val) || val < 0) {
      onSetDiscount?.(0);
    } else {
      onSetDiscount?.(Math.min(val, subtotal));
    }
    setShowDiscountModal(false);
  }

  return (
    <div key="cart" className="flex h-full min-w-0 flex-col gap-2.5 animate-step-in">
      {!hideHeader && <ScreenHeader title="Cart" onBack={onBack} />}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 py-0.5">
        <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
          {itemCount} item{itemCount === 1 ? "" : "s"}
        </span>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
          {cartLines.length > 0 && onParkSale && (
            <button
              type="button"
              disabled={!canParkSale}
              title={!canParkSale ? "Resume or discard the held sale first" : undefined}
              onClick={onParkSale}
              className="min-h-[var(--touch-target-min)] flex items-center px-3 rounded-[var(--radius-control)] text-[length:var(--font-size-caption)] text-on-surface-muted font-medium hover:bg-surface-container active:scale-95 touch-manipulation select-none transition-all disabled:cursor-not-allowed disabled:opacity-50"
            >
              Hold sale
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            aria-label="Cancel sale"
            className="min-h-[var(--touch-target-min)] flex items-center px-3 rounded-[var(--radius-control)] text-[length:var(--font-size-caption)] text-danger font-medium hover:bg-danger/5 active:scale-95 touch-manipulation select-none transition-all"
          >
            Cancel sale
          </button>
        </div>
      </div>

      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-1">
        {cartLines.map((line) => {
          const product = products.find((p) => p.id === line.productId);
          if (!product) return null;
          const key = cartLineKey(line.productId, line.unitLabel);
          const stock = stockByProduct?.[line.productId];
          const requestedBase = line.quantity * line.conversionFactor;
          const isOverStock = isStockResolved && stock !== undefined && requestedBase > stock;
          const maxAvailableQty = stock !== undefined ? Math.max(0, Math.floor(stock / line.conversionFactor)) : line.quantity;
          const canIncrement = !isStockResolved
            ? false
            : stock === undefined
              ? true
              : (line.quantity + 1) * line.conversionFactor <= stock;

          return (
            <li
              key={key}
              className={`flex flex-col gap-2 rounded-[var(--radius-card)] px-4 py-3 text-[length:var(--font-size-body)] transition-colors ${
                isOverStock ? "bg-danger-container text-on-danger-container" : "bg-surface-container"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 leading-snug break-words font-medium text-on-surface">{product.name}</p>
                  <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                    <span className="font-number tabular-nums font-medium">{formatCurrency(line.unitPrice)}</span> / {line.unitLabel}
                  </p>
                </div>

                <div className="flex items-center gap-2 select-none">
                  <button
                    type="button"
                    onClick={() => onDecrement(key)}
                    className={`flex h-[var(--touch-target-min)] w-[var(--touch-target-min)] items-center justify-center rounded-full font-bold text-[length:var(--font-size-title)] transition-all active:scale-90 touch-manipulation ${
                      isOverStock
                        ? "bg-danger/15 text-danger hover:bg-danger/25"
                        : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                    }`}
                    aria-label={`Decrease ${product.name} (${line.unitLabel}) quantity`}
                  >
                    −
                  </button>
                  <span className="w-7 text-center font-number font-bold text-[length:var(--font-size-body-lg)] tabular-nums text-on-surface select-none">{line.quantity}</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (canIncrement) {
                        onIncrement(key);
                      }
                    }}
                    disabled={!canIncrement}
                    className={`flex h-[var(--touch-target-min)] w-[var(--touch-target-min)] items-center justify-center rounded-full font-bold text-[length:var(--font-size-title)] transition-all active:scale-90 touch-manipulation ${
                      !canIncrement
                        ? "bg-surface-container-high/40 text-on-surface-muted opacity-40 cursor-not-allowed"
                        : isOverStock
                        ? "bg-danger/15 text-danger hover:bg-danger/25"
                        : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                    }`}
                    aria-label={`Increase ${product.name} (${line.unitLabel}) quantity`}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Zero-dead-end warning and quick-recovery CTAs for out-of-stock / over-stock lines */}
              {isOverStock && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-danger/20 pt-2 text-xs">
                  <span className="font-semibold text-danger">
                    {stock <= 0 ? "Out of stock on shelf" : (
                      <>Only <span className="font-number tabular-nums font-bold">{stock}</span> in stock (requested <span className="font-number tabular-nums font-bold">{requestedBase}</span>)</>
                    )}
                  </span>
                  <div className="flex items-center gap-2 select-none">
                    {stock > 0 && maxAvailableQty > 0 && onSetQuantity && (
                      <button
                        type="button"
                        onClick={() => onSetQuantity(key, maxAvailableQty)}
                        className="min-h-[44px] rounded bg-danger/10 px-3 py-1 font-bold text-danger hover:bg-danger/20 active:scale-95 touch-manipulation transition-all"
                      >
                        Adjust to <span className="font-number tabular-nums">{maxAvailableQty}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => (onRemoveLine ? onRemoveLine(key) : onDecrement(key))}
                      className="min-h-[44px] inline-flex items-center px-2 text-danger font-medium underline hover:opacity-80 active:scale-95 touch-manipulation transition-all"
                    >
                      Remove
                    </button>
                    <Link
                      href="/purchases/new"
                      className="min-h-[44px] inline-flex items-center px-2 text-brand-accent font-semibold underline hover:opacity-80 active:scale-95 touch-manipulation transition-all"
                    >
                      Restock
                    </Link>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div
        className="mt-auto flex shrink-0 flex-col gap-1.5 pt-2.5 pb-[max(0.75rem,calc(env(safe-area-inset-bottom,0px)+0.5rem))]"
      >
        {hasOutOfStockItem && (
          <div className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger flex items-center justify-between">
            <span>
              {invalidLines.length} item{invalidLines.length === 1 ? "" : "s"} exceed available stock. Adjust or remove to proceed.
            </span>
          </div>
        )}
        {!isStockResolved && cartLines.length > 0 && (
          <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-container px-3 py-2 text-xs font-medium text-on-surface-muted">
            Checking stock before checkout…
          </div>
        )}

        {discount > 0 ? (
          <div className="flex flex-col gap-1 text-[length:var(--font-size-caption)]">
            <div className="flex items-center justify-between text-on-surface-muted">
              <span>Subtotal</span>
              <span className="font-number tabular-nums">{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-brand-accent font-medium">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span>Discount</span>
                <button
                  type="button"
                  onClick={() => {
                    setDiscountInput(String(discount));
                    setShowDiscountModal(true);
                  }}
                  className="inline-flex min-h-[44px] items-center px-2 text-xs underline hover:opacity-80"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => onSetDiscount?.(0)}
                  className="inline-flex min-h-[44px] items-center px-2 text-xs text-danger underline hover:opacity-80"
                >
                  Remove
                </button>
              </div>
              <span className="shrink-0 whitespace-nowrap font-number tabular-nums">−{formatCurrency(discount)}</span>
            </div>
          </div>
        ) : (
          onSetDiscount && cartLines.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setDiscountInput("");
                  setShowDiscountModal(true);
                }}
                className="inline-flex min-h-[44px] items-center px-2 text-[length:var(--font-size-caption)] text-brand-accent font-semibold hover:underline"
              >
                + Add discount
              </button>
            </div>
          )
        )}

        <div className="flex items-center justify-between gap-3 font-semibold text-on-surface">
          <span className="text-[length:var(--font-size-body-lg)]">Total</span>
          <span className="shrink-0 whitespace-nowrap font-number text-[clamp(1.125rem,4.5vw,1.375rem)] font-bold tabular-nums text-on-surface">{formatCurrency(total)}</span>
        </div>
        <RippleButton
          type="button"
          onClick={onContinueToPayment}
          disabled={cartLines.length === 0 || hasOutOfStockItem || !isStockResolved}
          className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-brand-accent px-5 text-[length:var(--font-size-body-lg)] font-bold text-brand-accent-contrast disabled:opacity-50 hover:opacity-95 active:scale-[0.98] touch-manipulation transition-all shadow-xs"
        >
          Continue to payment
        </RippleButton>
      </div>

      {/* Discount Modal */}
      {showDiscountModal && (
        <Modal
          isOpen={showDiscountModal}
          onClose={() => setShowDiscountModal(false)}
          title="Apply Discount"
        >
          <div className="flex flex-col gap-4">
            <p className="break-words text-[length:var(--font-size-caption)] text-on-surface-muted">
              Enter discount amount. Max allowable is subtotal ({formatCurrency(subtotal)}).
            </p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cart-discount-input" className="text-xs font-medium text-on-surface-muted">
                Discount Amount
              </label>
              <input
                id="cart-discount-input"
                type="number"
                inputMode="decimal"
                min="0"
                max={subtotal}
                step="50"
                placeholder="0.00"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] border border-border/80 bg-surface-container px-3 text-[length:var(--font-size-body)] text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
              />
            </div>
            {/* Quick Presets */}
            <div className="flex flex-wrap gap-2">
              {[100, 200, 500, 1000].filter((amt) => amt <= subtotal).map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setDiscountInput(String(amt))}
                  className="min-h-touch-target rounded-[var(--radius-control)] bg-surface-container px-3.5 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container-high active:scale-95 touch-manipulation font-number tabular-nums transition-all"
                >
                  {formatCurrency(amt)}
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDiscountModal(false)}
                className="flex-1 min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-surface-container px-4 text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyDiscount}
                className="flex-1 min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast hover:opacity-90 transition-opacity"
              >
                Apply
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showClearConfirm && (
        <ConfirmDialog
          isOpen={showClearConfirm}
          onClose={() => setShowClearConfirm(false)}
          onConfirm={() => {
            onClearCart();
            setShowClearConfirm(false);
          }}
          title="Cancel current sale?"
          description="All selected items in this sale will be removed."
          confirmLabel="Cancel sale"
          cancelLabel="Keep items"
          variant="danger"
        />
      )}
    </div>
  );
}

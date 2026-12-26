import { useState } from "react";
import Link from "next/link";
import { PauseCircle, Tag } from "lucide-react";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { RippleButton } from "@/components/ui/Ripple";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { formatCurrency } from "@/lib/format";
import { cartLineKey } from "@/features/pos/use-cart";
import type { CartLine } from "@/features/pos/complete-sale";
import type { Product } from "@/types/product";
import {
  getCartStockShortages,
  resolveCartStockDemand,
} from "@/features/pos/cart-stock";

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
  branchUnavailable?: boolean;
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
    branchUnavailable = false,
    hideHeader = false,
  } = props;

  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [discountInput, setDiscountInput] = useState(discount > 0 ? String(discount) : "");
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // `undefined` means the stock query has not resolved yet. It must NOT be
  // read as "no problem": unresolved blocks checkout and increment.
  // Once resolved, untracked products (stock === undefined) are not artificially clamped to 0.
  const isStockResolved = stockByProduct !== undefined;
  const stockDemand = resolveCartStockDemand(cartLines, products);
  const shortages = isStockResolved
    ? getCartStockShortages(stockDemand.requestedByProduct, stockByProduct)
    : [];
  const shortageByProduct = new Map(shortages.map((shortage) => [shortage.productId, shortage]));
  const invalidUnitProductIds = new Set(stockDemand.invalidUnitLines.map((line) => line.productId));
  const missingStockProductIds = new Set(
    isStockResolved
      ? [...stockDemand.requestedByProduct.keys()].filter((productId) => stockByProduct[productId] === undefined)
      : []
  );
  const invalidLines = cartLines.filter((line) =>
    shortageByProduct.has(line.productId) ||
    invalidUnitProductIds.has(line.productId) ||
    missingStockProductIds.has(line.productId)
  );
  const hasOutOfStockItem = invalidLines.length > 0;
  const effectiveLineByKey = new Map(
    stockDemand.effectiveLines.map((line) => [
      cartLineKey(line.productId, line.unitLabel),
      line,
    ])
  );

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
    <div key="cart" className="flex h-full min-h-0 min-w-0 flex-col gap-3 animate-step-in">
      {!hideHeader && <ScreenHeader title="Cart" onBack={onBack} />}

      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="text-sm font-medium text-on-surface-muted tabular-nums">
            {itemCount} item{itemCount === 1 ? "" : "s"}
          </span>
          <div className="flex min-w-0 items-center gap-2">
            {cartLines.length > 0 && onParkSale && (
              <button
                type="button"
                disabled={!canParkSale}
                title={!canParkSale ? "Resume or discard the held sale first" : undefined}
                onClick={onParkSale}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-on-surface transition-all hover:bg-surface-container-highest active:scale-95 touch-manipulation select-none disabled:cursor-not-allowed disabled:opacity-45"
              >
                <PauseCircle size={14} aria-hidden />
                <span>Hold sale</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              aria-label="Cancel sale"
              className="inline-flex min-h-10 items-center rounded-full bg-danger-container/75 px-3.5 text-xs font-semibold text-on-danger-container transition-all hover:bg-danger-container active:scale-95 touch-manipulation select-none"
            >
              Cancel sale
            </button>
          </div>
        </div>
        {cartLines.length > 0 && onParkSale && !canParkSale && (
          <p className="text-right text-xs text-on-surface-muted">
            1 sale is already held. Resume it before holding another.
          </p>
        )}
      </div>

      <ul className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain pb-2">
        {cartLines.map((line) => {
          const product = products.find((p) => p.id === line.productId);
          if (!product) return null;
          const key = cartLineKey(line.productId, line.unitLabel);
          const effectiveLine = effectiveLineByKey.get(key);
          const stock = stockByProduct?.[line.productId];
          const productDemand = stockDemand.requestedByProduct.get(line.productId) ?? 0;
          const shortage = shortageByProduct.get(line.productId);
          const isOverStock = invalidUnitProductIds.has(line.productId) ||
            missingStockProductIds.has(line.productId) ||
            Boolean(shortage);
          const conversionFactor = effectiveLine?.conversionFactor ?? line.conversionFactor;
          const otherLineDemand = productDemand - line.quantity * conversionFactor;
          const maxAvailableQty = stock !== undefined && conversionFactor > 0
            ? Math.max(0, Math.floor((stock - otherLineDemand) / conversionFactor))
            : line.quantity;
          const canIncrement = !isStockResolved
            ? false
            : stock !== undefined &&
              effectiveLine !== undefined &&
              productDemand + conversionFactor <= stock;

          return (
            <li
              key={key}
              className={`flex flex-col gap-2 rounded-2xl px-4 py-3.5 transition-colors ${
                isOverStock ? "bg-danger-container text-on-danger-container" : "bg-surface-container"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-[length:var(--font-size-body-lg)] font-semibold leading-snug text-on-surface">
                    {product.name}
                  </p>
                  <p className="mt-0.5 text-xs text-on-surface-muted">
                    <span className="font-number font-medium tabular-nums text-on-surface/85">
                      {formatCurrency(line.unitPrice)}
                    </span>{" "}
                    / {line.unitLabel}
                  </p>
                  {conversionFactor !== 1 && effectiveLine && (
                    <p className="mt-0.5 text-xs text-on-surface-muted">
                      1 {line.unitLabel} consumes {conversionFactor} base units ({product.unitLabel})
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 select-none">
                  <button
                    type="button"
                    onClick={() => onDecrement(key)}
                    className={`flex h-11 w-11 items-center justify-center rounded-full text-xl font-bold transition-all active:scale-90 touch-manipulation ${
                      isOverStock
                        ? "bg-danger/20 text-on-danger-container hover:bg-danger/30"
                        : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                    }`}
                    aria-label={`Decrease ${product.name} (${line.unitLabel}) quantity`}
                  >
                    −
                  </button>
                  <span className="w-7 select-none text-center font-number text-[length:var(--font-size-body-lg)] font-bold tabular-nums text-on-surface">
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (canIncrement) {
                        onIncrement(key);
                      }
                    }}
                    disabled={!canIncrement}
                    className={`flex h-11 w-11 items-center justify-center rounded-full text-xl font-bold transition-all active:scale-90 touch-manipulation ${
                      !canIncrement
                        ? "cursor-not-allowed bg-surface-container-high/50 text-on-surface-muted opacity-45"
                        : isOverStock
                        ? "bg-danger/20 text-on-danger-container hover:bg-danger/30"
                        : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                    }`}
                    aria-label={`Increase ${product.name} (${line.unitLabel}) quantity`}
                  >
                    +
                  </button>
                </div>
              </div>

              {isOverStock && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-danger/25 pt-2 text-xs">
                  <span className="font-semibold">
                    {invalidUnitProductIds.has(line.productId)
                      ? `The ${line.unitLabel} unit changed. Remove it and add the current unit.`
                      : missingStockProductIds.has(line.productId)
                        ? "No stock is recorded for this item at the selected branch."
                        : stock !== undefined && stock <= 0
                          ? "Out of stock"
                          : (
                            <>
                              Only <span className="font-number font-bold tabular-nums">{shortage?.available}</span>{" "}
                              {product.unitLabel} available (cart needs{" "}
                              <span className="font-number font-bold tabular-nums">{shortage?.requested}</span>)
                            </>
                          )}
                  </span>
                  <div className="flex items-center gap-2 select-none">
                    {stock !== undefined && stock > 0 && maxAvailableQty > 0 && onSetQuantity && (
                      <button
                        type="button"
                        onClick={() => onSetQuantity(key, maxAvailableQty)}
                        className="min-h-10 rounded-full bg-surface-container-highest px-3 text-xs font-semibold text-on-surface active:scale-95"
                      >
                        Set to <span className="font-number tabular-nums">{maxAvailableQty}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => (onRemoveLine ? onRemoveLine(key) : onDecrement(key))}
                      className="min-h-10 rounded-full px-2.5 text-xs font-semibold underline active:scale-95"
                    >
                      Remove
                    </button>
                    <Link
                      href="/purchases/new"
                      className="inline-flex min-h-10 items-center px-2 text-xs font-semibold text-brand-accent underline"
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

      <div className="mt-auto flex shrink-0 flex-col gap-2.5 border-t border-outline-variant/25 bg-surface pt-3 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,0px)+1rem))]">
        {hasOutOfStockItem && (
          <div className="rounded-xl bg-danger-container px-3.5 py-2.5 text-xs font-medium text-on-danger-container">
            {shortages.length > 0
              ? "Combined quantities exceed available stock. Adjust or remove items before payment."
              : invalidUnitProductIds.size > 0
                ? "A cart unit changed. Remove the outdated unit and add the current one before payment."
                : "Stock is not recorded for this item at the selected branch. Record starting stock before payment."}
          </div>
        )}
        {!isStockResolved && cartLines.length > 0 && (
          <div className="rounded-xl bg-surface-container px-3.5 py-2.5 text-xs font-medium text-on-surface-muted">
            {branchUnavailable
              ? "No selling branch is available. Configure or select a branch before checkout."
              : "Checking stock before checkout…"}
          </div>
        )}

        {discount > 0 && (
          <div className="flex flex-col gap-1 text-xs">
            <div className="flex items-center justify-between text-on-surface-muted">
              <span>Subtotal</span>
              <span className="font-number tabular-nums">{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-brand-accent">
              <div className="flex items-center gap-2">
                <span>Discount</span>
                <button
                  type="button"
                  onClick={() => {
                    setDiscountInput(String(discount));
                    setShowDiscountModal(true);
                  }}
                  className="inline-flex min-h-8 items-center rounded-full bg-surface-container-high px-2.5 text-xs font-semibold text-on-surface hover:bg-surface-container-highest"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => onSetDiscount?.(0)}
                  className="inline-flex min-h-8 items-center rounded-full bg-danger-container/70 px-2.5 text-xs font-semibold text-on-danger-container hover:bg-danger-container"
                >
                  Remove
                </button>
              </div>
              <span className="shrink-0 whitespace-nowrap font-number font-semibold tabular-nums">
                −{formatCurrency(discount)}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-base font-semibold text-on-surface">Total</span>
            {discount <= 0 && onSetDiscount && cartLines.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDiscountInput("");
                  setShowDiscountModal(true);
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container-high px-3 text-xs font-semibold text-brand-accent transition-colors hover:bg-surface-container-highest active:scale-95"
              >
                <Tag size={13} aria-hidden />
                <span>Add discount</span>
              </button>
            )}
          </div>
          <span className="shrink-0 whitespace-nowrap font-number text-[clamp(1.25rem,5vw,1.5rem)] font-bold tabular-nums text-on-surface">
            {formatCurrency(total)}
          </span>
        </div>

        <RippleButton
          type="button"
          onClick={onContinueToPayment}
          disabled={cartLines.length === 0 || hasOutOfStockItem || !isStockResolved}
          className="min-h-[52px] w-full rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50 touch-manipulation"
        >
          Continue to payment
        </RippleButton>
      </div>

      {showDiscountModal && (
        <Modal
          isOpen={showDiscountModal}
          onClose={() => setShowDiscountModal(false)}
          title="Add discount"
        >
          <div className="flex flex-col gap-4">
            <p className="break-words text-xs text-on-surface-muted">
              Max discount is {formatCurrency(subtotal)}.
            </p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cart-discount-input" className="text-xs font-medium text-on-surface-muted">
                Discount amount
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
                className="min-h-12 w-full rounded-xl bg-surface-container-high px-3.5 text-base font-number font-semibold text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {[100, 200, 500, 1000].filter((amt) => amt <= subtotal).map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setDiscountInput(String(amt))}
                  className="min-h-10 rounded-full bg-surface-container-high px-3.5 font-number text-xs font-semibold tabular-nums text-on-surface transition-colors hover:bg-surface-container-highest active:scale-95"
                >
                  {formatCurrency(amt)}
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDiscountModal(false)}
                className="min-h-11 flex-1 rounded-full bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyDiscount}
                className="min-h-11 flex-1 rounded-full bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast transition-all hover:brightness-105"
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

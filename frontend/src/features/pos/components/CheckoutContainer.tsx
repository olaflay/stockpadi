"use client";

import { useState, useRef } from "react";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { M3SegmentedButton } from "@/components/ui/M3SegmentedButton";
import { CartStep } from "@/features/pos/components/CartStep";
import { PaymentStep } from "@/features/pos/components/PaymentStep";
import type { CartLine } from "@/features/pos/complete-sale";
import type { Product } from "@/types/product";
import type { LocalCustomer } from "@/lib/db";
import type { PaymentMethod, SalePayment } from "@/types/sale";
import { getCartStockShortages, resolveCartStockDemand } from "@/features/pos/cart-stock";

export interface CheckoutContainerProps {
  // Cart props
  cartLines: CartLine[];
  products: Product[];
  itemCount: number;
  subtotal: number;
  discount: number;
  total: number;
  onClearCart: () => void;
  onIncrement: (key: string) => void;
  onDecrement: (key: string) => void;
  onSetQuantity?: (key: string, qty: number) => void;
  onRemoveLine?: (key: string) => void;
  onSetDiscount?: (amount: number) => void;
  onParkSale?: () => void;
  canParkSale?: boolean;
  stockByProduct?: Record<string, number>;
  branchUnavailable?: boolean;

  // Payment props
  effectivePayments: SalePayment[];
  remaining: number;
  hasCreditLine: boolean;
  creditAmount: number;
  customers: LocalCustomer[] | undefined;
  creditCustomerId: string | null;
  onSelectCreditCustomer: (id: string | null) => void;
  onUpdatePaymentMethod: (index: number, method: PaymentMethod) => void;
  onUpdatePaymentAmount: (index: number, amount: number) => void;
  onUpdatePaymentTendered: (index: number, tendered: number) => void;
  onUpdatePaymentNote: (index: number, note: string) => void;
  onAddPaymentLine: () => void;
  onRemovePaymentLine: (index: number) => void;
  onMatchPaymentTotal?: () => void;
  paymentSessionKey?: number;
  isSubmitting: boolean;
  isOnline: boolean;
  onCompleteSale: () => void;

  // Navigation
  onBackToBrowse: () => void;
  initialTab?: "cart" | "payment";
}

/**
 * Combined Horizontally-Segmented & Touch-Swipeable Cart & Checkout Container.
 *
 * M3 Compliant:
 * - Top text-only Segmented Button: [ Cart (X) | Payment (₦Y) ]
 * - Smooth horizontal sliding panes between Cart & Payment.
 * - Touch swipe gesture detection (swipe left for payment, swipe right for cart).
 * - Reliable Back button: Payment -> Cart -> Browse.
 */
export function CheckoutContainer(props: CheckoutContainerProps) {
  const [activeTab, setActiveTab] = useState<"cart" | "payment">(props.initialTab || "cart");
  const [prevInitialTab, setPrevInitialTab] = useState(props.initialTab);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const stockByProduct = props.stockByProduct;
  const branchUnavailable = props.branchUnavailable ?? false;
  const stockDemand = resolveCartStockDemand(props.cartLines, props.products);
  const hasMissingStock = stockByProduct !== undefined &&
    [...stockDemand.requestedByProduct.keys()].some((productId) => stockByProduct[productId] === undefined);
  const canProceedToPayment =
    props.cartLines.length > 0 &&
    !branchUnavailable &&
    stockByProduct !== undefined &&
    stockDemand.invalidUnitLines.length === 0 &&
    !hasMissingStock &&
    getCartStockShortages(stockDemand.requestedByProduct, stockByProduct).length === 0;

  // Sync initial tab when changed externally during render (React recommended pattern)
  if (props.initialTab !== prevInitialTab) {
    setPrevInitialTab(props.initialTab);
    if (props.initialTab) {
      setActiveTab(props.initialTab === "payment" && canProceedToPayment ? "payment" : "cart");
    }
  }
  if (activeTab === "payment" && !canProceedToPayment) setActiveTab("cart");

  function handleBack() {
    if (activeTab === "payment") {
      setActiveTab("cart");
    } else {
      props.onBackToBrowse();
    }
  }

  // Touch swipe gesture handlers
  function handleTouchStart(e: React.TouchEvent) {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, [data-no-swipe], .overflow-x-auto')) {
      touchStartX.current = null;
      touchStartY.current = null;
      return;
    }
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;

    // Only register horizontal swipe if horizontal distance is significantly larger than vertical scroll
    if (Math.abs(deltaX) > 55 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
      if (deltaX < 0 && activeTab === "cart" && canProceedToPayment) {
        // Swipe left -> go to Payment
        setActiveTab("payment");
      } else if (deltaX > 0 && activeTab === "payment") {
        // Swipe right -> go back to Cart
        setActiveTab("cart");
      }
    }
    touchStartX.current = null;
    touchStartY.current = null;
  }

  const segmentOptions = [
    { value: "cart", label: `Cart (${props.itemCount})` },
    { value: "payment", label: "Payment", disabled: !canProceedToPayment },
  ];

  return (
    <div
      data-checkout-container=""
      className="flex h-full min-h-0 min-w-0 w-full max-w-full flex-col gap-2 animate-step-in touch-pan-y"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Sticky Header & Compact Segmented Control Track */}
      <div className="sticky top-0 z-10 shrink-0 bg-surface flex flex-col gap-1.5 pb-1.5">
        <ScreenHeader
          title={activeTab === "cart" ? "Review Cart" : "Payment"}
          onBack={handleBack}
          className="mb-0 min-h-[40px]"
        />

        <div className="px-0.5">
          <M3SegmentedButton
            type="single"
            options={segmentOptions}
            value={activeTab}
            onChange={(val) => {
              if (val !== "payment" || canProceedToPayment) setActiveTab(val as "cart" | "payment");
            }}
            size="default"
            ariaLabel="Checkout step tabs"
          />
        </div>
      </div>

      {/* Horizontally-Segmented Carousel Panes */}
      <div className="relative min-h-0 min-w-0 flex-1 w-full max-w-full overflow-clip">
        <div
          className={`flex h-full w-[200%] max-w-none min-w-0 transition-transform duration-300 ease-out will-change-transform motion-reduce:transition-none ${
            activeTab === "cart" ? "translate-x-0" : "-translate-x-1/2"
          }`}
        >
          {/* Left Pane: Cart */}
          <div inert={activeTab !== "cart"} aria-hidden={activeTab !== "cart"} className="h-full min-h-0 w-1/2 min-w-0 shrink-0 overflow-hidden">
            <CartStep
              cartLines={props.cartLines}
              products={props.products}
              itemCount={props.itemCount}
              subtotal={props.subtotal}
              discount={props.discount}
              total={props.total}
              onBack={props.onBackToBrowse}
              onClearCart={props.onClearCart}
              onIncrement={props.onIncrement}
              onDecrement={props.onDecrement}
              onSetQuantity={props.onSetQuantity}
              onRemoveLine={props.onRemoveLine}
              onSetDiscount={props.onSetDiscount}
              onParkSale={props.onParkSale}
              canParkSale={props.canParkSale}
              onContinueToPayment={() => {
                if (canProceedToPayment) setActiveTab("payment");
              }}
              stockByProduct={props.stockByProduct}
              branchUnavailable={branchUnavailable}
              hideHeader={true}
            />
          </div>

          {/* Right Pane: Payment */}
          <div inert={activeTab !== "payment"} aria-hidden={activeTab !== "payment"} className="h-full min-h-0 w-1/2 min-w-0 shrink-0 overflow-hidden">
            <PaymentStep
              key={props.paymentSessionKey ?? 0}
              itemCount={props.itemCount}
              subtotal={props.subtotal}
              discount={props.discount}
              total={props.total}
              effectivePayments={props.effectivePayments}
              remaining={props.remaining}
              hasCreditLine={props.hasCreditLine}
              creditAmount={props.creditAmount}
              customers={props.customers}
              creditCustomerId={props.creditCustomerId}
              onSelectCreditCustomer={props.onSelectCreditCustomer}
              onUpdatePaymentMethod={props.onUpdatePaymentMethod}
              onUpdatePaymentAmount={props.onUpdatePaymentAmount}
              onUpdatePaymentTendered={props.onUpdatePaymentTendered}
              onUpdatePaymentNote={props.onUpdatePaymentNote}
              onAddPaymentLine={props.onAddPaymentLine}
              onRemovePaymentLine={props.onRemovePaymentLine}
              onMatchPaymentTotal={props.onMatchPaymentTotal}
              isSubmitting={props.isSubmitting}
              isOnline={props.isOnline}
              onBack={() => setActiveTab("cart")}
              onCompleteSale={props.onCompleteSale}
              hideHeader={true}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

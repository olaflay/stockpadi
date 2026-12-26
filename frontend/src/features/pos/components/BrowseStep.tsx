import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Camera, ChevronRight, MoreVertical, PauseCircle, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { feedbackAddToCart, feedbackScanSuccess, feedbackError } from "@/lib/feedback";

// Loaded on demand — @zxing/library is a non-trivial decode library only
// actually needed once the camera icon is tapped, but was previously
// statically imported into this screen's initial bundle regardless.
const BarcodeScanner = dynamic(() => import("@/components/ui/BarcodeScanner").then((m) => m.BarcodeScanner), {
  ssr: false,
});
import { NoResultsState } from "@/components/ui/NoResultsState";
import { RippleButton } from "@/components/ui/Ripple";
import { ExpandableActionMenu } from "@/components/ui/ExpandableActionMenu";
import { ProductImagePlaceholder } from "@/components/ui/ProductImagePlaceholder";
import { formatCurrency } from "@/lib/format";
import { getRecentCategoryIds, markCategoryUsed } from "@/lib/last-used-category";
import { cartLineKey } from "@/features/pos/use-cart";
import { resolveStockStatus } from "@/features/inventory/product-insights";
import {
  getProductUnitConversionFactor,
  resolveCartStockDemand,
} from "@/features/pos/cart-stock";
import type { CartLine } from "@/features/pos/complete-sale";
import type { Product } from "@/types/product";
import type { LocalCategory } from "@/lib/db";
import { useNavigation } from "@/components/ui/NavigationContext";

export function BrowseStep(props: {
  query: string;
  onQueryChange: (query: string) => void;
  categories: LocalCategory[] | undefined;
  selectedCategoryId: string | null;
  onSelectCategory: (id: string | null) => void;
  filteredProducts: Product[];
  allProducts: Product[];
  bestSellerIds?: Set<string>;
  cart: Record<string, CartLine>;
  onAddToCart: (productId: string, unitPrice: number, unitLabel: string, conversionFactor: number, qty?: number) => void;
  onIncrementLine: (key: string) => void;
  onDecrementLine: (key: string) => void;
  itemCount: number;
  total: number;
  onReviewCart: () => void;
  onParkSale?: () => void;
  onClearCart?: () => void;
  onGoToSettings: () => void;
  stockByProduct?: Record<string, number>;
  branchUnavailable?: boolean;
  parkedSalesCount?: number;
  canParkSale?: boolean;
  onOpenParkedSales?: () => void;
}) {
  const {
    query,
    onQueryChange,
    categories,
    selectedCategoryId,
    onSelectCategory,
    filteredProducts,
    allProducts,
    bestSellerIds,
    cart,
    onAddToCart,
    onIncrementLine,
    onDecrementLine,
    itemCount,
    total,
    onReviewCart,
    onParkSale,
    onClearCart,
    stockByProduct,
    branchUnavailable = false,
    parkedSalesCount = 0,
    canParkSale = true,
    onOpenParkedSales,
  } = props;

  const router = useRouter();
  const { showToast } = useToast();
  const { setSearchActive } = useNavigation();
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showSaleActions, setShowSaleActions] = useState(false);
  const saleActionsRef = useRef<HTMLDivElement | null>(null);
  const saleActionsBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!showSaleActions) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!saleActionsRef.current?.contains(event.target as Node)) {
        setShowSaleActions(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSaleActions(false);
        saleActionsBtnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showSaleActions]);

  const orderedCategories = useMemo(() => {
    if (!categories || categories.length === 0) return [];
    const recentIds = getRecentCategoryIds();
    const recentSet = new Set(recentIds);
    return [
      ...recentIds
        .map((id) => categories.find((c) => c.id === id))
        .filter((c): c is (typeof categories)[number] => Boolean(c)),
      ...categories.filter((c) => !recentSet.has(c.id)),
    ];
  }, [categories]);

  useEffect(() => {
    if (query.trim().length > 0) {
      setSearchActive(true);
    }
  }, [query, setSearchActive]);

  useEffect(() => {
    const handleSearch = (event: Event) => onQueryChange((event as CustomEvent<string>).detail ?? "");
    const handleFocus = (event: Event) => setSearchActive(Boolean((event as CustomEvent<boolean>).detail));
    window.addEventListener("sell-search-input", handleSearch);
    window.addEventListener("sell-search-focus", handleFocus);
    return () => { window.removeEventListener("sell-search-input", handleSearch); window.removeEventListener("sell-search-focus", handleFocus); };
  }, [onQueryChange, setSearchActive]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("sell-search-display", { detail: query }));
  }, [query]);

  function handleOutOfStockAttempt(product: Product) {
    feedbackError();
    showToast(`Out of stock: "${product.name}" has 0 on shelf.`, "danger", {
      label: "Restock",
      onClick: () => router.push("/purchases/new"),
    });
  }

  const [visibleLimit, setVisibleLimit] = useState(50);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [prevProductsLength, setPrevProductsLength] = useState(0);
  const [prevCategoryId, setPrevCategoryId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scannedProductIds, setScannedProductIds] = useState<string[]>([]);

  // Best-seller products in rank order (Set insertion order is the rank).
  // Only shown when browsing the full catalog — never during a search or
  // while a category filter is active, so the strip never competes with
  // the query the cashier is actively working.
  const bestSellerProducts = bestSellerIds
    ? Array.from(bestSellerIds)
        .map((id) => allProducts.find((p) => p.id === id))
        .filter((p: Product | undefined): p is Product => p != null && !p.archived)
    : [];
  const cartDemand = useMemo(
    () => resolveCartStockDemand(Object.values(cart), allProducts).requestedByProduct,
    [cart, allProducts]
  );

  // Reset visible limit when products or category changes
  useEffect(() => {
    if (filteredProducts.length !== prevProductsLength || selectedCategoryId !== prevCategoryId) {
      const reset = window.setTimeout(() => {
        setPrevProductsLength(filteredProducts.length);
        setPrevCategoryId(selectedCategoryId);
        setVisibleLimit(50);
      }, 0);
      return () => window.clearTimeout(reset);
    }
  }, [filteredProducts.length, selectedCategoryId, prevProductsLength, prevCategoryId]);

  useEffect(() => {
    if (filteredProducts.length <= visibleLimit) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setVisibleLimit((prev) => prev + 50);
      }
    }, { threshold: 0.1 });

    const el = loadMoreRef.current;
    if (el) observer.observe(el);
    return () => {
      if (el) observer.unobserve(el);
    };
  }, [filteredProducts.length, visibleLimit]);

  /**
   * Fresh add — called when a product with qty 0 is added for the first time
   * (tap-to-add, Enter key, or barcode scan-to-add).
   *
   * The query intentionally remains visible after an add. This keeps the
   * result set stable for quantity adjustments and lets a cashier choose a
   * second matching result without losing context. Selection buttons do not
   * programmatically focus the input, so mobile keyboards do not reopen.
   *
   * Stepper +/− handlers intentionally do NOT go through here — adjusting
   * an existing line quantity is not a "new product search" action, so
   * clearing the query there would be confusing and incorrect.
   */
  function handleFreshAdd(
    productId: string,
    unitPrice: number,
    unitLabel: string,
    conversionFactor: number,
    qty = 1
  ) {
    const product = allProducts.find((candidate) => candidate.id === productId);
    const currentFactor = product
      ? getProductUnitConversionFactor(product, unitLabel)
      : conversionFactor;
    if (currentFactor === null) {
      showToast(`The ${unitLabel} unit is no longer configured for this item.`, "warning");
      return;
    }
    if (!canAddQuantity(productId, unitLabel, currentFactor, qty, true)) return;
    feedbackAddToCart();
    onAddToCart(productId, unitPrice, unitLabel, currentFactor, qty);
  }

  function canAddQuantity(
    productId: string,
    unitLabel: string,
    factor: number,
    quantity: number,
    notify: boolean
  ): boolean {
    if (branchUnavailable) {
      if (notify) showToast("No selling branch is available. Configure or select a branch before selling.", "warning");
      return false;
    }
    if (!stockByProduct) {
      if (notify) showToast("Checking stock for the selected branch. Try again in a moment.", "warning");
      return false;
    }
    const product = allProducts.find((candidate) => candidate.id === productId);
    const stock = stockByProduct[productId];
    if (stock === undefined) {
      if (notify) {
        showToast(
          `No stock is recorded for "${product?.name ?? "this item"}" at the selected branch. Record starting stock before selling it.`,
          "warning"
        );
      }
      return false;
    }
    const alreadyRequested = cartDemand.get(productId) ?? 0;
    const requested = alreadyRequested + factor * quantity;
    if (requested <= stock) return true;
    if (notify) {
      showToast(
        stock <= 0
          ? `Out of stock: "${product?.name ?? "This item"}" has 0 available.`
          : `Only ${stock} ${product?.unitLabel ?? "units"} available. ${quantity} ${unitLabel} needs ${factor * quantity}; the cart would need ${requested}.`,
        "warning"
      );
    }
    return false;
  }

  function canAddCurrentUnit(product: Product, unitLabel: string): boolean {
    const factor = getProductUnitConversionFactor(product, unitLabel);
    return factor !== null && canAddQuantity(product.id, unitLabel, factor, 1, false);
  }

  function handleIncrement(product: Product, key: string, unitLabel: string) {
    const factor = getProductUnitConversionFactor(product, unitLabel);
    if (factor !== null && canAddQuantity(product.id, unitLabel, factor, 1, true)) {
      onIncrementLine(key);
    }
  }

  /**
   * Add from the Best-sellers strip: same cart add and feedback as a fresh
   * add, but never clears the (already empty) query or re-focuses the search
   * input. Tapping through frequent items shouldn't pop the keyboard open
   * between every tap. One tap per unit, stepper-free.
   */
  function handleBestSellerAdd(product: Product) {
    handleFreshAdd(product.id, product.sellPrice, product.unitLabel, 1);
  }

  const bottomPaddingClass =
    itemCount > 0 && parkedSalesCount > 0
      ? "pb-56"
      : itemCount > 0
        ? "pb-44"
        : parkedSalesCount > 0
          ? "pb-36"
          : "pb-24";

  return (
    <div key="browse" className={`flex flex-col gap-3 animate-step-in ${bottomPaddingClass}`}>
      <h1 className="sr-only">Sell</h1>

      {!scanning && (
        <>
          {branchUnavailable && (
            <p role="status" className="rounded-xl bg-warning-container px-3.5 py-2.5 text-xs font-medium text-on-warning-container">
              No selling branch is available. Configure or select a branch before selling.
            </p>
          )}
          {(parkedSalesCount > 0 || itemCount > 0) && typeof document !== "undefined" && createPortal(
          <div
            data-pos-floating-stack=""
            className="pos-mobile-review-bar fixed bottom-[calc(var(--shell-nav-bottom)+var(--shell-safe-bottom)+var(--fab-offset-bottom)+var(--fab-size)+0.625rem)] right-[calc(var(--shell-nav-end)+var(--shell-safe-right)+1rem)] z-[var(--z-fab)] flex flex-col items-end gap-2 sm:right-[calc(var(--shell-nav-end)+var(--shell-safe-right)+1.5rem)]"
          >
            {parkedSalesCount > 0 && (
              <button
                type="button"
                onClick={onOpenParkedSales}
                aria-label={`Open ${parkedSalesCount} held sale${parkedSalesCount === 1 ? "" : "s"}`}
                className="flex min-h-11 items-center gap-2 rounded-full bg-tertiary-container pl-3.5 pr-2.5 text-xs font-semibold text-on-tertiary-container ring-1 ring-tertiary/30 shadow-[var(--shadow-elevation-2)] transition-[transform,filter] duration-[var(--motion-duration-short)] hover:brightness-95 active:scale-95 motion-reduce:transition-none focus-visible:outline-none focus-visible:!shadow-[0_0_0_2px_var(--color-tertiary)]"
              >
                <PauseCircle size={16} strokeWidth={2.2} className="text-on-tertiary-container" aria-hidden />
                <span>Held sale</span>
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-tertiary px-1.5 text-[11px] font-bold leading-none tabular-nums text-on-tertiary">
                  {parkedSalesCount}
                </span>
              </button>
            )}

            {itemCount > 0 && (
              <div
                ref={saleActionsRef}
                className="relative flex w-fit max-w-[calc(100vw-2rem)] items-center overflow-visible rounded-full bg-brand-accent text-brand-accent-contrast shadow-[var(--shadow-elevation-3)] animate-step-in motion-reduce:animate-none"
              >
                <button
                  ref={saleActionsBtnRef}
                  type="button"
                  onClick={() => setShowSaleActions((current) => !current)}
                  aria-label="Sale options"
                  aria-haspopup="menu"
                  aria-expanded={showSaleActions}
                  className="flex h-[3.625rem] w-11 shrink-0 items-center justify-center rounded-l-full pl-3 pr-2 text-brand-accent-contrast/90 transition-colors hover:bg-brand-accent-contrast/12 hover:text-brand-accent-contrast active:bg-brand-accent-contrast/18 motion-reduce:transition-none focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:!shadow-[0_0_0_2px_var(--color-brand-accent-contrast)]"
                >
                  <MoreVertical size={18} strokeWidth={2.2} aria-hidden />
                </button>

                <span aria-hidden className="h-6 w-px shrink-0 bg-brand-accent-contrast/22" />

                <button
                  type="button"
                  onClick={onReviewCart}
                  aria-label={`Open cart with ${itemCount} ${itemCount === 1 ? "item" : "items"} totaling ${formatCurrency(total)}`}
                  className="flex h-[3.625rem] min-w-0 items-center gap-2.5 rounded-r-full pl-3 pr-3.5 text-left transition-[background-color,transform] hover:bg-brand-accent-contrast/10 active:scale-[0.98] active:bg-brand-accent-contrast/15 motion-reduce:transition-none focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:!shadow-[0_0_0_2px_var(--color-brand-accent-contrast)]"
                >
                  <span className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-brand-accent-contrast px-1.5 font-number text-xs font-bold leading-none tabular-nums text-brand-accent">
                    <span key={itemCount} className="animate-count-pop">{itemCount}</span>
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5" aria-live="polite">
                    <span className="whitespace-nowrap text-[11px] font-medium leading-none tracking-[0.01em] text-brand-accent-contrast/80">
                      Review cart
                    </span>
                    <span
                      key={total}
                      className="whitespace-nowrap font-number text-[clamp(0.95rem,4.1vw,1.0625rem)] font-bold leading-none tabular-nums text-brand-accent-contrast animate-count-pop"
                    >
                      {formatCurrency(total)}
                    </span>
                  </span>
                  <ChevronRight size={18} strokeWidth={2.4} className="ml-0.5 shrink-0 text-brand-accent-contrast/90" aria-hidden />
                </button>

                {showSaleActions && (
                  <div
                    role="menu"
                    aria-label="Sale actions"
                    className="absolute bottom-[calc(100%+0.625rem)] right-0 z-10 flex w-60 max-w-[calc(100vw-2.5rem)] flex-col gap-1.5 rounded-2xl bg-surface-container-lowest p-2 shadow-[var(--shadow-elevation-4)] ring-1 ring-outline-variant/40 animate-sheet-up motion-reduce:animate-none"
                  >
                    {onParkSale && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!canParkSale}
                        onClick={() => { setShowSaleActions(false); onParkSale(); }}
                        className="flex min-h-12 flex-col items-start justify-center rounded-xl bg-surface-container-low px-3 py-2 text-left text-sm font-semibold text-on-surface transition-colors hover:bg-tertiary-container/55 disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tertiary-container text-on-tertiary-container">
                            <PauseCircle size={16} strokeWidth={2.2} aria-hidden />
                          </span>
                          <span>Hold sale</span>
                        </span>
                        {!canParkSale && (
                          <span className="mt-1 pl-[2.625rem] text-[11px] font-normal text-on-surface-muted">
                            Resume or discard held sale first
                          </span>
                        )}
                      </button>
                    )}
                    {onClearCart && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setShowSaleActions(false); setShowClearConfirm(true); }}
                        className="flex min-h-12 items-center gap-2.5 rounded-xl bg-surface-container-low px-3 py-2 text-left text-sm font-semibold text-danger transition-colors hover:bg-danger-container/65"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger-container text-on-danger-container">
                          <X size={16} strokeWidth={2.2} aria-hidden />
                        </span>
                        <span>Cancel sale</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>,
          document.body
          )}

          <ExpandableActionMenu
            id="sell-camera"
            label="Scan barcode"
            autoHideOnScroll={itemCount === 0 && parkedSalesCount === 0}
            singleAction
            triggerIcon={Camera}
            actions={[{ label: "Scan barcode", icon: Camera, onSelect: () => setScanning(true) }]}
          />
        </>
      )}

      {scanning && (
        <BarcodeScanner
          backLabel="Back to sale"
          onResult={(res) => {
            const match = allProducts.find((p) => !p.archived && p.barcode === res);
            if (!match) {
              feedbackError();
              showToast(`No product with barcode "${res}"`, "warning");
              return;
            }
            if (stockByProduct === undefined) {
              feedbackError();
              showToast("Checking stock… try scanning again in a moment.", "warning");
              return;
            }
            const baseKey = cartLineKey(match.id, match.unitLabel);
            const currentQty = cart[baseKey]?.quantity ?? 0;
            const altKey = match.altUnitLabel ? cartLineKey(match.id, match.altUnitLabel) : null;
            const altQty = altKey ? (cart[altKey]?.quantity ?? 0) : 0;
            const stock = stockByProduct[match.id];
            const totalBaseAfterAdd = currentQty + altQty * (match.altUnitConversionFactor ?? 1) + 1;
            if (stock !== undefined && totalBaseAfterAdd > stock) {
              feedbackError();
              showToast(
                stock <= 0
                  ? `Out of stock: "${match.name}" has 0 on shelf.`
                  : `Only ${stock} of "${match.name}" available in stock.`,
                "warning",
                { label: "Restock", onClick: () => router.push("/purchases/new") }
              );
              return;
            }
            feedbackScanSuccess();
            if (currentQty === 0) {
              handleFreshAdd(match.id, match.sellPrice, match.unitLabel, 1);
            } else {
              onIncrementLine(baseKey);
            }
            setScannedProductIds((prev) => [match.id, ...prev.filter((id) => id !== match.id)]);
            showToast(`Scanned: ${match.name}`, "success");
          }}
          onCancel={() => setScanning(false)}
          bottomBar={
            <div className="flex items-center justify-between gap-3 max-w-xl mx-auto w-full">
              <div className="min-w-0">
                <p className="text-xs text-on-surface-muted truncate">
                  {itemCount} {itemCount === 1 ? "item" : "items"} in cart
                </p>
                <p className="font-number font-bold text-base text-on-surface truncate tabular-nums">
                  {formatCurrency(total)}
                </p>
              </div>
              <RippleButton
                type="button"
                onClick={() => setScanning(false)}
                className="shrink-0 min-h-[44px] rounded-2xl bg-brand-accent px-5 py-2 text-xs font-semibold text-brand-accent-contrast shadow-sm hover:brightness-105 active:scale-95 transition-all"
              >
                Done scanning
              </RippleButton>
            </div>
          }
        >
          {scannedProductIds.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
              <div className="h-12 w-12 rounded-2xl bg-brand-container/40 text-brand-accent flex items-center justify-center mb-3">
                <Camera size={24} aria-hidden />
              </div>
              <p className="text-sm font-semibold text-on-surface">Ready to scan items</p>
              <p className="text-xs text-on-surface-muted mt-1 max-w-xs">
                Hold barcode in the camera view above. Scanned items appear here with instant + and − buttons.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-[length:var(--font-size-caption)] font-semibold uppercase tracking-wider text-on-surface-muted">
                  Scanned Products ({scannedProductIds.length})
                </h3>
                <span className="text-[length:var(--font-size-caption)] text-brand-accent font-medium">
                  Tap + to bump quantity fast
                </span>
              </div>
              {scannedProductIds.map((id) => {
                const product = allProducts.find((p) => p.id === id);
                if (!product) return null;
                const baseKey = cartLineKey(product.id, product.unitLabel);
                const qty = cart[baseKey]?.quantity ?? 0;
                const canAdd = canAddCurrentUnit(product, product.unitLabel);

                return (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-on-surface truncate">{product.name}</p>
                      <p className="text-xs font-number font-semibold text-brand-accent mt-0.5 tabular-nums">
                        {formatCurrency(product.sellPrice)} <span className="text-on-surface-muted font-sans font-normal">/ {product.unitLabel}</span>
                      </p>
                    </div>

                    <InlineStepper
                      qty={qty}
                      label={product.name}
                      onDecrement={() => onDecrementLine(baseKey)}
                      onIncrement={() => handleIncrement(product, baseKey, product.unitLabel)}
                      incrementDisabled={!canAdd}
                      onIncrementBlocked={() => handleIncrement(product, baseKey, product.unitLabel)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </BarcodeScanner>
      )}

      {/* Category filter chips */}
      {categories && categories.length > 0 && (
        <div
          data-sticky-filter-bar=""
          className="sticky top-0 z-20 -mx-gutter bg-surface py-[var(--filter-bar-py)] sm:-mx-gutter-lg"
        >
          <div className="flex gap-[var(--filter-control-gap)] overflow-x-auto px-gutter scrollbar-none sm:px-gutter-lg">
            <button
              type="button"
              onClick={() => onSelectCategory(null)}
              className={`flex h-[var(--filter-control-height)] min-h-[var(--filter-control-height)] shrink-0 items-center rounded-full px-[var(--filter-control-px)] text-xs font-medium transition-all touch-manipulation active:scale-95 select-none ${
                selectedCategoryId === null
                  ? "bg-brand-accent text-brand-accent-contrast font-semibold"
                  : "bg-surface-container hover:bg-surface-container-high text-on-surface"
              }`}
            >
              All Items
            </button>
            {orderedCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onSelectCategory(cat.id);
                  markCategoryUsed(cat.id);
                }}
                className={`flex h-[var(--filter-control-height)] min-h-[var(--filter-control-height)] shrink-0 items-center rounded-full px-[var(--filter-control-px)] text-xs font-medium transition-all touch-manipulation active:scale-95 select-none ${
                  selectedCategoryId === cat.id
                    ? "bg-brand-accent text-brand-accent-contrast font-semibold"
                    : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Best sellers — quick-add strip shown only on the untouched catalog
          (no query, no category filter). DoorDash "Buy it again" / Gopuff
          pattern: the items a cashier rings up most, one tap per unit, no
          search needed for the frequencies they actually sell. */}
      {query === "" && selectedCategoryId === null && bestSellerProducts.length > 0 && (
        <div>
          <h2 className="mb-2 text-[length:var(--font-size-caption)] font-semibold uppercase tracking-wide text-on-surface-muted">
            Best sellers
          </h2>
          <ul className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {bestSellerProducts.map((product) => {
              const baseKey = cartLineKey(product.id, product.unitLabel);
              const baseQty = cart[baseKey]?.quantity ?? 0;
              const status = resolveStockStatus(
                stockByProduct?.[product.id],
                product.lowStockThreshold
              );
              const isStockResolved = stockByProduct !== undefined;
              const isOutOfStock = isStockResolved && status === "out";
              return (
                <li key={product.id} className="shrink-0">
                  <RippleButton
                    type="button"
                    onClick={() =>
                      isOutOfStock
                        ? handleOutOfStockAttempt(product)
                        : handleBestSellerAdd(product)
                    }
                    aria-label={`Add ${product.name} (${product.unitLabel}) for ${formatCurrency(product.sellPrice)} to cart`}
                    className={`flex w-36 min-h-[58px] flex-col items-start gap-1 rounded-[var(--radius-card)] px-3 py-2.5 text-left transition-all active:scale-[0.97] touch-manipulation select-none disabled:opacity-50 ${
                      isOutOfStock ? "bg-danger-container text-on-danger-container" : "bg-surface-container hover:bg-surface-container-high"
                    }`}
                  >
                    <span className="w-full truncate text-[length:var(--font-size-body)] font-medium text-on-surface">
                      {product.name}
                    </span>
                    <span className="flex w-full items-center justify-between gap-1">
                      <span
                        className={`font-number text-[length:var(--font-size-body)] font-medium tabular-nums ${
                          isOutOfStock ? "text-on-surface-muted line-through" : "text-brand-accent"
                        }`}
                      >
                        {formatCurrency(product.sellPrice)}
                      </span>
                      {baseQty > 0 && (
                        <span
                          key={baseQty}
                          className="animate-count-pop rounded-full bg-brand-container px-1.5 py-0.5 font-number text-[length:var(--font-size-caption)] font-semibold tabular-nums text-on-brand-container"
                          aria-label={`${baseQty} in cart`}
                        >
                          ×{baseQty}
                        </span>
                      )}
                      {isOutOfStock && (
                        <span className="text-[length:var(--font-size-caption)] font-semibold text-danger">
                          Out
                        </span>
                      )}
                    </span>
                  </RippleButton>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <NoResultsState
          query={query}
          entityLabel="products"
          onClear={() => onQueryChange("")}
        />
      ) : (
        <div>
          <ul className="flex flex-col gap-2">
            {filteredProducts.slice(0, visibleLimit).map((product, idx) => {
            const baseKey = cartLineKey(product.id, product.unitLabel);
            const baseQty = cart[baseKey]?.quantity ?? 0;
            const altKey = product.altUnitLabel ? cartLineKey(product.id, product.altUnitLabel) : null;
            const altQty = altKey ? (cart[altKey]?.quantity ?? 0) : 0;
            const isStockResolved = stockByProduct !== undefined;
            const stock = stockByProduct?.[product.id];
            const status = resolveStockStatus(stock, product.lowStockThreshold);
            const isOutOfStock = isStockResolved && status === "out";
            const isLowStock = isStockResolved && status === "low";
            const isUntracked = isStockResolved && status === "untracked";

            const canAddBase = canAddCurrentUnit(product, product.unitLabel);
            const canAddAlt = product.altUnitLabel
            ? canAddCurrentUnit(product, product.altUnitLabel)
            : false;

            return (
            <li key={product.id}>
              {product.altUnitLabel && product.altUnitConversionFactor && product.altUnitSellPrice !== null ? (
                /* Dual-unit (wholesale) card: Product name and stock on top, wholesale unit buttons placed underneath */
                <div
                  id={idx === 0 ? "tour-pos-item" : undefined}
                  className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-surface-container-high px-4 py-3 transition-colors"
                >
                  {/* Top row: full-width product name and stock status */}
                  <div className="flex items-start gap-3 w-full min-w-0">
                    <ProductImagePlaceholder name={product.name} productId={product.id} imageUrl={product.imageUrl} imagePending={product.imagePending} />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[length:var(--font-size-body-lg)] font-medium text-on-surface leading-snug break-words">
                        {product.name}
                      </span>
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {isOutOfStock ? (
                        <span className="shrink-0 text-[11px] font-semibold text-danger">
                          Out of stock
                        </span>
                      ) : isLowStock ? (
                        <span className="shrink-0 text-[11px] font-semibold tabular-nums font-number text-warning">
                          Low · {stock} left
                        </span>
                      ) : isUntracked ? (
                        <span className="text-[11px] font-medium text-warning">
                          No stock recorded at this branch
                        </span>
                      ) : (
                        <span className="shrink-0 text-[11px] text-on-surface-muted font-number tabular-nums">
                          {stock} on shelf
                        </span>
                      )}
                    </div>
                    </div>
                  </div>

                  {/* Bottom row: wholesale unit buttons placed underneath, smaller in height */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {/* Base unit — inline stepper if already in cart */}
                    {baseQty > 0 ? (
                      <InlineStepper
                        qty={baseQty}
                        label={`${product.name} (${product.unitLabel})`}
                        onDecrement={() => onDecrementLine(baseKey)}
                        onIncrement={() => handleIncrement(product, baseKey, product.unitLabel)}
                        incrementDisabled={!canAddBase}
                        size="sm"
                        onIncrementBlocked={() => handleIncrement(product, baseKey, product.unitLabel)}
                      />
                    ) : (
                      <RippleButton
                        type="button"
                        onClick={() =>
                          isOutOfStock
                            ? handleOutOfStockAttempt(product)
                            : handleFreshAdd(product.id, product.sellPrice, product.unitLabel, 1)
                        }
                        aria-label={`Add ${product.name} (${product.unitLabel}) for ${formatCurrency(product.sellPrice)} to cart`}
                        className={`shrink-0 min-h-[44px] rounded-full px-3.5 py-1 text-xs font-semibold transition-all active:scale-95 touch-manipulation select-none disabled:opacity-50 flex items-center gap-1.5 border border-border/60 ${
                          isOutOfStock
                            ? "border-danger/40 bg-danger/5 text-danger hover:bg-danger/10"
                            : "bg-surface-container text-on-surface hover:bg-surface-container-highest"
                        }`}
                      >
                        <span className="font-medium">{product.unitLabel}</span>
                        <span className="text-on-surface-muted/60">·</span>
                        <span className="font-number tabular-nums font-bold">{formatCurrency(product.sellPrice)}</span>
                      </RippleButton>
                    )}

                    {/* Alt unit — inline stepper if already in cart */}
                    {altQty > 0 ? (
                      <InlineStepper
                        qty={altQty}
                        label={`${product.name} (${product.altUnitLabel})`}
                        onDecrement={() => onDecrementLine(altKey!)}
                        onIncrement={() => handleIncrement(product, altKey!, product.altUnitLabel!)}
                        incrementDisabled={!canAddAlt}
                        size="sm"
                        onIncrementBlocked={() => handleIncrement(product, altKey!, product.altUnitLabel!)}
                      />
                    ) : (
                      <RippleButton
                        type="button"
                        onClick={() =>
                          isOutOfStock || (stock !== undefined && stock < (product.altUnitConversionFactor ?? 1))
                            ? showToast(
                                `Not enough stock for a ${product.altUnitLabel}: only ${stock ?? 0} in stock.`,
                                "warning",
                                {
                                  label: "Restock",
                                  onClick: () => router.push("/purchases/new"),
                                }
                              )
                            : handleFreshAdd(
                                product.id,
                                product.altUnitSellPrice!,
                                product.altUnitLabel!,
                                product.altUnitConversionFactor!
                              )
                        }
                        aria-label={`Add ${product.name} (${product.altUnitLabel}) for ${formatCurrency(product.altUnitSellPrice)} to cart`}
                        className="shrink-0 min-h-[44px] rounded-full bg-surface-container border border-border/60 px-3.5 py-1 text-xs font-semibold text-on-surface transition-all active:scale-95 touch-manipulation select-none hover:bg-surface-container-highest disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <span className="font-medium">{product.altUnitLabel} ({product.altUnitConversionFactor})</span>
                        <span className="text-on-surface-muted/60">·</span>
                        <span className="font-number tabular-nums font-bold">{formatCurrency(product.altUnitSellPrice)}</span>
                      </RippleButton>
                    )}
                  </div>
                </div>
              ) : (
                /* Single-unit row: tap-to-add OR inline stepper when in cart */
                baseQty > 0 ? (
                  <div
                    id={idx === 0 ? "tour-pos-item" : undefined}
                    className="flex min-h-[var(--touch-target-min)] w-full items-center justify-between gap-3 rounded-[var(--radius-card)] bg-brand-accent/5 px-3 py-3"
                  >
                    <ProductImagePlaceholder name={product.name} productId={product.id} imageUrl={product.imageUrl} imagePending={product.imagePending} />
                    <span className="min-w-0 flex-1 line-clamp-2 leading-snug break-words text-[length:var(--font-size-body-lg)] text-on-surface">
                      {product.name}
                    </span>
                    <InlineStepper
                      qty={baseQty}
                      label={product.name}
                      onDecrement={() => onDecrementLine(baseKey)}
                      onIncrement={() => handleIncrement(product, baseKey, product.unitLabel)}
                      incrementDisabled={!canAddBase}
                      onIncrementBlocked={() => handleIncrement(product, baseKey, product.unitLabel)}
                    />
                  </div>
                ) : (
                  <RippleButton
                    id={idx === 0 ? "tour-pos-item" : undefined}
                    type="button"
                    onClick={() =>
                      isOutOfStock
                        ? handleOutOfStockAttempt(product)
                        : handleFreshAdd(product.id, product.sellPrice, product.unitLabel, 1)
                    }
                    aria-label={`Add ${product.name} for ${formatCurrency(product.sellPrice)} to cart`}
                    className={`flex min-h-[var(--touch-target-min)] w-full items-center justify-between gap-3 rounded-[var(--radius-card)] px-4 py-3 text-left transition-all active:scale-[0.98] touch-manipulation select-none disabled:opacity-50 ${
                      isOutOfStock ? "bg-danger-container text-on-danger-container" : "bg-surface-container-high hover:bg-surface-container-highest"
                    }`}
                  >
                    <ProductImagePlaceholder name={product.name} productId={product.id} imageUrl={product.imageUrl} imagePending={product.imagePending} />
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                      <span className="line-clamp-2 leading-snug break-words text-[length:var(--font-size-body-lg)] text-on-surface">
                        {product.name}
                      </span>
                      {isOutOfStock ? (
                        <span className="shrink-0 text-xs font-semibold text-danger">
                          Out of stock
                        </span>
                      ) : isLowStock ? (
                        <span className="shrink-0 text-xs font-semibold tabular-nums font-number text-warning">
                          {stock} left
                        </span>
                      ) : isUntracked ? (
                        <span className="text-xs font-medium text-warning">
                          No stock recorded at this branch
                        </span>
                      ) : null}
                    </div>
                    <span className={`shrink-0 font-number text-[length:var(--font-size-body)] font-bold tabular-nums ${isOutOfStock ? "text-on-surface-muted line-through" : "text-on-surface"}`}>
                      {formatCurrency(product.sellPrice)}
                    </span>
                  </RippleButton>
                )
              )}
            </li>
            );
          })}
        </ul>
          {filteredProducts.length > visibleLimit && (
            <div ref={loadMoreRef} className="py-4 text-center text-sm text-on-surface-muted">
              Loading more...
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        onConfirm={() => {
          onClearCart?.();
          setShowClearConfirm(false);
          showToast("Sale cancelled.", "neutral");
        }}
        title="Cancel current sale?"
        description="All selected items will be removed from this order."
        confirmLabel="Cancel sale"
        cancelLabel="Keep items"
        variant="danger"
      />
    </div>
  );
}

/**
 * Inline quantity stepper — rendered directly on the Browse product row
 * when that product is already in the cart (qty ≥ 1). Avoids any navigation
 * to CartStep just to bump a quantity. H7: efficiency for expert users.
 */
function InlineStepper({
  qty,
  label,
  onDecrement,
  onIncrement,
  disabled = false,
  incrementDisabled = false,
  onIncrementBlocked,
  size = "default",
}: {
  qty: number;
  label: string;
  onDecrement: () => void;
  onIncrement: () => void;
  disabled?: boolean;
  incrementDisabled?: boolean;
  onIncrementBlocked?: () => void;
  size?: "default" | "sm";
}) {
  const isSm = size === "sm";
  return (
    <div className={`flex items-center ${isSm ? "gap-1" : "gap-1.5"} shrink-0 select-none`}>
      <button
        type="button"
        onClick={onDecrement}
        disabled={disabled}
        aria-label={`Decrease ${label} quantity`}
        className={`flex items-center justify-center rounded-full bg-surface-container text-on-surface font-bold transition-all active:scale-90 touch-manipulation hover:bg-surface-container-high disabled:opacity-50 ${
          isSm
            ? "h-11 w-11 min-h-[44px] min-w-[44px] text-lg"
            : "h-[var(--touch-target-min)] w-[var(--touch-target-min)] min-h-[44px] min-w-[44px] text-[length:var(--font-size-title)]"
        }`}
      >
        −
      </button>
      <span
        key={qty}
        className={`animate-count-pop text-center font-number font-bold tabular-nums text-brand-accent select-none ${
          isSm ? "w-6 text-sm" : "w-7 text-[length:var(--font-size-body-lg)]"
        }`}
        aria-live="polite"
        aria-label={`${label} quantity: ${qty}`}
      >
        {qty}
      </span>
      <button
        type="button"
        onClick={() => {
          if (incrementDisabled) {
            onIncrementBlocked?.();
          } else {
            onIncrement();
          }
        }}
        disabled={disabled}
        aria-label={`Increase ${label} quantity`}
        className={`flex items-center justify-center rounded-full font-bold transition-all touch-manipulation ${
          isSm
            ? "h-11 w-11 min-h-[44px] min-w-[44px] text-lg"
            : "h-[var(--touch-target-min)] w-[var(--touch-target-min)] min-h-[44px] min-w-[44px] text-[length:var(--font-size-title)]"
        } ${
          incrementDisabled
            ? "border border-border bg-surface-container text-on-surface-muted opacity-60 cursor-not-allowed"
            : "bg-brand-accent text-brand-accent-contrast hover:opacity-90 active:scale-90 shadow-2xs"
        }`}
      >
        +
      </button>
    </div>
  );
}

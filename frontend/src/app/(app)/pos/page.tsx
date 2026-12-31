"use client";

import { useState, useEffect, useRef, Suspense, useMemo, useDeferredValue } from "react";
import dynamic from "next/dynamic";
import { useDebounce } from "@/hooks/use-debounce";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import { db, type LocalBranch, type LocalCategory, type LocalCustomer } from "@/lib/db";
import type { Product } from "@/types/product";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { PosSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { SelectInput } from "@/components/ui/SelectInput";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { useNavigation } from "@/components/ui/NavigationContext";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { completeSale } from "@/features/pos/complete-sale";
import { resolveStatusMessage } from "@/features/sync/statusMessages";
import { resolveStockStatus, LOW_STOCK_THRESHOLD } from "@/features/inventory/product-insights";
import { cartLineKey, useCart } from "@/features/pos/use-cart";
import { parsePosQuery } from "@/lib/parse-pos-query";
import { useSplitPayment, AMOUNT_EPSILON } from "@/features/pos/use-split-payment";
import { BrowseStep } from "@/features/pos/components/BrowseStep";
import { CheckoutContainer } from "@/features/pos/components/CheckoutContainer";

const ParkedSalesModal = dynamic(
  () => import("@/features/pos/components/ParkedSalesModal").then((m) => m.ParkedSalesModal),
  { ssr: false },
);
import {
  MAX_PARKED_SALES,
  getParkedSales,
  parkSale,
  resumeParkedSale,
  deleteParkedSale,
  type ParkedSale,
} from "@/features/pos/parked-sales";
import { fromKobo, toKobo } from "@/lib/kobo";
import { formatCurrency } from "@/lib/format";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Minus, PauseCircle, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useOnlineStatus } from "@/lib/use-online-status";
import { tenantArray } from "@/lib/local-tenant";
import { getCurrentStock } from "@/features/inventory/stock";
import { resolveDefaultBranch } from "@/features/branches/resolve-default-branch";
import { searchProductsFuzzy } from "@/lib/fuzzy-search";
import { getBestSellingProductIds, getStockByProduct } from "@/features/inventory/product-insights";
import {
  getProductUnitConversionFactor,
  getCartStockShortages,
  resolveCartStockDemand,
} from "@/features/pos/cart-stock";
import { feedbackSaleComplete } from "@/lib/feedback";

function PosPageContent() {
  const user = useCurrentUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const addProductId = searchParams.get("add");
  const isOnline = useOnlineStatus();
  const isSplitView = useMediaQuery("(min-width: 840px)");
  const { showToast } = useToast();
  const [step, setStep] = useState<"browse" | "cart" | "payment">("browse");
  const { setOverrideHidden } = useNavigation();

  

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 130);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const checkoutAttemptRef = useRef<{ fingerprint: string; saleId: string } | null>(null);
  const processedAddParamRef = useRef<string | null>(null);
  const [paymentSessionKey, setPaymentSessionKey] = useState(0);
  const [showParkedSales, setShowParkedSales] = useState(false);
  const [showSplitClearConfirm, setShowSplitClearConfirm] = useState(false);

  const cart = useCart();
  const addToCart = cart.addToCart;
  const payment = useSplitPayment(cart.total);
  const [parkedSales, setParkedSales] = useState<ParkedSale[]>(() => getParkedSales(user.businessId, user.id));

  function resetPaymentAndAttempt() {
    payment.reset();
    checkoutAttemptRef.current = null;
    setPaymentSessionKey((k) => k + 1);
  }

  function handleClearCart() {
    cart.clearCart();
    resetPaymentAndAttempt();
  }

  useEffect(() => {
    const shouldHideNav = step === "cart" || step === "payment" || cart.itemCount > 0;
    setOverrideHidden(shouldHideNav);
    return () => setOverrideHidden(false);
  }, [step, cart.itemCount, setOverrideHidden]);

  useEffect(() => {
    const refreshTimer = window.setTimeout(() => {
      setParkedSales(getParkedSales(user.businessId, user.id));
      setShowParkedSales(false);
    }, 0);
    return () => window.clearTimeout(refreshTimer);
  }, [user.businessId, user.id]);

  function handleParkSale() {
    try {
      parkSale({
        businessId: user.businessId,
        userId: user.id,
        lines: cart.cartLines,
        discount: cart.discount,
        customerId: payment.hasCreditLine ? payment.creditCustomerId : null,
      });
      setParkedSales(getParkedSales(user.businessId, user.id));
      cart.clearCart();
      resetPaymentAndAttempt();
      setStep("browse");
      showToast("Sale held. Ready for next customer.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not hold sale", "warning");
    }
  }

  function handleResumeParkedSale(id: string) {
    const resumed = resumeParkedSale(id, user.businessId, user.id);
    if (resumed) {
      const subtotalKobo = resumed.lines.reduce((sum, line) => sum + toKobo(line.unitPrice) * line.quantity, 0);
      const resumedTotal = Math.max(0, fromKobo(subtotalKobo - toKobo(resumed.discount)));
      cart.loadCart(resumed.lines, resumed.discount);
      resetPaymentAndAttempt();
      if (resumed.customerId) {
        payment.restoreCreditCustomer(resumed.customerId, resumedTotal);
      }
      setParkedSales(getParkedSales(user.businessId, user.id));
      showToast("Held sale restored.", "success");
    }
  }

  function handleDeleteParkedSale(id: string) {
    deleteParkedSale(id, user.businessId, user.id);
    setParkedSales(getParkedSales(user.businessId, user.id));
    showToast("Held sale discarded.", "neutral");
  }

  const parkedSalesModal = showParkedSales ? (
    <ParkedSalesModal
      isOpen={showParkedSales}
      onClose={() => setShowParkedSales(false)}
      parkedSales={parkedSales}
      hasActiveCart={cart.itemCount > 0}
      onResume={handleResumeParkedSale}
      onDelete={handleDeleteParkedSale}
    />
  ) : null;

  const branches = useLiveQuery(() => tenantArray<LocalBranch>(db.branches), [], []);
  const categories = useLiveQuery(() => tenantArray<LocalCategory>(db.categories), [], []);
  const customers = useLiveQuery(() => tenantArray<LocalCustomer>(db.customers), [], []);
  const accessibleBranches = branches.filter(
    (branch) => branch.isActive !== false && (user.accountType !== "WORKER" || user.branchIds?.includes(branch.id))
  );
  const activeBranchId =
    (selectedBranchId && accessibleBranches.some((branch) => branch.id === selectedBranchId) ? selectedBranchId : null) ??
    resolveDefaultBranch(accessibleBranches, user);

  const stockByProduct = useCachedLiveQuery(
    "pos-stock",
    activeBranchId ?? "none",
    async () => {
      if (!activeBranchId) return undefined;
      return Object.fromEntries((await getStockByProduct(activeBranchId)).entries());
    },
    [activeBranchId],
    user.businessId,
  );

  const result = useCachedLiveQuery(
    "pos-products",
    "all",
    async () => {
      try {
        const products = await tenantArray<Product>(db.products.orderBy("name"));
        return { products, error: null as string | null };
      } catch (err) {
        return { products: [], error: err instanceof Error ? err.message : "Could not load products." };
      }
    },
    [],
    user.businessId,
  );

  // Top sellers over the last 30 days, ranked by unit volume. Insertion order
  // of the returned Set is the rank order — see getBestSellingProductIds.
  const bestSellerIds = useLiveQuery(() => getBestSellingProductIds(10), [], new Set<string>());

  useEffect(() => {
    if (!addProductId) {
      processedAddParamRef.current = null;
      return;
    }
    if (processedAddParamRef.current === addProductId || !result?.products) return;
    const product = result.products.find((candidate) => candidate.id === addProductId);
    if (!product) return;

    if (!activeBranchId) {
      processedAddParamRef.current = addProductId;
      showToast("No selling branch is available. Configure or select a branch before selling.", "warning");
      router.replace("/pos");
      return;
    }
    if (stockByProduct === undefined) return;

    processedAddParamRef.current = addProductId;
    const stock = stockByProduct[product.id];
    const factor = getProductUnitConversionFactor(product, product.unitLabel);
    const currentDemand = resolveCartStockDemand(
      Object.values(cart.cart),
      result.products
    ).requestedByProduct.get(product.id) ?? 0;
    if (stock === undefined) {
      showToast(
        `No stock is recorded for "${product.name}" at the selected branch. Record starting stock before selling it.`,
        "warning"
      );
    } else if (factor === null || currentDemand + factor > stock) {
      showToast(
        stock <= 0
          ? `Out of stock: "${product.name}" has 0 available.`
          : `Only ${stock} ${product.unitLabel} available; this cart would need ${currentDemand + (factor ?? 1)}.`,
        "warning"
      );
    } else {
      addToCart(product.id, product.sellPrice, product.unitLabel, factor);
      setTimeout(() => setStep("cart"), 0);
    }
    router.replace("/pos");
  }, [addProductId, activeBranchId, addToCart, cart.cart, result, router, showToast, stockByProduct]);

  // Strip the optional quantity prefix (e.g. "5 sugar" → search "sugar")
  // using deferred value to keep checkout/cart steppers at 60fps
  const deferredQuery = useDeferredValue(debouncedQuery);
  const { term: filterTerm } = useMemo(() => parsePosQuery(deferredQuery), [deferredQuery]);

  const rawProducts = result?.products;
  const availableProducts = useMemo(() => {
    if (!rawProducts) return [];
    return rawProducts.filter((product) => {
      if (product.archived) return false;
      if (selectedCategoryId !== null && product.categoryId !== selectedCategoryId) return false;
      return true;
    });
  }, [rawProducts, selectedCategoryId]);

  const filtered = useMemo(() => {
    const { exact, suggestions } = searchProductsFuzzy(availableProducts, filterTerm);
    return [...exact, ...suggestions];
  }, [availableProducts, filterTerm]);

  if (!hasCapability(user, "POS_SELL")) {
    return (
      <div>
        <ScreenHeader title="Sell" hideBack={true} />
        <PermissionDenied requiredCapabilities={["POS_SELL"]} />
      </div>
    );
  }

  if (result === undefined) {
    return (
      <>
        <ScreenHeader title="Sell" hideBack={true} />
        <PosSkeleton />
      </>
    );
  }

  if (result.error) {
    return (
      <div>
        <ScreenHeader title="Sell" hideBack={true} />
        <ErrorState message="Couldn't load products for checkout." onRetry={() => window.location.reload()} />
      </div>
    );
  }

  if (result.products.length === 0 || result.products.every((p) => p.archived)) {
    return (
      <div className="flex flex-col flex-1 h-full min-h-0 justify-between">
        <ScreenHeader title="Sell" hideBack={true} />
        <EmptyState
          scene="shelf"
          title={isOnline ? "Nothing to sell yet" : "Products aren’t ready on this phone"}
          description={isOnline
            ? "Add products first, then come back here to start checking out sales."
            : "Connect this phone once, then come back to Sell."}
          action={isOnline ? { label: "Add a product", onClick: () => router.push("/products/new") } : undefined}
        />
      </div>
    );
  }

  async function handleCompleteSale() {
    if (submittingRef.current) return;
    if (cart.cartLines.length === 0) return;
    const branchId = activeBranchId;
    if (!branchId && user.accountType !== "WORKER") {
      showToast("No primary branch is available. Ask the owner to configure one.", "warning");
      return;
    }
    if (!branchId) {
      showToast(
        user.accountType === "WORKER"
          ? "No branch assigned to this account. Ask your shop owner to assign one."
          : "Could not resolve store branch.",
        "warning"
      );
      return;
    }
    if (Math.abs(payment.remaining) > AMOUNT_EPSILON) {
      showToast("Payments don't add up to the total yet.", "warning");
      return;
    }
    if (payment.hasCreditLine && !payment.creditCustomerId) {
      showToast("Choose who this credit sale is owed by first.", "warning");
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    const soldLines = [...cart.cartLines];
    const saleTotal = cart.total;
    const fingerprint = JSON.stringify({
      branchId,
      customerId: payment.hasCreditLine ? payment.creditCustomerId : null,
      payments: payment.effectivePayments,
      lines: soldLines,
      discount: cart.discount,
    });
    if (checkoutAttemptRef.current?.fingerprint !== fingerprint) {
      checkoutAttemptRef.current = { fingerprint, saleId: crypto.randomUUID() };
    }
    const attemptSaleId = checkoutAttemptRef.current.saleId;

    // The save is isolated in its own try/catch on purpose. It used to share
    // one block with the low-stock advisory below, so any failure in that
    // advisory — a stock read, a lookup — reported "Couldn't save the sale"
    // for a sale that had already been committed and cleared from the cart.
    // A cashier would retry a sale that had in fact gone through.
    let savedSaleId: string;
    try {
      const sale = await completeSale({
        saleId: attemptSaleId,
        branchId,
        customerId: payment.hasCreditLine ? payment.creditCustomerId : null,
        payments: payment.effectivePayments,
        lines: soldLines,
        discount: cart.discount,
        createdByUserId: user.id,
        actor: user,
      });
      savedSaleId = sale.id;
    } catch (err) {
      console.error("Failed to complete sale:", err);
      const isConstraintError =
        err instanceof Error && (err.name === "ConstraintError" || err.message.includes("Key already exists"));
      const isStockError = err instanceof Error && err.message.toLowerCase().includes("stock");
      let message: string;
      if (isConstraintError) {
        message = "This sale may already be saved. Check Sales before trying again.";
      } else if (isStockError) {
        message = err.message;
      } else if (err instanceof Error && err.message.startsWith("SYNC_REQUIRED")) {
        const status = resolveStatusMessage("SYNC_REQUIRED", { accountType: user.accountType });
        message = `${status.headline}: ${status.body}`;
      } else {
        const status = resolveStatusMessage(err, { accountType: user.accountType });
        message = status.id === "UNKNOWN_ERROR"
          ? "Couldn't save the sale. It's still in your cart, try again."
          : `${status.headline}: ${status.body}`;
      }
      showToast(
        message,
        "danger",
        isStockError
          ? {
              label: "Restock",
              onClick: () => router.push("/purchases/new"),
            }
          : undefined
      );
      submittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    feedbackSaleComplete();
    // Tappable but non-blocking: a cashier mid-queue keeps selling, but the
    // receipt this sale produced is never just a toast that vanishes in 3
    // seconds. See finding 3.1/#4 in docs/RESEARCH-AND-PLAN.md.
    showToast(`Sale completed: ${formatCurrency(saleTotal)} · Tap to view receipt`, "success", () =>
      router.push(`/sales/${savedSaleId}`)
    );
    cart.clearCart();
    resetPaymentAndAttempt();
    setStep("browse");
    submittingRef.current = false;
    setIsSubmitting(false);

    // Advisory only. The sale is already saved and the cart already cleared,
    // so a failure here is swallowed rather than surfaced as a save failure.
    try {
      const uniqueProductIds = Array.from(new Set(soldLines.map((l) => l.productId)));
      for (const pid of uniqueProductIds) {
        const remaining = await getCurrentStock(pid, branchId);
        const prod = result?.products.find((p) => p.id === pid);
        const status = resolveStockStatus(remaining, prod?.lowStockThreshold ?? LOW_STOCK_THRESHOLD);
        if (status === "out" || status === "low") {
          const prodName = prod?.name ?? "An item";
          setTimeout(() => {
            showToast(
              `Low stock: "${prodName}" is down to ${remaining} left.`,
              "warning",
              {
                label: "Restock",
                onClick: () => router.push("/purchases/new"),
              }
            );
          }, 350);
          break; // Surface the most urgent item
        }
      }
    } catch (err) {
      console.warn("Sale saved, but the low-stock advisory could not run:", err);
    }
  }

  if (step === "cart" || step === "payment") {
    return (
      <>
        <CheckoutContainer
        cartLines={cart.cartLines}
        products={result.products}
        itemCount={cart.itemCount}
        subtotal={cart.subtotal}
        discount={cart.discount}
        total={cart.total}
        onSetDiscount={cart.setDiscount}
        onParkSale={handleParkSale}
        onBackToBrowse={() => setStep("browse")}
        onClearCart={() => {
          handleClearCart();
          setStep("browse");
        }}
        onIncrement={cart.incrementLine}
        onDecrement={cart.decrementLine}
        onSetQuantity={cart.setLineQuantity}
        onRemoveLine={cart.removeLine}
        stockByProduct={stockByProduct}
        branchUnavailable={!activeBranchId}
        effectivePayments={payment.effectivePayments}
        remaining={payment.remaining}
        hasCreditLine={payment.hasCreditLine}
        creditAmount={payment.creditAmount}
        customers={customers}
        creditCustomerId={payment.creditCustomerId}
        onSelectCreditCustomer={payment.setCreditCustomerId}
        onUpdatePaymentMethod={payment.updatePaymentMethod}
        onUpdatePaymentAmount={payment.updatePaymentAmount}
        onUpdatePaymentTendered={payment.updatePaymentTendered}
        onUpdatePaymentNote={payment.updatePaymentNote}
        onAddPaymentLine={payment.addPaymentLine}
        onRemovePaymentLine={payment.removePaymentLine}
        onMatchPaymentTotal={payment.matchTotal}
        paymentSessionKey={paymentSessionKey}
        isSubmitting={isSubmitting}
        isOnline={isOnline}
        onCompleteSale={handleCompleteSale}
        canParkSale={parkedSales.length < MAX_PARKED_SALES}
        initialTab={step}
        />
        {parkedSalesModal}
      </>
    );
  }

  return (
    <div className="pos-split-shell flex flex-col gap-3">
      {accessibleBranches.length > 1 && (
        <div className="shrink-0">
          <label htmlFor="pos-active-branch" className="mb-1.5 block text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
            Selling from
          </label>
          <SelectInput
            id="pos-active-branch"
            value={activeBranchId ?? ""}
            onChange={(event) => setSelectedBranchId(event.target.value || null)}
            aria-label="Selling from branch"
          >
            {accessibleBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectInput>
        </div>
      )}
      <div className="pos-split-grid" data-split-workspace="">
        <div className="pos-products-pane min-w-0">
          <BrowseStep
            query={query}
            onQueryChange={setQuery}
            categories={categories}
            selectedCategoryId={selectedCategoryId}
            onSelectCategory={setSelectedCategoryId}
            filteredProducts={filtered}
            allProducts={result.products}
            bestSellerIds={bestSellerIds}
            cart={cart.cart}
            onAddToCart={cart.addToCart}
            onIncrementLine={cart.incrementLine}
            onDecrementLine={cart.decrementLine}
            itemCount={cart.itemCount}
            total={cart.total}
            onReviewCart={() => setStep("cart")}
            onParkSale={handleParkSale}
            onClearCart={handleClearCart}
            parkedSalesCount={parkedSales.length}
            canParkSale={parkedSales.length < MAX_PARKED_SALES}
            onOpenParkedSales={() => setShowParkedSales(true)}
            onGoToSettings={() => router.push("/settings/branches")}
            stockByProduct={stockByProduct}
            branchUnavailable={!activeBranchId}
          />
        </div>

        {/* Tablet/desktop persistent live cart pane (Square / Toast / Shopify POS pattern) */}
        {isSplitView && (() => {
          const isSplitStockResolved = stockByProduct !== undefined;
          const splitDemand = resolveCartStockDemand(cart.cartLines, result.products);
          const splitShortages = isSplitStockResolved
            ? getCartStockShortages(splitDemand.requestedByProduct, stockByProduct)
            : [];
          const splitShortageIds = new Set(splitShortages.map((shortage) => shortage.productId));
          const splitInvalidUnitIds = new Set(splitDemand.invalidUnitLines.map((line) => line.productId));
          const splitMissingStockIds = new Set(
            isSplitStockResolved
              ? [...splitDemand.requestedByProduct.keys()].filter((productId) => stockByProduct[productId] === undefined)
              : []
          );
          const effectiveLineByKey = new Map(
            splitDemand.effectiveLines.map((line) => [
              cartLineKey(line.productId, line.unitLabel),
              line,
            ])
          );
          const hasSplitOverStock =
            splitShortageIds.size > 0 ||
            splitInvalidUnitIds.size > 0 ||
            splitMissingStockIds.size > 0;
          const canHold = parkedSales.length < MAX_PARKED_SALES;
          return (
        <aside
          aria-label="Current sale cart"
          className="pos-cart-pane overflow-hidden rounded-[var(--radius-focus-block)] bg-surface-container-low p-4 shadow-elevation-1"
        >
          {/* Header + Sticky Total & Charge action at TOP for fast desktop selling */}
          <div className="shrink-0 border-b border-outline-variant/40 pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShoppingCart size={18} className="shrink-0 text-brand-accent" aria-hidden />
                <h2 className="truncate text-base font-bold text-on-surface">
                  Current sale {cart.itemCount > 0 ? `(${cart.itemCount})` : ""}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {parkedSales.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowParkedSales(true)}
                    aria-label={`Open ${parkedSales.length} held sale`}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full bg-brand-container px-2.5 text-xs font-semibold text-on-brand-container transition-opacity hover:opacity-90"
                  >
                    <PauseCircle size={14} aria-hidden />
                    <span>Held</span>
                  </button>
                )}
                {cart.itemCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSplitClearConfirm(true)}
                    aria-label="Cancel sale"
                    className="inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-danger hover:bg-danger/10 transition-colors"
                  >
                    <Trash2 size={14} aria-hidden />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-on-surface-muted">Total</span>
              <span className="font-number text-[clamp(1.25rem,1.8vw,1.65rem)] font-bold leading-none tabular-nums text-on-surface">
                {formatCurrency(cart.total)}
              </span>
            </div>

            {hasSplitOverStock && (
              <p className="mt-2 rounded-lg bg-danger/10 px-2.5 py-1.5 text-xs font-medium text-danger">
                {splitShortages.length > 0
                  ? "Combined quantities exceed available stock. Adjust the cart before charging."
                  : splitInvalidUnitIds.size > 0
                    ? "A cart unit changed. Replace the outdated unit before charging."
                    : "Stock is not recorded for this item at the selected branch."}
              </p>
            )}
            {!activeBranchId && cart.itemCount > 0 && (
              <p role="status" className="mt-2 rounded-lg bg-warning-container px-2.5 py-1.5 text-xs font-medium text-on-warning-container">
                No selling branch is available. Configure or select a branch before charging.
              </p>
            )}

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={cart.itemCount === 0 || !isSplitStockResolved || hasSplitOverStock}
                onClick={() => setStep("payment")}
                className="flex min-h-[var(--touch-target-min)] min-w-0 flex-1 items-center justify-center rounded-[var(--radius-control)] bg-brand-accent px-3 text-sm font-semibold text-brand-accent-contrast transition-opacity hover:opacity-95 disabled:opacity-40"
              >
                <span className="truncate">Charge {cart.itemCount > 0 ? formatCurrency(cart.total) : ""}</span>
              </button>
              {cart.itemCount > 0 && (
                <button
                  type="button"
                  disabled={!canHold}
                  onClick={handleParkSale}
                  title={!canHold ? "Resume or discard the held sale first" : undefined}
                  className="flex min-h-[var(--touch-target-min)] shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-surface-container-high px-3 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PauseCircle size={16} aria-hidden />
                  <span>Hold</span>
                </button>
              )}
            </div>
          </div>

          {cart.cartLines.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center">
              <ShoppingCart size={28} className="text-on-surface-muted/50" aria-hidden />
              <p className="text-sm font-medium text-on-surface-muted">Tap products on the left to add them to this sale.</p>
            </div>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-outline-variant/30 overflow-y-auto overscroll-contain py-1 pr-0.5">
              {cart.cartLines.map((line) => {
                const key = cartLineKey(line.productId, line.unitLabel);
                const product = result.products.find((candidate) => candidate.id === line.productId);
                const productName = product?.name ?? "Product";
                const stock = stockByProduct?.[line.productId];
                const effectiveLine = effectiveLineByKey.get(key);
                const requestedBase = splitDemand.requestedByProduct.get(line.productId) ?? 0;
                const isOverStock =
                  splitShortageIds.has(line.productId) ||
                  splitInvalidUnitIds.has(line.productId) ||
                  splitMissingStockIds.has(line.productId);
                const conversionFactor = effectiveLine?.conversionFactor ?? line.conversionFactor;
                const otherLineDemand = requestedBase - line.quantity * conversionFactor;
                const maxAvailableQty = stock !== undefined && conversionFactor > 0
                  ? Math.max(0, Math.floor((stock - otherLineDemand) / conversionFactor))
                  : line.quantity;
                const canIncrement = !isSplitStockResolved
                  ? false
                  : stock !== undefined &&
                    effectiveLine !== undefined &&
                    requestedBase + conversionFactor <= stock;
                return (
                  <li key={key} className={`flex flex-col gap-1.5 py-2.5 ${isOverStock ? "rounded-xl bg-danger-container/60 px-2" : ""}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold leading-snug text-on-surface">{productName}</p>
                        <p className="truncate font-number text-xs tabular-nums text-on-surface-muted">
                          {formatCurrency(line.unitPrice)} × {line.quantity} · {line.unitLabel}
                        </p>
                        {conversionFactor !== 1 && effectiveLine && (
                          <p className="text-[11px] text-on-surface-muted">
                            1 {line.unitLabel} consumes {conversionFactor} base units ({product?.unitLabel ?? "units"})
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => cart.decrementLine(key)}
                          aria-label={`Remove one ${productName}`}
                          className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                        >
                          <Minus size={16} aria-hidden />
                        </button>
                        <span className="w-6 text-center font-number text-xs font-semibold tabular-nums text-on-surface">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => canIncrement && cart.incrementLine(key)}
                          disabled={!canIncrement}
                          aria-label={`Add one ${productName}`}
                          className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus size={16} aria-hidden />
                        </button>
                      </div>
                    </div>
                    {isOverStock && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-danger">
                        <span className="font-semibold">
                          {splitInvalidUnitIds.has(line.productId)
                            ? `${line.unitLabel} is no longer configured.`
                            : splitMissingStockIds.has(line.productId)
                              ? "No stock recorded at this branch."
                              : stock !== undefined && stock <= 0
                                ? "Out of stock"
                                : `Only ${splitShortages.find((shortage) => shortage.productId === line.productId)?.available} ${result.products.find((product) => product.id === line.productId)?.unitLabel ?? "units"} available; cart needs ${requestedBase}.`}
                        </span>
                        <div className="flex items-center gap-2">
                          {stock !== undefined && stock > 0 && maxAvailableQty > 0 && (
                            <button
                              type="button"
                              onClick={() => cart.setLineQuantity(key, maxAvailableQty)}
                              className="min-h-8 rounded px-2 font-semibold underline hover:bg-danger/10"
                            >
                              Set to {maxAvailableQty}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => cart.removeLine(key)}
                            className="min-h-8 rounded px-2 font-medium underline hover:bg-danger/10"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
          );
        })()}
      </div>
      <ConfirmDialog
        isOpen={showSplitClearConfirm}
        onClose={() => setShowSplitClearConfirm(false)}
        onConfirm={() => {
          handleClearCart();
          setShowSplitClearConfirm(false);
          showToast("Sale cancelled.", "neutral");
        }}
        title="Cancel current sale?"
        description="All selected items will be removed from this order."
        confirmLabel="Cancel sale"
        cancelLabel="Keep items"
        variant="danger"
      />
      {parkedSalesModal}
    </div>
  );
}

export default function PosPage() {
  return (
    <Suspense
      fallback={
        <>
          <ScreenHeader title="Sell" hideBack={true} />
          <PosSkeleton />
        </>
      }
    >
      <PosPageContent />
    </Suspense>
  );
}

"use client";

import { useState, useEffect, useRef, useCallback, useMemo, useDeferredValue } from "react";
import { useDebounce } from "@/hooks/use-debounce";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import dynamic from "next/dynamic";
import { Plus, Truck, Upload, MoreVertical, Pencil, Archive, RotateCcw, X, Camera } from "lucide-react";

const BarcodeScanner = dynamic(() => import("@/components/ui/BarcodeScanner").then((m) => m.BarcodeScanner), {
  ssr: false,
});

import { db } from "@/lib/db";
import type { Product } from "@/types/product";
import { getLowStockProductIds, getBestSellingProductIds, getExpiringProductIds, getStockByProduct, resolveStockStatus, stockStatusLabel, LOW_STOCK_THRESHOLD } from "@/features/inventory/product-insights";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { NoResultsState } from "@/components/ui/NoResultsState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { RippleLink } from "@/components/ui/Ripple";
import { RippleButton } from "@/components/ui/Ripple";
import { FilterDropdownBar } from "@/components/ui/FilterDropdownBar";
import { useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ExpandableActionMenu } from "@/components/ui/ExpandableActionMenu";
import { ScannerModePicker, type ScannerMode } from "@/components/ui/ScannerModePicker";
import { useNavigation } from "@/components/ui/NavigationContext";
import { writeProductEditOffline } from "@/features/inventory/product-offline-write";
import { formatCurrency } from "@/lib/format";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { tenantArray } from "@/lib/local-tenant";
import { PRODUCT_CAP } from "@/config/limits";
import { searchProductsFuzzy } from "@/lib/fuzzy-search";
import { ProductImagePlaceholder } from "@/components/ui/ProductImagePlaceholder";
import { ReceiptCaptureDialog } from "@/features/inventory/components/ReceiptCaptureDialog";
import { ProductSidePanel, type ProductPanelMode } from "@/features/inventory/components/ProductSidePanel";
import { ImportProductsModal } from "@/features/inventory/components/ImportProductsModal";

type ProductFilter = "all" | "low-stock" | "best-sellers" | "expiring" | "archived";

const FILTER_LABELS: Record<ProductFilter, string> = {
  all: "All",
  "low-stock": "Low stock",
  "best-sellers": "Fast sellers",
  expiring: "Expiring",
  archived: "Archived",
};

export default function ProductsPage() {
  const searchParams = useSearchParams();
  const [actionProduct, setActionProduct] = useState<Product | null>(null);
  const [query, setQuery] = useState("");
  const { isKeyboardVisible, isSearchActive, setSearchActive } = useNavigation();

  useEffect(() => {
    if (query.trim().length > 0) {
      setSearchActive(true);
    }
  }, [query, setSearchActive]);

  const filterParam = searchParams.get("filter");
  const panelParam = searchParams.get("panel");
  const [filter, setFilter] = useState<ProductFilter>(
    filterParam !== null && filterParam in FILTER_LABELS ? (filterParam as ProductFilter) : "all"
  );
  const [categoryId, setCategoryId] = useState("all");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(() => searchParams.get("selected"));
  const [sideMode, setSideMode] = useState<ProductPanelMode>(() =>
    panelParam === "new" ? "new" : panelParam === "edit" ? "edit" : "view"
  );
  const [sidePrefill, setSidePrefill] = useState<{ name?: string; barcode?: string }>(() => ({
    name: searchParams.get("name") || undefined,
    barcode: searchParams.get("barcode") || undefined,
  }));
  const isSplitView = useMediaQuery("(min-width: 840px)");

  const updateWorkspaceQuery = useCallback((selected: string | null, mode: ProductPanelMode) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (selected) url.searchParams.set("selected", selected);
    else url.searchParams.delete("selected");
    if (mode === "view") url.searchParams.delete("panel");
    else url.searchParams.set("panel", mode);
    window.history.replaceState(null, "", url.toString());
  }, []);

  const openInlineNew = useCallback((prefill?: { name?: string; barcode?: string }) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      window.dispatchEvent(new CustomEvent("online-action-required"));
      return;
    }
    setSidePrefill(prefill ?? {});
    setSideMode("new");
    updateWorkspaceQuery(selectedProductId, "new");
  }, [selectedProductId, updateWorkspaceQuery]);
  const user = useCurrentUser();
  const canViewProducts = hasCapability(user, "VIEW_PRODUCTS");
  const canEditProducts = hasCapability(user, "MANAGE_PRODUCTS");
  const isOwner = user.accountType === "BUSINESS_OWNER" || user.role === "owner";
  const stockBranchScope = user.accountType === "WORKER" ? (user.branchIds ?? []) : null;
  const stockBranchKey = stockBranchScope?.join(",") ?? "all";
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [prevQuery, setPrevQuery] = useState("");
  const [prevFilter, setPrevFilter] = useState<ProductFilter>("all");
  const [prevCategoryId, setPrevCategoryId] = useState("all");
  const [scanning, setScanning] = useState(false);
  const [scanModeOpen, setScanModeOpen] = useState(false);
  const [receiptCaptureOpen, setReceiptCaptureOpen] = useState(false);
  const [receiptCaptureMode, setReceiptCaptureMode] = useState<"receipt" | "purchase-document">("receipt");
  const [importModalOpen, setImportModalOpen] = useState(false);
  // Set only when the current query came from a barcode scan. The search
  // box matches name, SKU, or barcode, so the query alone cannot say which
  // field a "create this" action should prefill.
  const [scannedBarcode, setScannedBarcode] = useState<string | null>(null);

  useEffect(() => {
    const onSearchInput = (event: Event) => {
      setQuery((event as CustomEvent<string>).detail ?? "");
      setScannedBarcode(null);
    };
    const onSearchFocus = (event: Event) => setSearchActive(Boolean((event as CustomEvent<boolean>).detail));
    const onOpenScanner = () => setScanning(true);
    window.addEventListener("products-search-input", onSearchInput);
    window.addEventListener("products-search-focus", onSearchFocus);
    window.addEventListener("products-open-barcode-scan", onOpenScanner);
    return () => {
      window.removeEventListener("products-search-input", onSearchInput);
      window.removeEventListener("products-search-focus", onSearchFocus);
      window.removeEventListener("products-open-barcode-scan", onOpenScanner);
    };
  }, [setSearchActive]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const { showToast } = useToast();
  const categories = useLiveQuery(() => tenantArray(db.categories), [], []);
  const categoryMap = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c.name])), [categories]);

  const debouncedQuery = useDebounce(query, 120);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => () => {
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    window.dispatchEvent(new CustomEvent("products-search-display", { detail: "" }));
  }, []);

  // Reset visible limit when query or filter changes
  useEffect(() => {
    if (debouncedQuery !== prevQuery || filter !== prevFilter || categoryId !== prevCategoryId) {
      const reset = window.setTimeout(() => {
        setPrevQuery(debouncedQuery);
        setPrevFilter(filter);
        setPrevCategoryId(categoryId);
        setVisibleLimit(50);
      }, 0);
      return () => window.clearTimeout(reset);
    }
  }, [categoryId, debouncedQuery, filter, prevCategoryId, prevQuery, prevFilter]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleArchiveSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    setShowBulkConfirm(true);
  }, [selectedIds.size]);

  const executeArchiveSelected = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const restoring = filter === "archived";
    try {
      for (const id of selectedIds) await writeProductEditOffline(id, { archived: !restoring }, null, user);
      showToast(`${selectedIds.size} product${selectedIds.size === 1 ? "" : "s"} ${restoring ? "restored" : "archived"}`, "success");
      setSelectedIds(new Set());
      setDeleteMode(false);
      setShowBulkConfirm(false);
    } catch {
      showToast(`Couldn't ${restoring ? "restore" : "archive"} products. Try again.`, "danger");
    }
  }, [filter, selectedIds, showToast, user]);

  const startLongPress = useCallback((id: string) => {
    if (!canEditProducts) return;
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setDeleteMode(true);
      setSelectedIds(new Set([id]));
    }, 550);
  }, [canEditProducts]);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const suppressLongPressNavigation = useCallback((event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!longPressTriggeredRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    longPressTriggeredRef.current = false;
  }, []);

  const result = useCachedLiveQuery("products-list", `${filter}:${stockBranchKey}`, async () => {
    try {
      const products = await tenantArray<Product>(db.products.orderBy("name"));
      let lowStockIds = new Set<string>();
      let bestSellerIds = new Set<string>();
      let expiringIds = new Set<string>();

      if (filter === "low-stock") {
        lowStockIds = await getLowStockProductIds(LOW_STOCK_THRESHOLD, stockBranchScope, products);
      } else if (filter === "best-sellers") {
        bestSellerIds = await getBestSellingProductIds();
      } else if (filter === "expiring") {
        expiringIds = await getExpiringProductIds(7, stockBranchScope, products);
      }

      return { products, lowStockIds, bestSellerIds, expiringIds, error: null as string | null };
    } catch (err) {
      return {
        products: [],
        lowStockIds: new Set<string>(),
        bestSellerIds: new Set<string>(),
        expiringIds: new Set<string>(),
        error: err instanceof Error ? err.message : "Could not load products.",
      };
    }
  }, [filter, stockBranchKey], user.businessId);

  // Consolidated stock across all branches (business-level view, matching the
  // filter chips which run with branchId null). One read of the ledger per
  // live-query refresh; the figures below are derived from it, never from a
  // mutable quantity field (see .agents/rules/offline-sync-and-ledger.md).
  const stockByProduct = useCachedLiveQuery(
    "products-stock",
    stockBranchKey,
    () => getStockByProduct(stockBranchScope),
    [stockBranchKey],
    user.businessId,
  ) ?? new Map<string, number>();

  const deferredQuery = useDeferredValue(debouncedQuery);

  const byFilter = useMemo(() => {
    if (!result) return [];
    return result.products.filter((product) => {
      if (filter === "archived") return Boolean(product.archived);
      if (product.archived) return false;
      if (filter === "low-stock") return result.lowStockIds.has(product.id);
      if (filter === "best-sellers") return result.bestSellerIds.has(product.id);
      if (filter === "expiring") return result.expiringIds.has(product.id);
      return true;
    });
  }, [result, filter]);

  const filtered = useMemo(() => {
    const byCategory = categoryId === "all"
      ? byFilter
      : categoryId === "uncategorized"
        ? byFilter.filter((product) => !product.categoryId)
        : byFilter.filter((product) => product.categoryId === categoryId);
    const { exact, suggestions } = searchProductsFuzzy(byCategory, deferredQuery);
    return [...exact, ...suggestions];
  }, [byFilter, categoryId, deferredQuery]);
  const activeFilterLabel = [
    filter !== "all" ? (filter === "best-sellers" ? "Top sellers" : FILTER_LABELS[filter]) : null,
    categoryId === "all" ? null : categoryId === "uncategorized" ? "Uncategorized" : categoryMap.get(categoryId) ?? "Category",
  ].filter(Boolean).join(" · ");

  const isAllSelected = filtered.length > 0 && selectedIds.size === filtered.length;

  const handleToggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((p) => p.id)));
    }
  }, [isAllSelected, filtered]);

  // Ledger-derived current stock for a product (see getStockByProduct above).
  // `undefined` is preserved rather than collapsed to 0: a product created
  // with a blank starting stock has no ledger row, which is an absence of
  // data, not a quantity of zero. Rendering it as a red "Out of stock"
  // tells the owner something the ledger does not actually say.
  const stockFor = (product: Product) => stockByProduct.get(product.id);
  const statusFor = (product: Product) =>
    resolveStockStatus(stockFor(product), product.lowStockThreshold);

  // One wording + one colour for every product row. These two blocks used to
  // re-derive both inline, which is how the grid and the list ended up with
  // different thresholds and the same product looking fine in one and alarming
  // in the other.
  const stockToneFor = (product: Product) => {
    const status = statusFor(product);
    if (status === "out") return "text-danger";
    if (status === "low") return "text-warning";
    return "text-on-surface-muted";
  };

  const stockTextFor = (product: Product) => {
    const qty = stockFor(product);
    if (qty === undefined) return stockStatusLabel("untracked");
    if (qty <= 0) return stockStatusLabel("out");
    const status = statusFor(product);
    if (status === "low") {
      return `Low · ${qty} left`;
    }
    return `${qty.toLocaleString()} in stock`;
  };

  useEffect(() => {
    if (filtered.length <= visibleLimit) return;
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
  }, [filtered.length, visibleLimit]);

  if (!canViewProducts) {
    return (
      <div>
        <ScreenHeader title="Products" hideBack={true} />
        <PermissionDenied requiredCapabilities={["VIEW_PRODUCTS"]} />
      </div>
    );
  }

  if (result === undefined) {
    return (
      <div className="flex flex-col gap-4">
        <ScreenHeader title="Products" hideBack={true} />
        <Skeleton className="h-10 w-full" />
        <div className="flex gap-2 mb-2">
          <Skeleton className="h-8 w-16 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      </div>
    );
  }

  if (result.error) {
    return (
      <div>
        <ScreenHeader title="Products" hideBack={true} />
        <ErrorState message="Couldn't load your products." onRetry={() => window.location.reload()} />
      </div>
    );
  }

  if (result.products.length === 0) {
    const emptyBlock = (
      <div className="flex flex-col flex-1 h-full min-h-0 justify-between">
        <EmptyState
          scene="shelf"
          title="Your shelf is empty"
          description="Add your first product to start selling and tracking stock."
          action={
            canEditProducts
              ? isSplitView
                ? { label: "Add a product", onClick: () => openInlineNew(), id: "empty-add-product" }
                : { label: "Add a product", href: "/products/new", id: "empty-add-product" }
              : undefined
          }
        />
        {canEditProducts && (
          <div className="mx-auto mt-3 w-full max-w-md text-center">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex min-h-[var(--touch-target-min)] items-center gap-2 rounded-[var(--radius-control)] px-4 text-[length:var(--font-size-body)] font-medium text-brand-accent hover:bg-brand-accent/10 transition-colors"
            >
              <Upload size={17} aria-hidden />
              Import products instead
            </button>
          </div>
        )}
      </div>
    );

    return (
      <div className="flex flex-col flex-1 h-full min-h-0">
        <ScreenHeader title="Products" hideBack={true} />
        {isSplitView && sideMode === "new" ? (
          <div className="split-list-detail" data-split-workspace="">
            <div className="split-list-pane min-w-0">{emptyBlock}</div>
            <aside aria-label="Selected product details" className="split-detail-pane gap-4 rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1">
              <ProductSidePanel
                mode="new"
                activeProduct={null}
                stockText=""
                stockToneClass=""
                user={user}
                canEditProducts={canEditProducts}
                isOwner={isOwner}
                prefillName={sidePrefill.name}
                prefillBarcode={sidePrefill.barcode}
                onModeChange={(nextMode) => {
                  setSideMode(nextMode);
                  updateWorkspaceQuery(null, nextMode);
                }}
                onCreated={(newId) => {
                  setSelectedProductId(newId);
                  setSideMode("view");
                  updateWorkspaceQuery(newId, "view");
                }}
                onDeleted={() => {
                  setSelectedProductId(null);
                  setSideMode("view");
                  updateWorkspaceQuery(null, "view");
                }}
              />
            </aside>
          </div>
        ) : (
          emptyBlock
        )}
        <ImportProductsModal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} />
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-x-clip">
      <ScreenHeader title="Products" hideBack={true} />

      {/* Product search lives in the app bar, leaving the catalogue top clear. */}


      {scanning && (
        <BarcodeScanner
          backLabel="Back to products"
          onResult={(res) => {
            setQuery(res);
            setScannedBarcode(res);
            window.dispatchEvent(new CustomEvent("products-search-display", { detail: res }));
            setScanning(false);
          }}
          onCancel={() => setScanning(false)}
        />
      )}

      {scanModeOpen && (
        <ScannerModePicker
          intent="products"
          allowDocuments={hasCapability(user, "RECEIVE_STOCK")}
          onClose={() => setScanModeOpen(false)}
          onSelect={(mode: ScannerMode) => {
            setScanModeOpen(false);
            if (mode === "code") setScanning(true);
            else {
              setReceiptCaptureMode(mode);
              setReceiptCaptureOpen(true);
            }
          }}
        />
      )}
      {receiptCaptureOpen && (
        <ReceiptCaptureDialog
          mode={receiptCaptureMode}
          onClose={() => setReceiptCaptureOpen(false)}
          onSwitchToScanner={() => setScanning(true)}
          onDecodedCode={(code) => {
            setQuery(code);
            setScannedBarcode(code);
            window.dispatchEvent(new CustomEvent("products-search-display", { detail: code }));
          }}
        />
      )}

      <div data-sticky-filter-bar="" className="sticky top-0 z-20 -mx-gutter mb-2 flex items-center gap-[var(--filter-control-gap)] bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg">
      <FilterDropdownBar
        className="min-w-0 flex-1"
        size="compact"
        ariaLabel="Filter products"
        filters={[
          {
            id: "category",
            label: "Category",
            options: [
              { value: "all", label: "All categories" },
              ...(categories ?? []).map((category) => ({ value: category.id, label: category.name })),
              { value: "uncategorized", label: "Uncategorized" },
            ],
            selectedValue: categoryId,
            onChange: setCategoryId,
          },
          {
            id: "status",
            label: "Product status",
            options: (Object.keys(FILTER_LABELS) as ProductFilter[]).map((key) => ({
              value: key,
              label: key === "best-sellers" ? "Top sellers" : FILTER_LABELS[key],
            })),
            selectedValue: filter,
            onChange: (value) => setFilter(value as ProductFilter),
          },
        ]}
      />
          {canEditProducts && isSplitView && result.products.length < PRODUCT_CAP && (
            <button
              type="button"
              onClick={() => openInlineNew()}
              className="inline-flex h-[var(--control-compact-height)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-brand-accent px-3.5 text-xs font-semibold text-brand-accent-contrast transition-all hover:brightness-105 active:scale-[0.98]"
            >
              <Plus size={15} aria-hidden />
              <span>New product</span>
            </button>
          )}
          {canEditProducts && (
            <div ref={menuRef} className="relative h-[var(--control-compact-height)] w-[var(--control-compact-height)] shrink-0">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls="product-actions-menu"
                aria-label="Manage products"
                className="relative flex h-[var(--control-compact-height)] w-[var(--control-compact-height)] touch-manipulation items-center justify-center rounded-[var(--radius-control)] bg-surface-container-high text-on-surface hover:bg-surface-container-highest active:scale-95 transition-all duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
              >
                <MoreVertical size={20} aria-hidden />
              </button>
              {menuOpen && (
                <div
                  id="product-actions-menu"
                  role="menu"
                  aria-label="Product actions"
                  className="absolute right-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-[var(--radius-card)] bg-surface-container-high py-1 shadow-[var(--shadow-elevation-2)] animate-step-in"
                >
                  <button type="button" role="menuitem" onClick={() => { setDeleteMode(true); setMenuOpen(false); }} className="flex min-h-[var(--touch-target-min)] w-full items-center gap-2 px-4 text-[length:var(--font-size-body)] font-medium text-danger hover:bg-danger/5 transition-colors">
                    <Archive size={16} aria-hidden />
                    Select products to archive
                  </button>
                </div>
              )}
            </div>
          )}
      </div>

      {/* Catalog Capacity Metadata Caption */}
      <div className="mb-2.5 flex items-center justify-between px-0.5 text-[length:var(--font-size-caption)] text-on-surface-muted">
        <span className="font-number tabular-nums">
          {result.products.length.toLocaleString()} of {PRODUCT_CAP.toLocaleString()} products
        </span>
        {activeFilterLabel && (
          <span className="font-medium text-on-surface-muted">
            Filter: {activeFilterLabel} ({filtered.length})
          </span>
        )}
      </div>

      <div className="split-list-detail" data-split-workspace="">
        <div className="split-list-pane min-w-0">
          {filtered.length === 0 ? (
            <div className="flex flex-1 flex-col justify-center py-6 min-h-[360px]">
              {debouncedQuery ? (
                <NoResultsState
                  query={debouncedQuery}
                  entityLabel="products"
                  action={
                    canEditProducts
                      ? scannedBarcode
                        ? isSplitView
                          ? {
                              label: "Create product with barcode",
                              onClick: () => openInlineNew({ barcode: scannedBarcode }),
                            }
                          : {
                              label: "Create product with barcode",
                              href: `/products/new?barcode=${encodeURIComponent(scannedBarcode)}`,
                            }
                        : isSplitView
                          ? {
                              label: "Create product",
                              onClick: () => openInlineNew({ name: debouncedQuery }),
                            }
                          : {
                              label: "Create product",
                              href: `/products/new?name=${encodeURIComponent(debouncedQuery)}`,
                            }
                      : undefined
                  }
                  onClear={() => {
                    setQuery("");
                    setScannedBarcode(null);
                    setSearchActive(false);
                    window.dispatchEvent(new CustomEvent("products-search-display", { detail: "" }));
                  }}
                />
              ) : (
                <EmptyState
                  scene="shelf"
                  title={
                    filter === "low-stock"
                      ? "Nothing is low on stock"
                      : filter === "expiring"
                        ? "Nothing expiring soon"
                        : filter === "archived"
                          ? "No archived products"
                        : "Add your first product"
                  }
                  description={
                    filter === "low-stock"
                      ? "Every product is above the low-stock threshold right now."
                      : filter === "expiring"
                        ? "Nothing is expired or due to expire in the next 7 days."
                        : filter === "archived"
                          ? "Archived products remain in history and can be restored here."
                        : "Your branch is set up and ready. Add products to start tracking inventory and ringing up sales."
                  }
                  action={
                    filter !== "all"
                      ? { label: "Show all products", onClick: () => setFilter("all") }
                      : canEditProducts
                      ? isSplitView
                        ? {
                          label: "Add product",
                          onClick: () => openInlineNew(),
                        }
                        : {
                          label: "Add product",
                          href: "/products/new",
                        }
                      : undefined
                  }
                />
              )}
            </div>
          ) : (
            <ul className="divide-y divide-outline-variant/30 rounded-[var(--radius-card)] bg-surface-container-low overflow-hidden">
              {filtered.slice(0, visibleLimit).map((product) => (
                <li
                  key={product.id}
                  className={`contain-list-item transition-colors hover:bg-surface-container-high/40 ${(selectedProductId ?? filtered[0]?.id) === product.id ? "lg:bg-surface-container-high/55" : ""}`}
                >
                {deleteMode ? (
                  <button
                    type="button"
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest("input")) return;
                      toggleSelect(product.id);
                    }}
                    className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-all ${selectedIds.has(product.id)
                        ? "bg-surface-container-high text-on-surface"
                        : ""
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.has(product.id)}
                      onChange={() => toggleSelect(product.id)}
                      onClick={(event) => event.stopPropagation()}
                      className="h-5 w-5 shrink-0 accent-[var(--color-brand-accent)]"
                      aria-label={`Select ${product.name}`}
                    />
                    <ProductImagePlaceholder name={product.name} productId={product.id} imageUrl={product.imageUrl} imagePending={product.imagePending} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[length:var(--font-size-body-lg)] font-medium text-on-surface">{product.name}</p>
                      <p className="truncate text-[length:var(--font-size-caption)] text-on-surface-muted">
                        {filter === "expiring" && product.expiryDate ? `Expires ${product.expiryDate}` : product.sku}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-number text-[length:var(--font-size-body)] font-medium tabular-nums text-on-surface">
                        {formatCurrency(product.sellPrice)}
                      </p>
                      <p
                        className={`font-number text-[length:var(--font-size-caption)] tabular-nums ${stockToneFor(product)}`}
                      >
                        {stockTextFor(product)}
                      </p>
                    </div>
                  </button>
                ) : (
                  <div
                    onPointerDown={() => startLongPress(product.id)}
                    onPointerUp={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onPointerLeave={cancelLongPress}
                    title="Long press to select for archive"
                    className="flex items-center justify-between gap-2 px-3 py-3 transition-colors"
                  >
                    <ProductImagePlaceholder name={product.name} productId={product.id} imageUrl={product.imageUrl} imagePending={product.imagePending} />
                    <RippleLink
                      href={`/products/${product.id}`}
                      onClick={(event) => {
                        suppressLongPressNavigation(event);
                        if (event.defaultPrevented) return;
                        if (typeof window !== "undefined" && window.innerWidth >= 840 && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
                          event.preventDefault();
                          setSelectedProductId(product.id);
                          setSideMode("view");
                          updateWorkspaceQuery(product.id, "view");
                        }
                      }}
                      className="min-w-0 flex-1 flex flex-col gap-0.5 text-left"
                    >
                      <p className="truncate text-[length:var(--font-size-body)] font-medium text-on-surface">{product.name}</p>
                      <p className="truncate text-[length:var(--font-size-caption)] text-on-surface-muted">
                        <span className={stockToneFor(product)}>{stockTextFor(product)}</span>
                        {isOwner && product.costPrice > 0 && <span> · Cost {formatCurrency(product.costPrice)}</span>}
                      </p>
                    </RippleLink>

                    <p className="shrink-0 font-number text-sm font-semibold tabular-nums text-on-surface">{formatCurrency(product.sellPrice)}</p>
                    <RippleButton type="button" onPointerDown={(e) => { e.stopPropagation(); cancelLongPress(); }} onClick={() => setActionProduct(product)} aria-label={`Actions for ${product.name}`} className="flex size-12 shrink-0 items-center justify-center rounded-full text-on-surface-muted hover:bg-surface-container-high">
                      <MoreVertical size={20} aria-hidden />
                    </RippleButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
            )}
          {filtered.length > visibleLimit && (
            <div ref={loadMoreRef} className="py-4 text-center text-sm text-on-surface-muted">
              Loading more...
            </div>
          )}
          </div>

          {/* Tablet/desktop persistent product detail / inline editor / inline creator */}
          {isSplitView && (() => {
            const activeProduct = filtered.find((p) => p.id === selectedProductId)
              ?? result.products.find((p) => p.id === selectedProductId)
              ?? filtered[0]
              ?? null;
            return (
              <aside aria-label="Selected product details" className="split-detail-pane gap-4 rounded-[var(--radius-focus-block)] bg-surface-container-low p-5 shadow-elevation-1">
                <ProductSidePanel
                  mode={sideMode}
                  activeProduct={activeProduct}
                  stockText={activeProduct ? stockTextFor(activeProduct) : ""}
                  stockToneClass={activeProduct ? stockToneFor(activeProduct) : ""}
                  categoryName={activeProduct?.categoryId ? categoryMap.get(activeProduct.categoryId) : undefined}
                  user={user}
                  canEditProducts={canEditProducts}
                  isOwner={isOwner}
                  prefillName={sidePrefill.name}
                  prefillBarcode={sidePrefill.barcode}
                  onModeChange={(nextMode) => {
                    setSideMode(nextMode);
                    updateWorkspaceQuery(activeProduct?.id ?? selectedProductId, nextMode);
                  }}
                  onCreated={(newId) => {
                    setSelectedProductId(newId);
                    setSideMode("view");
                    updateWorkspaceQuery(newId, "view");
                  }}
                  onDeleted={() => {
                    setSelectedProductId(null);
                    setSideMode("view");
                    updateWorkspaceQuery(null, "view");
                  }}
                />
              </aside>
            );
          })()}
        </div>

      {canViewProducts &&
        !(isSplitView && sideMode !== "view") &&
        !deleteMode &&
        !scanning &&
        !menuOpen &&
        !scanModeOpen &&
        !receiptCaptureOpen &&
        !importModalOpen &&
        !actionProduct &&
        !showBulkConfirm &&
        !isKeyboardVisible &&
        !isSearchActive && (
          <ExpandableActionMenu
            id="product-actions-speed-dial"
            label="Product actions"
            autoHideOnScroll
            actions={[
              ...(canEditProducts && result.products.length < PRODUCT_CAP
                ? [
                    isSplitView
                      ? { label: "Add product", icon: Plus, onSelect: () => openInlineNew() }
                      : { label: "Add product", icon: Plus, href: "/products/new" },
                  ]
                : []),
              ...(canViewProducts ? [{ label: "Scan", icon: Camera, onSelect: () => {
                if (hasCapability(user, "RECEIVE_STOCK")) setScanModeOpen(true);
                else setScanning(true);
              } }] : []),
              ...(canEditProducts && result.products.length < PRODUCT_CAP ? [{ label: "Import products", icon: Upload, onSelect: () => setImportModalOpen(true) }] : []),
              ...(hasCapability(user, "RECEIVE_STOCK") ? [{ label: "Restocks", icon: Truck, href: "/purchases" }] : []),
            ]}
          />
        )}

      {/* Batch archive/restore floating action bar with Select All */}
      {deleteMode && (
        <div className="fixed bottom-[calc(var(--shell-nav-bottom)+var(--shell-safe-bottom)+0.75rem)] left-[calc(var(--shell-nav-start)+var(--shell-safe-left)+0.75rem)] right-[calc(var(--shell-nav-end)+var(--shell-safe-right)+0.75rem)] sm:mx-auto z-40 flex max-w-xl md:max-w-2xl items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 shadow-elevated animate-step-in">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setDeleteMode(false); setSelectedIds(new Set()); }}
              className="flex min-h-[var(--touch-target-min)] items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 text-xs font-medium text-on-surface hover:bg-surface-container transition-colors"
            >
              <X size={16} aria-hidden />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="flex min-h-[var(--touch-target-min)] items-center rounded-[var(--radius-control)] px-2.5 text-xs font-semibold text-brand-accent hover:bg-brand-accent/10 transition-colors"
            >
              {isAllSelected ? "Deselect all" : "Select all"}
            </button>
          </div>

          <span className="text-xs font-number tabular-nums text-on-surface-muted truncate">
            {selectedIds.size} of {filtered.length} selected
          </span>

          <RippleButton
            type="button"
            onClick={handleArchiveSelected}
            disabled={selectedIds.size === 0}
            className={`flex min-h-[var(--touch-target-min)] items-center gap-1.5 rounded-[var(--radius-control)] px-4 text-xs font-semibold disabled:opacity-50 hover:opacity-95 transition-opacity ${
              filter === "archived" ? "bg-brand-accent text-on-brand" : "bg-danger text-on-danger"
            }`}
          >
            {filter === "archived" ? <RotateCcw size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
            <span>{filter === "archived" ? "Restore" : "Archive"}</span>
          </RippleButton>
        </div>
      )}

      <Modal isOpen={Boolean(actionProduct)} onClose={() => setActionProduct(null)} title={actionProduct?.name ?? "Product actions"}>
        {actionProduct && <div className="flex flex-col gap-1">
          {isSplitView ? (
            <RippleButton
              type="button"
              onClick={() => {
                setSelectedProductId(actionProduct.id);
                setSideMode(canEditProducts ? "edit" : "view");
                updateWorkspaceQuery(actionProduct.id, canEditProducts ? "edit" : "view");
                setActionProduct(null);
              }}
              className="flex min-h-14 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-medium hover:bg-surface-container"
            >
              <Pencil size={19} aria-hidden className="text-on-surface-muted" />
              {canEditProducts ? "View or edit product" : "View product"}
            </RippleButton>
          ) : (
            <RippleLink href={`/products/${actionProduct.id}`} className="flex min-h-14 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-medium hover:bg-surface-container"><Pencil size={19} aria-hidden className="text-on-surface-muted" />{canEditProducts ? "View or edit product" : "View product"}</RippleLink>
          )}
          {hasCapability(user, "RECEIVE_STOCK") && <RippleLink href="/purchases/new" className="flex min-h-14 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm font-medium hover:bg-surface-container"><Truck size={19} aria-hidden className="text-on-surface-muted" />Receive stock</RippleLink>}
          {canEditProducts && <RippleButton onClick={() => { setSelectedIds(new Set([actionProduct.id])); setDeleteMode(true); setActionProduct(null); }} className="flex min-h-12 items-center rounded-[var(--radius-control)] px-3 gap-3 text-sm font-medium text-danger hover:bg-danger-container"><Archive size={19} aria-hidden />Select for {actionProduct.archived ? "restore" : "archive"}</RippleButton>}
        </div>}
      </Modal>

      <ConfirmDialog
        isOpen={showBulkConfirm}
        onClose={() => setShowBulkConfirm(false)}
        onConfirm={executeArchiveSelected}
        title={`${filter === "archived" ? "Restore" : "Archive"} ${selectedIds.size} product${selectedIds.size === 1 ? "" : "s"}?`}
        description={
          filter === "archived"
            ? "These products will be returned to inventory and available for sale again."
            : "These products will be hidden from selling and search. Historical sales records and stock movements remain protected."
        }
        confirmLabel={filter === "archived" ? "Restore products" : "Archive products"}
        cancelLabel="Cancel"
        variant={filter === "archived" ? "brand" : "danger"}
      />

      <ImportProductsModal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} />
    </div>
  );
}

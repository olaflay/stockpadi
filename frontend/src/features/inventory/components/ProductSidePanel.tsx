"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Pencil, Plus, ShoppingBag, Truck, X } from "lucide-react";
import { db } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";
import { formatCurrency } from "@/lib/format";
import { hasCapability } from "@/features/auth/authorization";
import type { CurrentUser } from "@/features/auth/use-current-user";
import { LOW_STOCK_THRESHOLD } from "@/features/inventory/product-insights";
import { useEditProductForm } from "@/features/inventory/use-edit-product-form";
import { useNewProductForm } from "@/features/inventory/use-new-product-form";
import { EditProductForm } from "@/features/inventory/components/EditProductForm";
import { NewProductForm } from "@/features/inventory/components/NewProductForm";
import { ProductImagePlaceholder } from "@/components/ui/ProductImagePlaceholder";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Product } from "@/types/product";

export type ProductPanelMode = "view" | "edit" | "new";

const MOVEMENT_LABELS: Record<string, string> = {
  sale: "Sale",
  sale_void: "Sale voided",
  purchase_receipt: "Restocked",
  adjustment: "Adjustment",
  initial_stock: "Initial stock",
};

interface InlineProductEditorProps {
  productId: string;
  onCancel: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

function InlineProductEditor({ productId, onCancel, onSaved, onDeleted }: InlineProductEditorProps) {
  const {
    categories,
    product,
    totalStock,
    showUnitConversion,
    toggleShowUnitConversion,
    categoryId,
    setCategoryId,
    categoryInputName,
    setCategoryInputName,
    register,
    errors,
    isSubmitting,
    control,
    expiryTracking,
    unitLabel,
    altUnitLabel,
    branches,
    stockInput,
    setStockInput,
    stockBranchId,
    setStockBranchId,
    onSubmit,
    handleDelete,
    setValue,
    watch,
    productImageFile,
    setProductImageFile,
    imageRemoved,
    removeProductImage,
  } = useEditProductForm(productId, { onSaved, onDeleted });

  if (!product) {
    return <Skeleton className="h-48" />;
  }

  const effectiveThreshold = product.lowStockThreshold ?? LOW_STOCK_THRESHOLD;
  const isLowStock = totalStock !== undefined && totalStock < effectiveThreshold;
  const stockValueClass = isLowStock ? "text-stock-alert" : "text-on-surface";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-outline-variant/40 pb-3">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container px-3 text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors"
        >
          <ArrowLeft size={15} aria-hidden />
          <span>Back</span>
        </button>
        <h2 className="truncate text-base font-bold text-on-surface">Edit {product.name}</h2>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close editor"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-muted hover:bg-surface-container-high"
        >
          <X size={18} aria-hidden />
        </button>
      </div>

      <EditProductForm
        inlineActions
        onCancel={onCancel}
        totalStock={totalStock}
        stockValueClass={stockValueClass}
        stockInput={stockInput}
        onStockInputChange={setStockInput}
        branches={branches}
        stockBranchId={stockBranchId}
        onStockBranchChange={setStockBranchId}
        onSubmit={onSubmit}
        register={register}
        setValue={setValue}
        errors={errors}
        control={control}
        categories={categories}
        categoryId={categoryId}
        categoryInputName={categoryInputName}
        onCategorySelect={(newId, name) => {
          setCategoryId(newId);
          setCategoryInputName(name);
        }}
        showUnitConversion={showUnitConversion}
        onToggleUnitConversion={toggleShowUnitConversion}
        unitLabel={unitLabel}
        altUnitLabel={altUnitLabel}
        expiryTracking={expiryTracking}
        isSubmitting={isSubmitting}
        onDelete={() => handleDelete(product)}
        watch={watch}
        productId={productId}
        currentImageUrl={product.imageUrl}
        productImageFile={productImageFile}
        onProductImageSelect={setProductImageFile}
        imageRemoved={imageRemoved}
        onRemoveProductImage={removeProductImage}
      />
    </div>
  );
}

interface InlineNewProductCreatorProps {
  prefillName?: string;
  prefillBarcode?: string;
  onCancel: () => void;
  onCreated: (productId: string) => void;
}

function InlineNewProductCreator({ prefillName, prefillBarcode, onCancel, onCreated }: InlineNewProductCreatorProps) {
  const {
    categories,
    branches,
    initialStock,
    setInitialStock,
    initialStockError,
    initialStockBranchId,
    setInitialStockBranchId,
    initialStockBranchError,
    onNameChange,
    onSkuChange,
    categoryId,
    setCategoryId,
    categoryInputName,
    setCategoryInputName,
    showUnitConversion,
    setShowUnitConversion,
    register,
    errors,
    isSubmitting,
    control,
    expiryTracking,
    unitLabel,
    altUnitLabel,
    hasInitialStock,
    onSubmit,
    onSaveAndAddAnother,
    lastAddedProduct,
    clearLastAddedProduct,
    setValue,
    watch,
    productImageFile,
    setProductImageFile,
  } = useNewProductForm({ prefillName, prefillBarcode, onCreated });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-outline-variant/40 pb-3">
        <h2 className="text-base font-bold text-on-surface">Add product</h2>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel adding product"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-muted hover:bg-surface-container-high"
        >
          <X size={18} aria-hidden />
        </button>
      </div>

      <NewProductForm
        inlineActions
        onCancel={onCancel}
        onSubmit={onSubmit}
        onSaveAndAddAnother={onSaveAndAddAnother}
        lastAddedProduct={lastAddedProduct}
        onDismissLastAddedProduct={clearLastAddedProduct}
        register={register}
        setValue={setValue}
        watch={watch}
        productImageFile={productImageFile}
        onProductImageSelect={setProductImageFile}
        errors={errors}
        control={control}
        categories={categories}
        categoryId={categoryId}
        categoryInputName={categoryInputName}
        onCategorySelect={(id, name) => {
          setCategoryId(id);
          setCategoryInputName(name);
        }}
        showUnitConversion={showUnitConversion}
        onToggleUnitConversion={() => setShowUnitConversion((v) => !v)}
        unitLabel={unitLabel}
        altUnitLabel={altUnitLabel}
        expiryTracking={expiryTracking}
        isSubmitting={isSubmitting}
        initialStock={initialStock}
        onInitialStockChange={setInitialStock}
        initialStockError={initialStockError}
        hasInitialStock={hasInitialStock}
        branches={branches}
        initialStockBranchId={initialStockBranchId}
        initialStockBranchError={initialStockBranchError}
        onInitialStockBranchChange={setInitialStockBranchId}
        onNameChange={onNameChange}
        onSkuChange={onSkuChange}
      />
    </div>
  );
}

interface ProductSidePanelProps {
  mode: ProductPanelMode;
  activeProduct: Product | null;
  stockText: string;
  stockToneClass: string;
  categoryName?: string;
  user: CurrentUser;
  canEditProducts: boolean;
  isOwner: boolean;
  prefillName?: string;
  prefillBarcode?: string;
  onModeChange: (mode: ProductPanelMode) => void;
  onCreated: (productId: string) => void;
  onDeleted: () => void;
}

/** Persistent right-hand Product workspace on tablet/desktop split view (view, inline edit, inline create). */
export function ProductSidePanel({
  mode,
  activeProduct,
  stockText,
  stockToneClass,
  categoryName,
  user,
  canEditProducts,
  isOwner,
  prefillName,
  prefillBarcode,
  onModeChange,
  onCreated,
  onDeleted,
}: ProductSidePanelProps) {
  const canViewMovements = hasCapability(user, "VIEW_STOCK_MOVEMENTS");
  const stockData = useLiveQuery(async () => {
    if (!activeProduct || mode !== "view" || !canViewMovements) return null;
    const [movements, branches] = await Promise.all([
      tenantArray(db.stockMovements.where("productId").equals(activeProduct.id)),
      tenantArray(db.branches),
    ]);
    movements.sort((a, b) => b.createdAtLocal.localeCompare(a.createdAtLocal));
    return { movements: movements.slice(0, 15), branches };
  }, [activeProduct?.id, mode, canViewMovements]);

  if (mode === "new" && canEditProducts) {
    return (
      <InlineNewProductCreator
        key={`new-${prefillName ?? ""}-${prefillBarcode ?? ""}`}
        prefillName={prefillName}
        prefillBarcode={prefillBarcode}
        onCancel={() => onModeChange("view")}
        onCreated={onCreated}
      />
    );
  }

  if (mode === "edit" && activeProduct && canEditProducts) {
    return (
      <InlineProductEditor
        key={activeProduct.id}
        productId={activeProduct.id}
        onCancel={() => onModeChange("view")}
        onSaved={() => onModeChange("view")}
        onDeleted={onDeleted}
      />
    );
  }

  if (!activeProduct) {
    return (
      <div className="my-auto flex flex-col items-center justify-center py-12 text-center">
        <p className="text-sm font-medium text-on-surface-muted">Select a product to view details</p>
        {canEditProducts && (
          <button
            type="button"
            onClick={() => onModeChange("new")}
            className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast hover:brightness-105"
          >
            <Plus size={15} aria-hidden />
            <span>Add product</span>
          </button>
        )}
      </div>
    );
  }

  const profit = activeProduct.sellPrice - activeProduct.costPrice;
  const margin = activeProduct.sellPrice > 0 ? Math.round((profit / activeProduct.sellPrice) * 100) : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3.5 border-b border-outline-variant/40 pb-4">
        <ProductImagePlaceholder
          name={activeProduct.name}
          productId={activeProduct.id}
          imageUrl={activeProduct.imageUrl}
          imagePending={activeProduct.imagePending}
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold text-on-surface">{activeProduct.name}</h2>
          <p className="text-xs text-on-surface-muted">
            {categoryName ? `${categoryName} · ` : ""}SKU: {activeProduct.sku || "None"}
            {activeProduct.barcode ? ` · Barcode: ${activeProduct.barcode}` : ""}
          </p>
          <p className={`mt-1 text-xs font-semibold ${stockToneClass}`}>
            {stockText}
          </p>
        </div>
      </div>

      {/* Primary actions right at the top of the detail panel for fast editing */}
      <div className="flex flex-wrap gap-2">
        {canEditProducts && (
          <button
            type="button"
            onClick={() => onModeChange("edit")}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast hover:brightness-105 transition-all"
          >
            <Pencil size={15} aria-hidden />
            <span>Edit</span>
          </button>
        )}
        {hasCapability(user, "RECEIVE_STOCK") && (
          <Link
            href={`/purchases/new?product=${encodeURIComponent(activeProduct.id)}`}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-surface-container px-4 text-sm font-semibold text-on-surface hover:bg-surface-container-high"
          >
            <Truck size={15} aria-hidden />
            <span>Restock</span>
          </Link>
        )}
        {hasCapability(user, "POS_SELL") && (
          <Link
            href={`/pos?add=${encodeURIComponent(activeProduct.id)}`}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-secondary-container px-4 text-sm font-semibold text-on-secondary-container hover:brightness-95"
          >
            <ShoppingBag size={15} aria-hidden />
            <span>Sell</span>
          </Link>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-surface-container p-3">
          <dt className="text-xs text-on-surface-muted">Selling price</dt>
          <dd className="mt-0.5 font-number text-lg font-bold tabular-nums text-on-surface">
            {formatCurrency(activeProduct.sellPrice)}
          </dd>
        </div>
        {isOwner && (
          <div className="rounded-xl bg-surface-container p-3">
            <dt className="text-xs text-on-surface-muted">Cost price</dt>
            <dd className="mt-0.5 font-number text-lg font-bold tabular-nums text-on-surface">
              {formatCurrency(activeProduct.costPrice)}
            </dd>
            {activeProduct.sellPrice > 0 && (
              <dd className="mt-0.5 text-[11px] font-medium text-success">
                +{formatCurrency(profit)} ({margin}%)
              </dd>
            )}
          </div>
        )}
        <div className="rounded-xl bg-surface-container p-3">
          <dt className="text-xs text-on-surface-muted">Unit</dt>
          <dd className="mt-0.5 font-medium text-on-surface">{activeProduct.unitLabel || "unit"}</dd>
        </div>
        <div className="rounded-xl bg-surface-container p-3">
          <dt className="text-xs text-on-surface-muted">Low-stock alert</dt>
          <dd className="mt-0.5 font-number font-medium text-on-surface">
            {activeProduct.lowStockThreshold ?? LOW_STOCK_THRESHOLD} {activeProduct.unitLabel || "unit"}
          </dd>
        </div>
        {activeProduct.expiryDate && (
          <div className="col-span-2 rounded-xl bg-surface-container p-3">
            <dt className="text-xs text-on-surface-muted">Expiry date</dt>
            <dd className="mt-0.5 font-medium text-on-surface">{activeProduct.expiryDate}</dd>
          </div>
        )}
      </dl>

      {canViewMovements && (
        <section className="border-t border-outline-variant/30 pt-3">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
            Recent stock history
          </h3>
          {stockData == null ? (
            <Skeleton className="h-20" />
          ) : stockData.movements.length === 0 ? (
            <p className="text-xs text-on-surface-muted">No stock movements recorded yet.</p>
          ) : (
            <ul className="divide-y divide-outline-variant/30 overflow-hidden rounded-[var(--radius-card)] bg-surface">
              {stockData.movements.map((m) => {
                const branch = stockData.branches.find((b) => b.id === m.branchId);
                const isPositive = m.quantityDelta > 0;
                return (
                  <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-on-surface">{MOVEMENT_LABELS[m.source] ?? m.source}</p>
                      <p className="truncate text-on-surface-muted">
                        {new Date(m.createdAtLocal).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                        {branch ? ` · ${branch.name}` : ""}
                      </p>
                    </div>
                    <span className={`shrink-0 font-number font-semibold tabular-nums ${isPositive ? "text-success" : "text-danger"}`}>
                      {isPositive ? "+" : ""}{m.quantityDelta}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

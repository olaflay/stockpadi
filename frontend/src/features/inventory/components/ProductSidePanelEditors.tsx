"use client";

import { ArrowLeft, X } from "lucide-react";
import { LOW_STOCK_THRESHOLD } from "@/features/inventory/product-insights";
import { useEditProductForm } from "@/features/inventory/use-edit-product-form";
import { useNewProductForm } from "@/features/inventory/use-new-product-form";
import { EditProductForm } from "@/features/inventory/components/EditProductForm";
import { NewProductForm } from "@/features/inventory/components/NewProductForm";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export interface InlineProductEditorProps {
  productId: string;
  onCancel: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

export function InlineProductEditor({ productId, onCancel, onSaved, onDeleted }: InlineProductEditorProps) {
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
    return <FormDetailSkeleton fieldGroups={3} twoColumnPair />;
  }

  const effectiveThreshold = product.lowStockThreshold ?? LOW_STOCK_THRESHOLD;
  const isLowStock = totalStock !== undefined && totalStock < effectiveThreshold;
  const stockValueClass = isLowStock ? "text-stock-alert" : "text-on-surface";

  return (
    <div className="flex min-h-full flex-col gap-4">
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

export interface InlineNewProductCreatorProps {
  prefillName?: string;
  prefillBarcode?: string;
  onCancel: () => void;
  onCreated: (productId: string) => void;
}

export function InlineNewProductCreator({ prefillName, prefillBarcode, onCancel, onCreated }: InlineNewProductCreatorProps) {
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
    <div className="flex min-h-full flex-col gap-4">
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

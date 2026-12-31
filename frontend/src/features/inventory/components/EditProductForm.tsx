import { useState, type BaseSyntheticEvent } from "react";
import type { Control, FieldErrors, UseFormRegister, UseFormSetValue, UseFormWatch } from "react-hook-form";
import { BottomActionBar } from "@/components/ui/BottomPortal";
import { RippleButton } from "@/components/ui/Ripple";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { LOW_STOCK_THRESHOLD } from "@/features/inventory/product-insights";
import {
  ProductCoreFields,
  ProductStockAlertField,
  ProductUnitConversionFields,
  ProductExpiryFields,
} from "@/features/inventory/components/ProductFormFields";
import type { CategoryOption } from "@/components/ui/CategoryAutocomplete";
import type { ProductFormInput, ProductFormValues } from "@/features/inventory/product-schema";
import { TextInput } from "@/components/ui/TextInput";
import { SelectInput } from "@/components/ui/SelectInput";
import type { LocalBranch } from "@/lib/db";
import { ProductImageField } from "@/features/inventory/components/ProductImageField";

export function EditProductForm({
  totalStock,
  stockValueClass,
  stockInput,
  onStockInputChange,
  branches,
  stockBranchId,
  onStockBranchChange,
  onSubmit,
  register,
  setValue,
  errors,
  control,
  categories,
  categoryId,
  categoryInputName,
  onCategorySelect,
  showUnitConversion,
  onToggleUnitConversion,
  unitLabel,
  altUnitLabel,
  expiryTracking,
  isSubmitting,
  onDelete,
  watch,
  productImageFile,
  onProductImageSelect,
  imageRemoved,
  onRemoveProductImage,
  productId,
  currentImageUrl,
  inlineActions = false,
  onCancel,
}: {
  totalStock: number | undefined;
  stockValueClass: string;
  stockInput?: string;
  onStockInputChange?: (value: string) => void;
  branches?: LocalBranch[];
  stockBranchId?: string | null;
  onStockBranchChange?: (id: string | null) => void;
  onSubmit: (event?: BaseSyntheticEvent) => Promise<void>;
  register: UseFormRegister<ProductFormInput>;
  setValue: UseFormSetValue<ProductFormInput>;
  errors: FieldErrors<ProductFormInput>;
  control: Control<ProductFormInput, unknown, ProductFormValues>;
  categories: CategoryOption[] | undefined;
  categoryId: string;
  categoryInputName: string;
  onCategorySelect: (id: string, name: string) => void;
  showUnitConversion: boolean;
  onToggleUnitConversion: () => void;
  unitLabel: string;
  altUnitLabel: string;
  expiryTracking: ProductFormInput["expiryTracking"];
  isSubmitting: boolean;
  onDelete: () => Promise<void> | void;
  watch?: UseFormWatch<ProductFormInput>;
  productImageFile: File | null;
  onProductImageSelect: (file: File) => void;
  imageRemoved: boolean;
  onRemoveProductImage: () => void;
  productId: string;
  currentImageUrl: string | null | undefined;
  inlineActions?: boolean;
  onCancel?: () => void;
}) {
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleConfirmDelete() {
    setIsDeleting(true);
    try {
      await onDelete();
    } finally {
      setIsDeleting(false);
      setIsDeleteModalOpen(false);
    }
  }

  const actionBarContent = (
    <div data-testid="product-form-actions" className={inlineActions ? "flex items-center gap-2.5 w-full" : "flex flex-col gap-1.5 max-w-xl md:max-w-2xl mx-auto w-full"}>
      <div className="flex items-center gap-2.5 w-full">
        {inlineActions && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] shrink-0 rounded-[var(--radius-control)] bg-surface-container px-4 text-sm font-semibold text-on-surface hover:bg-surface-container-high transition-colors"
          >
            Cancel
          </button>
        )}
        <RippleButton
          type="button"
          onClick={() => {
            const form = document.getElementById("edit-product-form") as HTMLFormElement;
            if (form) form.requestSubmit();
          }}
          disabled={isSubmitting}
          className="min-h-[44px] flex-1 w-full rounded-[var(--radius-control)] bg-brand-accent px-5 text-[length:var(--font-size-body)] font-semibold text-brand-accent-contrast disabled:opacity-50 hover:opacity-95 transition-opacity"
        >
          {isSubmitting ? "Saving…" : "Save changes"}
        </RippleButton>
      </div>
      {!inlineActions && (() => {
        const sellNum = parseFloat(String(watch?.("sellPrice") ?? 0));
        const costNum = parseFloat(String(watch?.("costPrice") ?? 0));
        if (sellNum > 0 && costNum >= 0) {
          const profit = sellNum - costNum;
          const margin = Math.round((profit / sellNum) * 100);
          return (
            <div className="flex items-center justify-between text-xs px-1 pt-0.5 text-on-surface-muted">
              <span>Profit per unit: <strong className={profit >= 0 ? "text-success" : "text-danger"}>₦{profit.toLocaleString("en-NG")}</strong></span>
              <span>Margin: <strong className={profit >= 0 ? "text-success" : "text-danger"}>{margin}%</strong></span>
            </div>
          );
        }
        return null;
      })()}
    </div>
  );

  return (
    <div className={inlineActions ? "flex flex-1 flex-col" : "flex flex-col pb-2"}>
      <div className="mb-3 rounded-[var(--radius-card)] bg-surface-container p-4">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div>
            <p className="text-[length:var(--font-size-label)] font-medium text-on-surface">Current stock</p>
            <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
              Edit the number directly to adjust on-shelf quantity.
            </p>
          </div>
          <p className={`font-number text-[length:var(--font-size-title)] font-semibold tabular-nums ${stockValueClass}`}>{totalStock ?? "…"}</p>
        </div>

        {onStockInputChange && (
          <div className="pt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                Branch stock count ({unitLabel})
              </span>
              <TextInput
                type="number"
                min="0"
                inputMode="numeric"
                value={stockInput ?? ""}
                onChange={(e) => onStockInputChange(e.target.value)}
              />
            </label>

            {branches && branches.length > 1 && onStockBranchChange && (
              <label className="flex flex-col gap-1">
                <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">Branch to adjust:</span>
                <SelectInput
                  value={stockBranchId ?? ""}
                  onChange={(e) => onStockBranchChange(e.target.value || null)}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </SelectInput>
              </label>
            )}
          </div>
        )}
      </div>

      <form id="edit-product-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <ProductImageField name={watch?.("name") || "Product"} productId={imageRemoved ? undefined : productId} imageUrl={imageRemoved ? null : currentImageUrl} selectedFile={productImageFile} onSelect={onProductImageSelect} onRemove={onRemoveProductImage} />
        <ProductCoreFields
          register={register}
          setValue={setValue}
          errors={errors}
          categories={categories}
          categoryId={categoryId}
          categoryInputName={categoryInputName}
          onCategorySelect={onCategorySelect}
          watch={watch}
        />

        <ProductStockAlertField register={register} errors={errors} placeholder={`Default: ${LOW_STOCK_THRESHOLD}`} />

        <ProductUnitConversionFields
          register={register}
          errors={errors}
          showUnitConversion={showUnitConversion}
          onToggleUnitConversion={onToggleUnitConversion}
          unitLabel={unitLabel}
          altUnitLabel={altUnitLabel}
        />

        <ProductExpiryFields
          register={register}
          errors={errors}
          control={control}
          expiryTracking={expiryTracking}
          autoFocusExpiryDate={false}
        />

        <div className="mt-4">
          <button
            type="button"
            onClick={() => setIsDeleteModalOpen(true)}
            className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] border border-danger/30 bg-surface px-5 py-2.5 text-[length:var(--font-size-body)] font-medium text-danger hover:bg-danger/5 transition-all"
          >
            Archive product
          </button>
        </div>
      </form>

      {/* Confirmation Warning Modal */}
      <ConfirmDialog
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        isBusy={isDeleting}
        title="Archive product?"
        description="This product will be hidden from selling and search. Historical sales and inventory records remain protected."
        confirmLabel="Archive product"
        cancelLabel="Cancel"
        variant="danger"
      />

      {inlineActions ? (
        <div
          data-sticky-inline-actions=""
          className="sticky bottom-0 z-10 -mx-5 mt-auto border-t border-outline-variant/25 bg-surface-container-low px-5 py-3"
        >
          {actionBarContent}
        </div>
      ) : (
        <BottomActionBar testId="product-form-actions">{actionBarContent}</BottomActionBar>
      )}
    </div>
  );
}

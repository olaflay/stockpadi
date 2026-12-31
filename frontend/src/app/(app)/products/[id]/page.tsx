"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CatalogListSkeleton, FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { hasCapability } from "@/features/auth/authorization";
import { LOW_STOCK_THRESHOLD } from "@/features/inventory/product-insights";
import { useEditProductForm } from "@/features/inventory/use-edit-product-form";
import { ProductReadOnlyDetails } from "@/features/inventory/components/ProductReadOnlyDetails";
import { EditProductForm } from "@/features/inventory/components/EditProductForm";
import type { Product } from "@/types/product";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function EditProductPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const isSplitView = useMediaQuery("(min-width: 840px)");

  useEffect(() => {
    if (isSplitView) {
      router.replace(`/products?selected=${encodeURIComponent(id)}&panel=edit`);
    }
  }, [id, isSplitView, router]);
  const {
    user,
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
  } = useEditProductForm(id);

  const canViewProducts = hasCapability(user, "VIEW_PRODUCTS");
  const canEdit = hasCapability(user, "MANAGE_PRODUCTS");
  const canViewMovements = hasCapability(user, "VIEW_STOCK_MOVEMENTS");

  const stockData = useLiveQuery(async () => {
    const [movements, branches] = await Promise.all([
      tenantArray(db.stockMovements.where("productId").equals(id)),
      tenantArray(db.branches),
    ]);
    movements.sort((a, b) => b.createdAtLocal.localeCompare(a.createdAtLocal));
    return { movements: movements.slice(0, 30), branches };
  }, [id]);

  if (product === undefined) {
    return (
      <>
        <ScreenHeader title="Product" backHref="/products" />
        <FormDetailSkeleton fieldGroups={4} twoColumnPair />
      </>
    );
  }

  if (product === null) {
    return (
      <div>
        <ScreenHeader title="Product" backHref="/products" />
        <p className="text-[length:var(--font-size-body)] text-on-surface-muted">Product not found.</p>
      </div>
    );
  }

  if (!canViewProducts) {
    return <PermissionDenied requiredCapabilities={["VIEW_PRODUCTS"]} />;
  }

  const prod = product as Product;
  const effectiveThreshold = prod.lowStockThreshold ?? LOW_STOCK_THRESHOLD;
  const isLowStock = totalStock !== undefined && totalStock < effectiveThreshold;
  const stockValueClass = isLowStock ? "text-stock-alert" : "text-on-surface";

  const MOVEMENT_LABELS: Record<string, string> = {
    sale: "Sale",
    sale_void: "Sale Voided",
    purchase_receipt: "Restocked",
    adjustment: "Adjustment",
    initial_stock: "Initial Stock",
  };

  const renderStockMovements = () => {
    if (!stockData) return <div className="mt-6"><CatalogListSkeleton rows={3} leading="none" /></div>;
    const { movements, branches } = stockData;

    return (
      <section className="mt-8 border-t border-outline-variant/30 pt-6 pb-20">
        <h2 className="mb-4 text-[length:var(--font-size-label)] font-medium text-on-surface-muted">
          Recent stock history (last 30)
        </h2>
        {movements.length === 0 ? (
          <p className="text-[length:var(--font-size-body)] text-on-surface-muted">No stock movements recorded yet.</p>
        ) : (
          <div className="flex flex-col divide-y divide-outline-variant/30 overflow-hidden rounded-[var(--radius-card)] bg-surface-container-low">
            {movements.map((m) => {
              const branch = branches.find((b) => b.id === m.branchId);
              const isPositive = m.quantityDelta > 0;
              const formattedDelta = `${isPositive ? "+" : ""}${m.quantityDelta} ${prod.unitLabel ?? "piece"}`;

              return (
                <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[length:var(--font-size-body)] font-medium text-on-surface">
                      {MOVEMENT_LABELS[m.source] ?? m.source}
                    </p>
                    <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                      {new Date(m.createdAtLocal).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                      {branch && ` · ${branch.name}`}
                    </p>
                  </div>
                  <p className={`shrink-0 font-number text-[length:var(--font-size-body)] font-medium tabular-nums ${isPositive ? "text-success" : "text-danger"}`}>
                    {formattedDelta}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-6 pb-8">
        <ScreenHeader title={prod.name} backHref="/products" />
        <ProductReadOnlyDetails product={prod} totalStock={totalStock} stockValueClass={stockValueClass} />
        {canViewMovements && renderStockMovements()}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <ScreenHeader title="Edit Product" backHref="/products" />
      <EditProductForm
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
        onDelete={() => handleDelete(prod)}
        watch={watch}
        productId={id}
        currentImageUrl={product.imageUrl}
        productImageFile={productImageFile}
        onProductImageSelect={setProductImageFile}
        imageRemoved={imageRemoved}
        onRemoveProductImage={removeProductImage}
      />
      {canViewMovements && renderStockMovements()}
    </div>
  );
}

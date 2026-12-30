import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLiveQuery } from "dexie-react-hooks";
import { useToast } from "@/components/ui/Toast";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { db } from "@/lib/db";
import { tenantArray, tenantGet } from "@/lib/local-tenant";
import { markCategoryUsed } from "@/lib/last-used-category";
import type { Product } from "@/types/product";
import type { StockMovement } from "@/types/stock-movement";
import { productFormSchema, type ProductFormInput, type ProductFormValues } from "@/features/inventory/product-schema";
import { writeProductEditOffline } from "@/features/inventory/product-offline-write";
import { findProductReferenceConflict } from "@/features/inventory/product-references";
import { writeStockAdjustment } from "@/features/inventory/write-stock-adjustment";
import { resolveDefaultBranch } from "@/features/branches/resolve-default-branch";
import { getLocalBusinessId } from "@/lib/local-tenant";
import { uploadProductImage } from "@/features/inventory/product-image-upload";

/**
 * All state and write-path logic for the Edit Product screen: loading the
 * product/categories/current-stock, seeding the form once the product
 * arrives, and the save/delete mutations. The route stays a thin composer
 * over this plus <ProductFormFields>.
 */
export function useEditProductForm(
  id: string,
  options?: { onSaved?: () => void; onDeleted?: () => void }
) {
  const onSaved = options?.onSaved;
  const onDeleted = options?.onDeleted;
  const user = useCurrentUser();
  const router = useRouter();
  const { showToast } = useToast();
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [imageRemoved, setImageRemoved] = useState(false);

  const categories = useLiveQuery(() => tenantArray(db.categories), [], []);
  const branches = useLiveQuery(() => tenantArray(db.branches), [], []);
  const product = useLiveQuery(() => tenantGet<Product>(db.products, id), [id]);
  const movements = useLiveQuery(
    () => tenantArray<StockMovement>(db.stockMovements.where("productId").equals(id)),
    [id],
    undefined
  );

  const [stockInputOverride, setStockInputOverride] = useState<{ branchId: string; value: string }>();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const stockBranchId = selectedBranchId ?? resolveDefaultBranch(branches, user) ?? null;
  const totalStock = movements?.reduce((sum, movement) => sum + movement.quantityDelta, 0);
  const branchStock = stockBranchId ? movements?.reduce(
    (sum, movement) => movement.branchId === stockBranchId ? sum + movement.quantityDelta : sum,
    0
  ) : undefined;

  // Starts open only if this product already uses a second unit, so
  // existing data is never hidden; otherwise stays collapsed like Add
  // Product's simple-by-default form.
  const [showUnitConversionOverride, setShowUnitConversionOverride] = useState<boolean | undefined>(undefined);
  const [categoryIdOverride, setCategoryIdOverride] = useState<string | null>(null);
  const [categoryInputName, setCategoryInputName] = useState("");

  const stockDraft = stockInputOverride?.branchId === stockBranchId ? stockInputOverride : undefined;
  const stockInput = stockDraft?.value ?? (branchStock === undefined ? "" : String(branchStock));
  const showUnitConversion = showUnitConversionOverride ?? Boolean(product?.altUnitLabel);
  const categoryId = categoryIdOverride ?? product?.categoryId ?? "";

  const form = useForm<ProductFormInput, unknown, ProductFormValues>({
    resolver: zodResolver(productFormSchema),
  });
  const { register, handleSubmit, setValue, control, formState } = form;
  const expiryTracking = useWatch({ control, name: "expiryTracking" });
  const unitLabel = useWatch({ control, name: "unitLabel" }) || "piece";
  const altUnitLabel = useWatch({ control, name: "altUnitLabel" }) || "";

  // Load existing values into form when product has loaded
  useEffect(() => {
    if (product) {
      setValue("name", product.name);
      setValue("sku", product.sku);
      setValue("sellPrice", product.sellPrice);
      setValue("costPrice", product.costPrice);
      setValue("barcode", product.barcode || "");
      setValue("expiryTracking", product.expiryTracking);
      setValue("expiryDate", product.expiryDate || "");
      setValue("unitLabel", product.unitLabel || "piece");
      setValue("altUnitLabel", product.altUnitLabel || "");
      if (product.altUnitConversionFactor !== null) setValue("altUnitConversionFactor", product.altUnitConversionFactor);
      if (product.altUnitSellPrice !== null) setValue("altUnitSellPrice", product.altUnitSellPrice);
      if (product.lowStockThreshold !== null) setValue("lowStockThreshold", product.lowStockThreshold);
    }
  }, [product, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    if (!navigator.onLine) { window.dispatchEvent(new Event("online-action-required")); return; }

    const newStockQty = Number(stockInput.trim());
    const stockChanges =
      stockDraft !== undefined &&
      stockInput.trim() !== "" &&
      Number.isFinite(newStockQty) &&
      newStockQty >= 0 &&
      branchStock !== undefined &&
      newStockQty !== branchStock;
    if (stockChanges && !hasCapability(user, "ADJUST_STOCK") && !hasCapability(user, "SUBMIT_STOCK_COUNT")) {
      showToast("Your account cannot change stock quantities.", "danger");
      return;
    }

    let resolvedCategoryId: string | null = categoryId || null;
    let newCategory: { id: string; name: string } | null = null;
    const newCategoryName = categoryInputName.trim();
    if (!resolvedCategoryId && newCategoryName) {
      const existingCategory = categories?.find((category) => category.name.trim().toLocaleLowerCase() === newCategoryName.toLocaleLowerCase());
      if (existingCategory) {
        resolvedCategoryId = existingCategory.id;
      } else {
        resolvedCategoryId = crypto.randomUUID();
        newCategory = { id: resolvedCategoryId, name: newCategoryName };
      }
    }

    const hasAltUnit = Boolean(values.altUnitLabel?.trim());
    const update = {
      sku: values.sku,
      barcode: values.barcode || null,
      name: values.name,
      categoryId: resolvedCategoryId,
      unitLabel: values.unitLabel.trim() || "piece",
      altUnitLabel: hasAltUnit ? values.altUnitLabel!.trim() : null,
      altUnitConversionFactor: hasAltUnit ? (values.altUnitConversionFactor ?? null) : null,
      altUnitSellPrice: hasAltUnit ? (values.altUnitSellPrice ?? null) : null,
      costPrice: values.costPrice,
      sellPrice: values.sellPrice,
      expiryTracking: values.expiryTracking,
      expiryDate: values.expiryTracking === "off" ? null : values.expiryDate || null,
      lowStockThreshold: values.lowStockThreshold ?? null,
      updatedAt: new Date().toISOString(),
    };
    const conflict = await findProductReferenceConflict(update, id);
    if (conflict) {
      showToast(`Another product already uses this ${conflict.field}: "${conflict.value}".`, "danger");
      return;
    }
    // Always written through the single offline-first path (upsert local +
    // outbox in one transaction, idempotent on sync). The earlier direct-POST
    // fast path returned without updating the local store, leaving this
    // device's cached copy stale until a pull that didn't exist; routing every
    // edit through the outbox also gives the last-write-wins merge its version
    // handling. See .agents/rules/offline-sync-and-ledger.md.
    await writeProductEditOffline(id, update, newCategory, user);

    if (productImageFile || imageRemoved) {
      try {
        const businessId = await getLocalBusinessId();
        if (businessId) await uploadProductImage(id, businessId, imageRemoved ? null : productImageFile);
      } catch (error) {
        showToast(`Product saved, but its photo could not be uploaded: ${error instanceof Error ? error.message : "choose the photo again"}`, "warning");
      }
      setProductImageFile(null);
      setImageRemoved(false);
    }

    // If stock quantity was changed on the edit screen, record the ledger adjustment
    if (stockChanges && stockBranchId) {
      await writeStockAdjustment({
        branchId: stockBranchId,
        productId: id,
        countedQuantity: newStockQty,
        reasonCode: "recount",
        note: "Updated from Edit Product",
        createdByUserId: user.id,
        actor: user,
      });
    }

    if (resolvedCategoryId) markCategoryUsed(resolvedCategoryId);
    showToast(`${values.name} updated`, "success");
    if (onSaved) onSaved();
    else router.push("/products");
  });

  async function handleDelete(prod: Product) {
    if (!hasCapability(user, "MANAGE_PRODUCTS")) {
      showToast("Your account cannot archive products.", "danger");
      return;
    }
    await writeProductEditOffline(id, { archived: true }, null, user);
    showToast(`${prod.name} archived`, "success");
    if (onDeleted) onDeleted();
    else router.push("/products");
  }

  return {
    user,
    router,
    categories,
    branches,
    product,
    productImageFile,
    setProductImageFile: (file: File) => { setProductImageFile(file); setImageRemoved(false); },
    imageRemoved,
    removeProductImage: () => { setImageRemoved(true); setProductImageFile(null); },
    totalStock,
    stockInput,
    setStockInput: (value: string) => {
      if (stockBranchId) setStockInputOverride({ branchId: stockBranchId, value });
    },
    stockBranchId,
    setStockBranchId: (branchId: string | null) => {
      setStockInputOverride(undefined);
      setSelectedBranchId(branchId);
    },
    showUnitConversion,
    toggleShowUnitConversion: () => setShowUnitConversionOverride(!showUnitConversion),
    categoryId,
    setCategoryId: setCategoryIdOverride,
    categoryInputName,
    setCategoryInputName,
    register,
    errors: formState.errors,
    isSubmitting: formState.isSubmitting,
    control,
    expiryTracking,
    unitLabel,
    altUnitLabel,
    onSubmit,
    handleDelete,
    watch: form.watch,
    setValue: form.setValue,
  };
}

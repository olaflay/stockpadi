"use client";

import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CatalogListSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { EmptyState } from "@/components/ui/EmptyState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { hasAccountType } from "@/features/auth/use-current-user";
import { BUSINESS_MANAGEMENT_ACCOUNT_TYPES } from "@/features/auth/authorization";
import { useUpdateStock, useUpdateStockRows } from "@/features/purchases/use-update-stock";
import { BranchSelectStep } from "@/features/purchases/components/BranchSelectStep";
import { UpdateStockList } from "@/features/purchases/components/UpdateStockList";
import type { Product } from "@/types/product";

const CAN_BULK_UPDATE = BUSINESS_MANAGEMENT_ACCOUNT_TYPES;

/**
 * One screen to reconcile many products at once — restocking after a
 * delivery means touching most of the catalog, and drilling into a
 * per-product edit screen for each one is the wrong shape for that. Stock
 * count sits first in every row (the field this screen exists for); price,
 * expiry, and SKU sit below it for the same restocking visit to fix a
 * stale price or missed expiry date without a second trip. One Save
 * commits every changed row: stock deltas go through the same
 * ledger-adjustment path as Stock Count (writeStockAdjustment), field
 * edits go through the same db.products.update path as Edit Product.
 */
export default function UpdateStockPage() {
  const { user, router, showToast, branchId, setBranchId, branches, products } = useUpdateStock();

  if (!hasAccountType(user, CAN_BULK_UPDATE)) {
    return (
      <div>
        <ScreenHeader title="Adjust stock" backHref="/stock-count" />
        <PermissionDenied requiredAccountTypes={CAN_BULK_UPDATE} />
      </div>
    );
  }

  if (branches === undefined || products === undefined) {
    return (
      <>
        <ScreenHeader title="Adjust stock" backHref="/stock-count" />
        <CatalogListSkeleton showFilterBar rows={6} leading="none" />
      </>
    );
  }

  const effectiveBranchId = branchId ?? (branches.length === 1 ? branches[0].id : null);

  if (!effectiveBranchId) {
    return (
      <div>
        <ScreenHeader title="Adjust stock" backHref="/stock-count" />
        <BranchSelectStep branches={branches} onSelectBranch={setBranchId} />
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="flex flex-col flex-1 h-full min-h-0 justify-between">
        <ScreenHeader title="Adjust stock" backHref="/stock-count" />
        <EmptyState
          scene="shelf"
          title="No products yet"
          description="Add products before adjusting stock."
          action={{ label: "Add a product", onClick: () => router.push("/products/new") }}
        />
      </div>
    );
  }

  return (
    <UpdateStockListContainer
      user={user}
      router={router}
      showToast={showToast}
      branchId={effectiveBranchId}
      products={products}
    />
  );
}

function UpdateStockListContainer({
  user,
  router,
  showToast,
  branchId,
  products,
}: {
  user: ReturnType<typeof useUpdateStock>["user"];
  router: ReturnType<typeof useUpdateStock>["router"];
  showToast: ReturnType<typeof useUpdateStock>["showToast"];
  branchId: string;
  products: Product[];
}) {
  const { query, setQuery, isSaving, stockByProduct, dirtyProducts, filtered, rowFor, isDirty, updateRow, handleSave } =
    useUpdateStockRows(user, router, showToast, branchId, products);

  if (stockByProduct === undefined) {
    return (
      <>
        <ScreenHeader title="Adjust stock" backHref="/stock-count" />
        <CatalogListSkeleton showFilterBar rows={6} leading="none" />
      </>
    );
  }

  return (
    <UpdateStockList
      backHref="/stock-count"
      query={query}
      onQueryChange={setQuery}
      filtered={filtered}
      rowFor={rowFor}
      isDirty={isDirty}
      updateRow={updateRow}
      dirtyProducts={dirtyProducts}
      isSaving={isSaving}
      onSave={handleSave}
    />
  );
}

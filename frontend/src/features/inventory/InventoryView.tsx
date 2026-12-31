"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CatalogListSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ErrorState } from "@/components/ui/ErrorState";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { db } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";
import type { Product } from "@/types/product";
import { getStockByProduct, resolveStockStatus, stockStatusLabel } from "@/features/inventory/product-insights";

export function InventoryView({ worker }: { worker: boolean }) {
  const user = useCurrentUser();
  const [retryToken, setRetryToken] = useState(0);
  const assignedBranchKey = (user.branchIds ?? []).join(",");
  const result = useLiveQuery(async () => {
    try {
      const products = (await tenantArray<Product>(db.products.orderBy("name")))
        .filter((product) => !product.archived);
      const quantity = await getStockByProduct(worker ? (user.branchIds ?? []) : null);
      return { products, quantity, error: null as string | null };
    } catch (cause) {
      return { products: [] as Product[], quantity: new Map<string, number>(), error: cause instanceof Error ? cause.message : "Could not load inventory." };
    }
  }, [worker, assignedBranchKey, retryToken]);

  if (!result) return <><ScreenHeader title={worker ? "Stock" : "Inventory"} /><CatalogListSkeleton rows={6} leading="none" /></>;
  if (result.error) return <ErrorState message={result.error} onRetry={() => setRetryToken((value) => value + 1)} />;
  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader title={worker ? "Stock" : "Inventory"} />
      <p className="text-sm text-on-surface-muted">
        {worker ? "View stock for your assigned branch." : "Current stock across your business branches."}
      </p>
      <div className="flex flex-col divide-y divide-outline-variant/30 overflow-hidden rounded-[var(--radius-card)] bg-surface-container-low">
        {result.products.map((product) => {
          const quantity = result.quantity.get(product.id);
          // This view used its own rule — "low only when the threshold is set,
          // otherwise never low" — and a null-coalescing zero on top, so a
          // product with no ledger row read as a firm 0 here while the Products
          // list called it out of stock. Same resolver as every other screen.
          const status = resolveStockStatus(quantity, product.lowStockThreshold);
          const tone =
            status === "out"
              ? "text-danger"
              : status === "low"
                ? "text-warning"
                : "text-on-surface";
          return (
            <div key={product.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="font-medium text-on-surface">{product.name}</p>
                <p className="text-xs text-on-surface-muted">{product.sku}</p>
              </div>
              <p className={`font-semibold ${tone}`}>
                {quantity === undefined
                  ? stockStatusLabel("untracked")
                  : quantity <= 0
                    ? stockStatusLabel("out")
                    : `${quantity.toLocaleString()} in stock`}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

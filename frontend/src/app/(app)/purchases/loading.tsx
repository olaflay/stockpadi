import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CatalogListSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function PurchasesLoading() {
  return (
    <>
      <ScreenHeader title="Stock" backHref="/products" />
      <CatalogListSkeleton showTabs showFilterBar rows={5} leading="icon" />
    </>
  );
}

import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CatalogListSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function StockCountLoading() {
  return (
    <>
      <ScreenHeader title="Stock count" />
      <CatalogListSkeleton showTabs showFilterBar rows={5} leading="none" />
    </>
  );
}

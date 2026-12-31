import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CatalogListSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function AlertsLoading() {
  return (
    <>
      <ScreenHeader title="Alerts" hideBack={true} />
      <CatalogListSkeleton showTabs rows={5} leading="icon" />
    </>
  );
}

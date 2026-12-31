import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { CatalogListSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function StaffLoading() {
  return (
    <>
      <ScreenHeader title="Staff and access" />
      <CatalogListSkeleton showFilterBar rows={4} leading="avatar" />
    </>
  );
}

import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function StaffDetailLoading() {
  return (
    <>
      <ScreenHeader title="Staff details" backHref="/staff" />
      <FormDetailSkeleton fieldGroups={3} twoColumnPair={false} />
    </>
  );
}

import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function NewProductLoading() {
  return (
    <>
      <ScreenHeader title="Add product" />
      <FormDetailSkeleton fieldGroups={3} twoColumnPair />
    </>
  );
}

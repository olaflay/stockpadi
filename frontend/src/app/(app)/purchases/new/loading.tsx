import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function NewPurchaseLoading() {
  return (
    <>
      <ScreenHeader title="Receive stock" backHref="/purchases" />
      <FormDetailSkeleton fieldGroups={3} twoColumnPair />
    </>
  );
}

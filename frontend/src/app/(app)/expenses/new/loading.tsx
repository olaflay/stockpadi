import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function NewExpenseLoading() {
  return (
    <>
      <ScreenHeader title="Add expense" backHref="/expenses" />
      <FormDetailSkeleton fieldGroups={3} twoColumnPair={false} />
    </>
  );
}

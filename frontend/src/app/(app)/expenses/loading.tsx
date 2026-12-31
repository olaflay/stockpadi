import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function ExpensesLoading() {
  return (
    <>
      <ScreenHeader title="Expenses" />
      <SplitWorkspaceSkeleton variant="expenses" />
    </>
  );
}

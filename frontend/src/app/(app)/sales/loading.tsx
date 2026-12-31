import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function SalesLoading() {
  return (
    <>
      <ScreenHeader title="Sales history" hideBack={true} />
      <SplitWorkspaceSkeleton variant="sales" />
    </>
  );
}

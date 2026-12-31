import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { ReportsSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function ReportsLoading() {
  return (
    <>
      <ScreenHeader title="Reports" hideBack={true} />
      <ReportsSkeleton />
    </>
  );
}

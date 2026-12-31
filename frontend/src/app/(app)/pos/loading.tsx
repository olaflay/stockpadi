import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { PosSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function PosLoading() {
  return (
    <>
      <ScreenHeader title="Sell" hideBack={true} />
      <PosSkeleton />
    </>
  );
}

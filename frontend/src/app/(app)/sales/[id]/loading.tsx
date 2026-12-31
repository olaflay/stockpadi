import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { ReceiptDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function SaleDetailLoading() {
  return (
    <>
      <ScreenHeader title="Sale" backHref="/sales" />
      <ReceiptDetailSkeleton rows={3} />
    </>
  );
}

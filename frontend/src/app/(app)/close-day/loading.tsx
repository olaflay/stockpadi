import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { ReceiptDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function CloseDayLoading() {
  return (
    <>
      <ScreenHeader title="Close day" backHref="/reports" />
      <ReceiptDetailSkeleton rows={3} />
    </>
  );
}

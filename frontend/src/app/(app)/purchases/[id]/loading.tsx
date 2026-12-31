import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { ReceiptDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function PurchaseDetailLoading() {
  return (
    <>
      <ScreenHeader title="Restock Info" backHref="/purchases" />
      <ReceiptDetailSkeleton rows={3} />
    </>
  );
}

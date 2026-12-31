import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { ReceiptDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function CustomerDetailLoading() {
  return (
    <>
      <ScreenHeader title="Customer ledger" backHref="/contacts" />
      <ReceiptDetailSkeleton rows={4} />
    </>
  );
}

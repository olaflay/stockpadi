import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function ProductDetailLoading() {
  return (
    <>
      <ScreenHeader title="Product" backHref="/products" />
      <FormDetailSkeleton fieldGroups={4} twoColumnPair />
    </>
  );
}

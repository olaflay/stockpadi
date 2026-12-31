import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function ProductsLoading() {
  return (
    <>
      <ScreenHeader title="Products" hideBack={true} />
      <SplitWorkspaceSkeleton variant="products" />
    </>
  );
}

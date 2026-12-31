import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function CustomersLoading() {
  return (
    <>
      <ScreenHeader title="Contacts & debtors" backHref="/dashboard" />
      <SplitWorkspaceSkeleton variant="contacts" />
    </>
  );
}

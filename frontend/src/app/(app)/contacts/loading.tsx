import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function ContactsLoading() {
  return (
    <>
      <ScreenHeader title="Contacts & debtors" />
      <SplitWorkspaceSkeleton variant="contacts" />
    </>
  );
}

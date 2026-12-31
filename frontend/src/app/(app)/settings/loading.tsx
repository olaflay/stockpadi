import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SettingsListSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function SettingsLoading() {
  return (
    <>
      <ScreenHeader title="Settings" hideBack={true} />
      <SettingsListSkeleton />
    </>
  );
}

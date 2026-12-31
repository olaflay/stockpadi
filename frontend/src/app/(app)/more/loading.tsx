import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SettingsListSkeleton } from "@/components/skeletons/ScreenSkeletons";

export default function MoreLoading() {
  return (
    <>
      <ScreenHeader title="More" hideBack={true} />
      <SettingsListSkeleton groups={[4, 3]} />
    </>
  );
}

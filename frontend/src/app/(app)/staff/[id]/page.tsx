"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { StaffDetailPanel } from "@/features/auth/components/StaffDetailPanel";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function StaffDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const user = useCurrentUser();
  const isSplitView = useMediaQuery("(min-width: 840px)");

  useEffect(() => {
    if (isSplitView) {
      router.replace(`/staff?selected=${encodeURIComponent(id)}`);
    }
  }, [id, isSplitView, router]);

  if (user.accountType !== "BUSINESS_OWNER") {
    return <PermissionDenied requiredAccountType="BUSINESS_OWNER" />;
  }

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title="Staff details" backHref="/staff" />
      <StaffDetailPanel
        key={id}
        staffId={id}
        onStatusChanged={() => router.replace("/staff")}
        onNotFoundRetry={() => router.replace("/staff")}
      />
    </div>
  );
}

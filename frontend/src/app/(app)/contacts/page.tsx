"use client";

import { useSearchParams } from "next/navigation";
import { ContactsHubView } from "@/features/contacts/components/ContactsHubView";
import type { ContactKind } from "@/features/contacts/contacts-filter";
import { Suspense } from "react";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";

function ContactsContent() {
  const searchParams = useSearchParams();
  const filterParam = searchParams.get("filter") ?? searchParams.get("tab");
  const initialKind: ContactKind =
    filterParam === "debtors" ||
    filterParam === "customers" ||
    filterParam === "suppliers" ||
    filterParam === "all"
      ? filterParam
      : "all";

  return <ContactsHubView key={initialKind} initialKind={initialKind} />;
}

export default function ContactsPage() {
  return (
    <Suspense
      fallback={
        <>
          <ScreenHeader title="Contacts & debtors" />
          <SplitWorkspaceSkeleton variant="contacts" />
        </>
      }
    >
      <ContactsContent />
    </Suspense>
  );
}

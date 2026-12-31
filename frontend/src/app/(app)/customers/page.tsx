"use client";

import { useSearchParams } from "next/navigation";
import { ContactsHubView } from "@/features/contacts/components/ContactsHubView";
import type { ContactKind } from "@/features/contacts/contacts-filter";
import { Suspense } from "react";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SplitWorkspaceSkeleton } from "@/components/skeletons/ScreenSkeletons";

function CustomersContent() {
  const searchParams = useSearchParams();
  const filterParam = searchParams.get("filter") as ContactKind | null;
  // Default to "debtors" when entering via /customers, or honor explicit ?filter=
  const initialKind: ContactKind =
    filterParam === "all" ||
    filterParam === "customers" ||
    filterParam === "suppliers" ||
    filterParam === "debtors"
      ? filterParam
      : "debtors";

  return <ContactsHubView initialKind={initialKind} backHref="/dashboard" />;
}

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <>
          <ScreenHeader title="Contacts & debtors" backHref="/dashboard" />
          <SplitWorkspaceSkeleton variant="contacts" />
        </>
      }
    >
      <CustomersContent />
    </Suspense>
  );
}

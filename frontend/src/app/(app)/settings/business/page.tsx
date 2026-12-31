"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { db } from "@/lib/db";
import { BUSINESS_TYPE_TEMPLATES } from "@/config/business-types";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { EmptyState } from "@/components/ui/EmptyState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { SelectInput } from "@/components/ui/SelectInput";
import { TextInput } from "@/components/ui/TextInput";
import { useToast } from "@/components/ui/Toast";
import { RippleButton } from "@/components/ui/Ripple";
import { OfflineNotice } from "@/components/ui/OnlineOnlyButton";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { serverPatch } from "@/platform/api/backend-client";

export default function BusinessSettingsPage() {
  const user = useCurrentUser();
  const { showToast } = useToast();
  const profile = useLiveQuery(() => getActiveBusinessProfile(), []);
  const [name, setName] = useState<string | null>(null);
  const [businessTypeId, setBusinessTypeId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showOfflineNotice, setShowOfflineNotice] = useState(false);

  if (user.accountType !== "BUSINESS_OWNER") {
    return (
      <div>
        <ScreenHeader title="Business" backHref="/settings" />
        <PermissionDenied requiredAccountType="BUSINESS_OWNER" />
      </div>
    );
  }

  if (profile === undefined) {
    return (
      <>
        <ScreenHeader title="Business" backHref="/settings" />
        <FormDetailSkeleton fieldGroups={2} twoColumnPair={false} />
      </>
    );
  }

  if (!profile) {
    return (
      <div>
        <ScreenHeader title="Business" backHref="/settings" />
        <EmptyState
          scene="shop"
          title="No business profile yet"
          description="Finish shop setup so your business name and receipt details appear across the app."
          action={{ label: "Set up business", href: "/onboarding" }}
        />
      </div>
    );
  }

  const hasChanges =
    (name !== null && name.trim() !== profile.name) ||
    (businessTypeId !== null && businessTypeId !== profile.businessTypeId);

  async function handleSave() {
    if (!profile || isSubmitting) return;
    if (typeof navigator === "undefined" || !navigator.onLine) {
      setShowOfflineNotice(true);
      return;
    }
    setIsSubmitting(true);
    try {
      const nextName = (name ?? profile.name).trim() || profile.name;
      const nextType = businessTypeId ?? profile.businessTypeId;
      await serverPatch("/api/business/profile", { name: nextName, businessTypeId: nextType });
      await db.businessProfile.update(profile.id, { name: nextName, businessTypeId: nextType });
      showToast("Business profile updated", "success");
    } catch {
      showToast(navigator.onLine ? "Couldn’t save your business details. Try again." : "Connect to the internet to save your business details.", "danger");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
    <OfflineNotice isOpen={showOfflineNotice} onClose={() => setShowOfflineNotice(false)} />
    <div className="flex flex-col gap-4">
      <ScreenHeader title="Business" backHref="/settings" />


      <form id="business-settings-form" onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="flex flex-col gap-4 pb-24">
        <label className="flex flex-col gap-1.5">
          <span className="text-[length:var(--font-size-label)] text-on-surface-muted">Business name</span>
          <TextInput value={name ?? profile.name} onChange={(e) => setName(e.target.value)} />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[length:var(--font-size-label)] text-on-surface-muted">Business type</span>
          <SelectInput value={businessTypeId ?? profile.businessTypeId} onChange={(e) => setBusinessTypeId(e.target.value)}>
            {BUSINESS_TYPE_TEMPLATES.map((template) => (
              <option key={template.id} value={template.id}>
                {template.label}
              </option>
            ))}
          </SelectInput>
        </label>
      </form>

      <div className="fixed bottom-0 left-[calc(var(--shell-nav-start)+var(--shell-safe-left))] right-[calc(var(--shell-nav-end)+var(--shell-safe-right))] z-40 px-4 pt-1.5 pb-[max(0.375rem,calc(env(safe-area-inset-bottom,0px)+0.25rem))] cta-scrim-container">
        <div className="max-w-xl md:max-w-2xl mx-auto w-full">
          <RippleButton
            type="button"
            onClick={() => {
              const form = document.getElementById("business-settings-form") as HTMLFormElement;
              if (form) form.requestSubmit();
            }}
            disabled={!hasChanges || isSubmitting}
            className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-brand-accent px-5 text-[length:var(--font-size-body)] font-medium text-brand-accent-contrast disabled:opacity-50 hover:opacity-95 transition-opacity"
          >
            {isSubmitting ? "Saving…" : "Save changes"}
          </RippleButton>
        </div>
      </div>
    </div>
    </>
  );
}

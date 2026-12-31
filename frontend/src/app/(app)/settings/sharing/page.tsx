"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { db } from "@/lib/db";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { useToast } from "@/components/ui/Toast";
import { RippleButton } from "@/components/ui/Ripple";
import { OfflineNotice } from "@/components/ui/OnlineOnlyButton";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { DEFAULT_OWING_MESSAGE_TEMPLATE, normalizeNigerianPhone, renderOwingMessage } from "@/lib/whatsapp";
import { formatCurrency } from "@/lib/format";
import { serverPatch } from "@/platform/api/backend-client";

export default function SharingSettingsPage() {
  const user = useCurrentUser();
  const { showToast } = useToast();
  const [whatsappInput, setWhatsappInput] = useState<string | null>(null);
  const [templateInput, setTemplateInput] = useState<string | null>(null);
  const [showOfflineNotice, setShowOfflineNotice] = useState(false);
  const profile = useLiveQuery(() => getActiveBusinessProfile(), []);

  if (user.accountType !== "BUSINESS_OWNER") {
    return (
      <div>
        <ScreenHeader title="Sharing" backHref="/settings" />
        <PermissionDenied requiredAccountType="BUSINESS_OWNER" />
      </div>
    );
  }

  if (profile === undefined) {
    return (
      <>
        <ScreenHeader title="Sharing" backHref="/settings" />
        <FormDetailSkeleton fieldGroups={2} twoColumnPair={false} />
      </>
    );
  }

  async function saveWhatsappNumber() {
    if (!profile) return;
    const raw = whatsappInput ?? "";
    if (raw.trim() === "") {
      await db.businessProfile.update(profile.id, { whatsappNumber: null });
      showToast("WhatsApp number cleared", "success");
      return;
    }
    const normalized = normalizeNigerianPhone(raw);
    if (!normalized) {
      showToast("That doesn't look like a valid Nigerian number.", "danger");
      return;
    }
    await db.businessProfile.update(profile.id, { whatsappNumber: normalized });
    showToast("WhatsApp number saved", "success");
  }

  async function saveTemplate() {
    if (!profile) return;
    const template = (templateInput ?? profile.owingMessageTemplate ?? "").trim();
    if (!template) { showToast("Message template cannot be empty", "danger"); return; }
    if (!navigator.onLine) { setShowOfflineNotice(true); return; }
    try {
      const saved = await serverPatch<{ owing_message_template?: string }>("/api/business/profile", { name: profile.name, businessTypeId: profile.businessTypeId, owingMessageTemplate: template });
      await db.businessProfile.update(profile.id, { owingMessageTemplate: saved.owing_message_template ?? template });
      showToast("Owing message saved", "success");
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not save message", "danger"); }
  }

  return (
    <>
      <OfflineNotice isOpen={showOfflineNotice} onClose={() => setShowOfflineNotice(false)} />
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-8">
      <ScreenHeader title="Sharing" backHref="/settings" />

      <section className="flex flex-col gap-3 rounded-2xl bg-surface-container p-4 sm:p-5">
        <div>
          <label htmlFor="sharing-whatsapp" className="text-sm font-semibold text-on-surface">
            Your WhatsApp number
          </label>
          <p className="mt-0.5 text-xs text-on-surface-muted">
            Send close-day summaries straight to this number.
          </p>
        </div>
        <div className="flex gap-2">
          <input
            id="sharing-whatsapp"
            type="tel"
            value={whatsappInput ?? profile?.whatsappNumber ?? ""}
            onChange={(event) => setWhatsappInput(event.target.value)}
            placeholder="e.g. 0803 123 4567"
            className="min-h-11 min-w-0 flex-1 rounded-xl bg-surface-container-high px-3.5 text-sm text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
          />
          <RippleButton
            type="button"
            onClick={saveWhatsappNumber}
            className="min-h-11 shrink-0 rounded-full bg-brand-accent px-5 text-sm font-semibold text-brand-accent-contrast transition-all hover:brightness-105"
          >
            Save
          </RippleButton>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl bg-surface-container p-4 sm:p-5">
        <div>
          <label htmlFor="sharing-template" className="text-sm font-semibold text-on-surface">
            Owing reminder message
          </label>
          <p className="mt-0.5 text-xs text-on-surface-muted">
            Tags: {"{{customerName}}"}, {"{{businessName}}"}, {"{{amountOwed}}"}
          </p>
        </div>
        <textarea
          id="sharing-template"
          value={templateInput ?? profile?.owingMessageTemplate ?? DEFAULT_OWING_MESSAGE_TEMPLATE}
          onChange={(event) => setTemplateInput(event.target.value)}
          rows={5}
          className="min-h-[132px] rounded-xl bg-surface-container-high px-3.5 py-2.5 text-sm leading-relaxed text-on-surface outline-none focus:ring-2 focus:ring-brand-accent"
        />
        <p className="rounded-xl bg-surface-container-high/60 p-3 text-xs text-on-surface-muted">
          <span className="font-semibold text-on-surface">Preview: </span>
          {renderOwingMessage(templateInput ?? profile?.owingMessageTemplate, {
            customerName: "Ada",
            businessName: profile?.name ?? "Your shop",
            amountOwed: formatCurrency(12500),
          })}
        </p>
        <RippleButton
          type="button"
          onClick={saveTemplate}
          className="min-h-11 self-start rounded-full bg-brand-accent px-5 text-sm font-semibold text-brand-accent-contrast transition-all hover:brightness-105"
        >
          Save message
        </RippleButton>
      </section>
    </div>
    </>
  );
}

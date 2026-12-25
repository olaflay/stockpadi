"use client";

import { useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RippleButton } from "@/components/ui/Ripple";
import { getBrandingConfig } from "@/config/branding";
import { getActiveBusinessProfile } from "@/lib/local-business-profile";
import { db } from "@/lib/db";
import { DEFAULT_OWING_MESSAGE_TEMPLATE, renderOwingMessage } from "@/lib/whatsapp";
import { useToast } from "@/components/ui/Toast";
import { serverPatch } from "@/platform/api/backend-client";
import { formatCurrency } from "@/lib/format";

interface DebtorMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTemplate?: string;
  businessName: string;
}

function DebtorMessageForm({
  onClose,
  initialTemplate,
  businessName,
}: {
  onClose: () => void;
  initialTemplate: string;
  businessName: string;
}) {
  const { showToast } = useToast();
  const [template, setTemplate] = useState(initialTemplate);
  const [saving, setSaving] = useState(false);

  function insertTag(tag: string) {
    setTemplate((prev) => `${prev} ${tag}`);
  }

  async function handleSave() {
    const trimmed = template.trim();
    if (!trimmed) {
      showToast("Message template cannot be empty.", "danger");
      return;
    }

    try {
      setSaving(true);
      const profile = await getActiveBusinessProfile();
      if (!profile) {
        throw new Error("Connect to load your shop profile before saving a template.");
      }
      await db.businessProfile.update(profile.id, {
        owingMessageTemplate: trimmed,
      });

      if (typeof navigator !== "undefined" && navigator.onLine) {
        try {
          await serverPatch("/api/business/profile", {
            name: profile.name,
            businessTypeId: profile.businessTypeId,
            owingMessageTemplate: trimmed,
          });
        } catch {
          // Non-blocking: local write is already saved
        }
      }

      showToast("Reminder template saved", "success");
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save template.", "danger");
    } finally {
      setSaving(false);
    }
  }

  const shopName = businessName.trim() || getBrandingConfig().businessName;
  const samplePreview = renderOwingMessage(template, {
    customerName: "Ada Okafor",
    businessName: shopName,
    amountOwed: formatCurrency(15000),
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-on-surface-muted">
        This message loads whenever you send a payment reminder. Customer name and balance owed fill in automatically.
      </p>

      <label className="flex flex-col gap-1.5">
        <span className="text-[length:var(--font-size-label)] font-medium text-on-surface">
          Message template
        </span>
        <textarea
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          rows={4}
          placeholder={DEFAULT_OWING_MESSAGE_TEMPLATE}
          className="w-full resize-none rounded-2xl bg-surface-container-low p-3.5 text-sm text-on-surface outline-none ring-1 ring-outline-variant/40 transition-all focus:ring-2 focus:ring-brand-accent"
        />
      </label>

      <div>
        <span className="text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
          Tap to insert details:
        </span>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {[
            { tag: "{{customerName}}", label: "+ Customer name" },
            { tag: "{{amountOwed}}", label: "+ Amount owed" },
            { tag: "{{businessName}}", label: "+ Store name" },
          ].map((chip) => (
            <button
              key={chip.tag}
              type="button"
              onClick={() => insertTag(chip.tag)}
              className="min-h-9 rounded-full bg-secondary-container px-3 text-xs font-medium text-on-secondary-container transition-colors hover:brightness-95"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-surface-container p-3.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-brand-accent">
          <Sparkles size={14} aria-hidden />
          <span>Preview</span>
        </div>
        <p className="rounded-xl bg-surface-container-low p-3 text-xs leading-relaxed text-on-surface">
          &ldquo;{samplePreview}&rdquo;
        </p>
      </div>

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[var(--touch-target-min)] flex-1 rounded-[var(--radius-control)] bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
        >
          Cancel
        </button>
        <RippleButton
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          <Check size={16} aria-hidden />
          <span>{saving ? "Saving..." : "Save template"}</span>
        </RippleButton>
      </div>
    </div>
  );
}

export function DebtorMessageModal({
  isOpen,
  onClose,
  currentTemplate,
  businessName,
}: DebtorMessageModalProps) {
  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Reminder template" variant="sheet">
      <DebtorMessageForm
        key={`${isOpen}-${currentTemplate}`}
        onClose={onClose}
        initialTemplate={currentTemplate?.trim() || DEFAULT_OWING_MESSAGE_TEMPLATE}
        businessName={businessName}
      />
    </Modal>
  );
}

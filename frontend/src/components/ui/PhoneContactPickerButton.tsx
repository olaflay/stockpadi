"use client";

import { useState, useSyncExternalStore } from "react";
import { BookUser, Upload } from "lucide-react";
import {
  contactPickerErrorMessage,
  isContactPickerSupported,
  openNativeContactPicker,
  parseVCard,
} from "@/lib/contact-picker";

interface PhoneContactPickerButtonProps {
  onPicked: (contact: { name: string; phone: string }) => void;
  buttonLabel?: string;
  compact?: boolean;
}

/**
 * Shared phonebook button with universal `.vcf` fallback:
 * - On Android Chrome over HTTPS: calls `navigator.contacts.select` directly inside the tap gesture.
 * - On iOS Safari, WebViews, Firefox, or blocked browsers: lets the user pick a shared `.vcf` contact card.
 */
export function PhoneContactPickerButton({
  onPicked,
  buttonLabel = "Pick from phonebook",
  compact = false,
}: PhoneContactPickerButtonProps) {
  const [hint, setHint] = useState<string | null>(null);
  const pickerSupported = useSyncExternalStore(
    () => () => {},
    () => isContactPickerSupported(),
    () => false,
  );

  async function handleNativePick() {
    setHint(null);
    const picked = await openNativeContactPicker();
    if (picked.status === "selected") {
      onPicked({ name: picked.name, phone: picked.phone });
      if (!picked.name || !picked.phone) {
        setHint("Some details were missing. Fill in the blank field below.");
      }
      return;
    }
    if (picked.status !== "cancelled") {
      setHint(contactPickerErrorMessage(picked));
    }
  }

  async function handleVcfUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    try {
      const parsed = parseVCard(await file.text());
      if (!parsed) {
        setHint("Could not find a name or phone number in that contact file.");
        return;
      }
      onPicked(parsed);
      setHint(!parsed.name || !parsed.phone ? "Some details were missing. Fill in the blank field below." : null);
    } catch {
      setHint("Couldn't read that contact file. Enter the details below.");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {pickerSupported ? (
          <button
            type="button"
            onClick={() => void handleNativePick()}
            className={
              compact
                ? "inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-brand-accent transition-colors hover:bg-surface-container-highest"
                : "flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-2 rounded-full bg-secondary-container px-4 text-xs font-semibold text-on-secondary-container transition-colors hover:brightness-95"
            }
          >
            <BookUser size={compact ? 15 : 16} aria-hidden />
            <span>{buttonLabel}</span>
          </button>
        ) : (
          <label
            className={
              compact
                ? "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-brand-accent transition-colors hover:bg-surface-container-highest"
                : "flex min-h-[var(--touch-target-min)] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-secondary-container px-4 text-xs font-semibold text-on-secondary-container transition-colors hover:brightness-95"
            }
          >
            <BookUser size={compact ? 15 : 16} aria-hidden />
            <span>Import contact (.vcf)</span>
            <input
              type="file"
              accept=".vcf,.vcard,text/vcard,text/x-vcard"
              onChange={(event) => void handleVcfUpload(event)}
              className="sr-only"
            />
          </label>
        )}

        {pickerSupported && hint && (
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest">
            <Upload size={14} aria-hidden />
            <span>Import .vcf file</span>
            <input
              type="file"
              accept=".vcf,.vcard,text/vcard,text/x-vcard"
              onChange={(event) => void handleVcfUpload(event)}
              className="sr-only"
            />
          </label>
        )}
      </div>

      {hint && (
        <p role="status" className="rounded-xl bg-warning-container/75 px-3 py-2 text-xs leading-relaxed text-on-warning-container">
          {hint}
        </p>
      )}
    </div>
  );
}

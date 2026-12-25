"use client";

import { useState, useSyncExternalStore } from "react";
import { User, Phone, Check, AlertCircle, BookUser } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { TextInput } from "@/components/ui/TextInput";
import { RippleButton } from "@/components/ui/Ripple";
import { M3SegmentedButton } from "@/components/ui/M3SegmentedButton";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { saveNewContact, type SaveContactKind } from "../contact-save";
import { useToast } from "@/components/ui/Toast";
import {
  contactPickerErrorMessage,
  isContactPickerSupported,
  openNativeContactPicker,
} from "@/lib/contact-picker";

interface AddContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultKind?: SaveContactKind;
  initialName?: string;
  initialPhone?: string;
}

function AddContactForm({
  onClose,
  onSaved,
  defaultKind,
  initialName,
  initialPhone,
}: {
  onClose: () => void;
  onSaved: () => void;
  defaultKind: SaveContactKind;
  initialName: string;
  initialPhone: string;
}) {
  const user = useCurrentUser();
  const { showToast } = useToast();

  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [kind, setKind] = useState<SaveContactKind>(defaultKind);
  const [error, setError] = useState<string | null>(null);
  const [pickerHint, setPickerHint] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const pickerSupported = useSyncExternalStore(
    () => () => {},
    () => isContactPickerSupported(),
    () => false,
  );

  async function handlePickContact() {
    setPickerHint(null);
    // Call directly inside the tap gesture so Android Chrome can prompt for Contacts permission if needed.
    const picked = await openNativeContactPicker();
    if (picked.status === "selected") {
      setName(picked.name);
      setPhone(picked.phone);
      setError(null);
      if (!picked.name || !picked.phone) {
        setPickerHint("Some details were missing. Fill in the blank field below.");
      }
    } else if (picked.status !== "cancelled") {
      setPickerHint(contactPickerErrorMessage(picked));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter the contact's name.");
      return;
    }

    try {
      setSaving(true);
      setError(null);

      await saveNewContact({
        name: name.trim(),
        phone: phone.trim(),
        kind,
        actor: user,
      });

      showToast("Contact saved", "success");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save contact.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-danger-container px-3.5 py-2.5 text-xs font-medium text-on-danger-container">
          <AlertCircle size={16} className="shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      {pickerSupported && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void handlePickContact()}
            className="flex min-h-[var(--touch-target-min)] items-center justify-center gap-2 rounded-full bg-secondary-container px-4 text-xs font-semibold text-on-secondary-container transition-colors hover:brightness-95"
          >
            <BookUser size={16} aria-hidden />
            <span>Pick from phone contacts</span>
          </button>
          {pickerHint && (
            <p
              role="status"
              className="rounded-xl bg-warning-container px-3 py-2 text-xs leading-relaxed text-on-warning-container"
            >
              {pickerHint}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="text-[length:var(--font-size-label)] font-medium text-on-surface-muted">
          Contact type
        </span>
        <M3SegmentedButton
          type="single"
          size="compact"
          ariaLabel="Contact type"
          value={kind}
          onChange={setKind}
          options={[
            { value: "customer", label: "Customer" },
            { value: "supplier", label: "Supplier" },
            { value: "both", label: "Both" },
          ]}
        />
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-[length:var(--font-size-label)] font-medium text-on-surface-muted">
          Full name *
        </span>
        <div className="relative">
          <User
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-muted"
            aria-hidden
          />
          <TextInput
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Alhassan Danladi"
            className="pl-10"
            required
          />
        </div>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[length:var(--font-size-label)] font-medium text-on-surface-muted">
          Phone number (optional)
        </span>
        <div className="relative">
          <Phone
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-muted"
            aria-hidden
          />
          <TextInput
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 0803 123 4567"
            className="pl-10"
          />
        </div>
        <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
          Used for WhatsApp payment reminders and calls.
        </p>
      </label>

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[var(--touch-target-min)] flex-1 rounded-[var(--radius-control)] bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
        >
          Cancel
        </button>
        <RippleButton
          type="submit"
          disabled={saving || !name.trim()}
          className="flex min-h-[var(--touch-target-min)] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          <Check size={16} aria-hidden />
          <span>{saving ? "Saving..." : "Save contact"}</span>
        </RippleButton>
      </div>
    </form>
  );
}

export function AddContactModal({
  isOpen,
  onClose,
  onSaved,
  defaultKind = "customer",
  initialName = "",
  initialPhone = "",
}: AddContactModalProps) {
  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add contact" variant="sheet">
      <AddContactForm
        key={`${defaultKind}-${initialName}-${initialPhone}`}
        onClose={onClose}
        onSaved={onSaved}
        defaultKind={defaultKind}
        initialName={initialName}
        initialPhone={initialPhone}
      />
    </Modal>
  );
}

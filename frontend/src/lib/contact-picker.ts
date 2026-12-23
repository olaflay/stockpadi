type NativeContact = { name?: string[] | string; tel?: string[] | string };
type NativeContacts = { select(properties: string[], options: { multiple: boolean }): Promise<NativeContact[]> };

function getContactPicker(): NativeContacts | undefined {
  if (typeof window === "undefined" || !window.isSecureContext || window.top !== window) return;
  const contacts = (navigator as Navigator & { contacts?: NativeContacts }).contacts;
  return typeof contacts?.select === "function" ? contacts : undefined;
}

function toStringList(value: string[] | string | undefined): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  return typeof value === "string" ? [value] : [];
}

function normalizePhone(raw: string): string {
  // Strip invisible bidi marks, tel: prefixes, non-breaking spaces, and formatting punctuation.
  const stripped = raw
    .replace(/^tel:/i, "")
    .replace(/[\u00A0\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim();
  const hasPlus = stripped.startsWith("+");
  const digits = stripped.replace(/\D/g, "");
  if (digits.length < 4) return "";
  return hasPlus ? `+${digits}` : digits;
}

export function isContactPickerSupported(): boolean {
  return Boolean(getContactPicker());
}

export type ContactPickerResult =
  | { status: "selected"; name: string; phone: string }
  | { status: "cancelled" | "unavailable" | "empty" };

export async function openNativeContactPicker(): Promise<ContactPickerResult> {
  const picker = getContactPicker();
  if (!picker) return { status: "unavailable" };

  try {
    // Call directly in the button gesture, before awaiting anything else.
    const [selected] = await picker.select(["name", "tel"], { multiple: false });
    if (!selected) return { status: "cancelled" };

    const name = toStringList(selected.name).map((value) => value.trim()).find(Boolean) ?? "";
    const phone = toStringList(selected.tel).map(normalizePhone).find(Boolean) ?? "";
    return name || phone ? { status: "selected", name, phone } : { status: "empty" };
  } catch (error) {
    return { status: error instanceof DOMException && error.name === "AbortError" ? "cancelled" : "unavailable" };
  }
}

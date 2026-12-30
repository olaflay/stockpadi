type NativeContact = { name?: string[] | string; tel?: string[] | string };
type NativeContacts = {
  select(properties: string[], options: { multiple: boolean }): Promise<NativeContact[]>;
  getProperties?: () => Promise<string[]>;
};

const MAX_SELECT_LOCK_MS = 15_000;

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

let selectingStartedAt = 0;

export function isContactPickerSupported(): boolean {
  return Boolean(getContactPicker());
}

export type ContactPickerResult =
  | { status: "selected"; name: string; phone: string }
  | { status: "cancelled" | "empty" }
  | { status: "unavailable"; errorName?: string };

export function contactPickerErrorMessage(result: Exclude<ContactPickerResult, { status: "selected" | "cancelled" }>): string {
  if (result.status !== "unavailable") {
    return "No name or phone was shared. Type them below.";
  }
  if (result.errorName === "NotAllowedError" || result.errorName === "SecurityError") {
    return "Contacts permission is blocked. Open Chrome Site settings → Contacts, allow access, and tap again.";
  }
  if (result.errorName === "InvalidStateError") {
    return "Phonebook is already open or busy. Close it and tap again.";
  }
  if (result.errorName === "TypeError") {
    return "This browser couldn't open phonebook fields. You can import a .vcf contact file or type below.";
  }
  return "Direct phonebook is unavailable here. Import a contact file (.vcf) or type the details below.";
}

/** Parses standard vCard (.vcf) text exported/shared from iPhone or Android Contacts. */
export function parseVCard(raw: string): { name: string; phone: string } | null {
  if (!raw.trim()) return null;
  // Unfold RFC 6350 / 2425 line continuations.
  const unfolded = raw.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  let formattedName = "";
  let structuredName = "";
  const phones: string[] = [];

  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const keyPart = line.slice(0, colon).toUpperCase();
    const key = keyPart.split(";")[0];
    const value = line.slice(colon + 1).trim();
    if (!value) continue;

    if (key === "FN" && !formattedName) {
      formattedName = value.replace(/\\([,;\\])/g, "$1").trim();
    } else if (key === "N" && !structuredName) {
      const parts = value.split(";").map((part) => part.replace(/\\([,;\\])/g, "$1").trim());
      const [family, given, middle] = parts;
      structuredName = [given, middle, family].filter(Boolean).join(" ").trim();
    } else if (key === "TEL") {
      const normalized = normalizePhone(value);
      if (normalized) phones.push(normalized);
    }
  }

  const name = formattedName || structuredName;
  const phone = phones[0] ?? "";
  return name || phone ? { name, phone } : null;
}

export async function openNativeContactPicker(): Promise<ContactPickerResult> {
  const picker = getContactPicker();
  if (!picker) return { status: "unavailable" };
  const now = Date.now();
  if (selectingStartedAt > 0 && now - selectingStartedAt < MAX_SELECT_LOCK_MS) {
    return { status: "unavailable", errorName: "InvalidStateError" };
  }

  selectingStartedAt = now;
  try {
    let entries: NativeContact[];
    try {
      // Call synchronously inside the click gesture before awaiting anything else.
      entries = await picker.select(["name", "tel"], { multiple: false });
    } catch (firstError) {
      // Retry with browser-advertised properties only if field validation threw TypeError.
      if (firstError instanceof DOMException && firstError.name === "AbortError") throw firstError;
      if (firstError instanceof Error && firstError.name === "TypeError" && typeof picker.getProperties === "function") {
        const supported = await picker.getProperties();
        const requested = ["name", "tel"].filter((field) => supported.includes(field));
        if (requested.length === 0) return { status: "unavailable", errorName: "TypeError" };
        entries = await picker.select(requested, { multiple: false });
      } else {
        throw firstError;
      }
    }

    const selected = entries?.[0];
    if (!selected) return { status: "cancelled" };

    const name = toStringList(selected.name).map((value) => value.trim()).find(Boolean) ?? "";
    const phone = toStringList(selected.tel).map(normalizePhone).find(Boolean) ?? "";
    return name || phone ? { status: "selected", name, phone } : { status: "empty" };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { status: "cancelled" };
    }
    const errorName = error instanceof DOMException || error instanceof Error ? error.name : undefined;
    return { status: "unavailable", ...(errorName ? { errorName } : {}) };
  } finally {
    selectingStartedAt = 0;
  }
}

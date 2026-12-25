export interface BroadcastRecipientContext {
  fullName?: string | null;
  businessName?: string | null;
}

const PLACEHOLDER_REGEX = /\{\{\s*(firstName|first_name|name|fullName|full_name|ownerName|owner_name|businessName|business_name|storeName|store_name)\s*\}\}/gi;

export const BROADCAST_VARIABLES = [
  { token: "{{firstName}}", label: "First name", example: "Ada" },
  { token: "{{name}}", label: "Full name", example: "Ada Obi" },
  { token: "{{businessName}}", label: "Store name", example: "Corner Market" },
] as const;

export interface BroadcastTemplateDraft {
  id: string;
  label: string;
  title: string;
  content: string;
  priority: 0 | 1;
  actionHref?: string;
}

export const STARTER_BROADCAST_TEMPLATES: readonly BroadcastTemplateDraft[] = [
  {
    id: "check-in",
    label: "Check-in",
    title: "Checking in on {{businessName}}",
    content: "Hi {{firstName}},\n\nJust checking in on {{businessName}}. Let us know if you need any help with sales, stock counts, or backups today.",
    priority: 0,
    actionHref: "/settings/help",
  },
  {
    id: "new-feature",
    label: "New update",
    title: "New update ready",
    content: "Hi {{firstName}},\n\nWe shipped a fresh update to make selling and tracking stock faster at {{businessName}}. Refresh your app when online to get the latest tools.",
    priority: 0,
    actionHref: "/dashboard",
  },
  {
    id: "backup-reminder",
    label: "Backup reminder",
    title: "Quick reminder for {{businessName}}",
    content: "Hello {{firstName}},\n\nRemember to close your day and confirm your backup is synced before leaving {{businessName}} tonight.",
    priority: 0,
    actionHref: "/settings/data",
  },
  {
    id: "maintenance",
    label: "Maintenance",
    title: "Brief online maintenance tonight",
    content: "Hi {{firstName}},\n\nWe are running a quick online update tonight. Your offline sales at {{businessName}} will keep working normally and sync right after.",
    priority: 1,
    actionHref: "",
  },
];

export function getFirstName(fullName?: string | null): string {
  const cleaned = (fullName ?? "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "there";
  return cleaned.split(" ")[0] || "there";
}

export function renderBroadcastTemplate(
  template: string | null | undefined,
  recipient: BroadcastRecipientContext = {},
): string {
  if (!template) return "";
  const fullName = (recipient.fullName ?? "").trim().replace(/\s+/g, " ") || "there";
  const firstName = getFirstName(recipient.fullName);
  const businessName = (recipient.businessName ?? "").trim().replace(/\s+/g, " ") || "your store";

  return template.replace(PLACEHOLDER_REGEX, (_, token: string) => {
    switch (token.toLowerCase()) {
      case "firstname":
      case "first_name":
        return firstName;
      case "name":
      case "fullname":
      case "full_name":
      case "ownername":
      case "owner_name":
        return fullName;
      case "businessname":
      case "business_name":
      case "storename":
      case "store_name":
        return businessName;
      default:
        return "";
    }
  });
}

export function sanitizeInternalActionHref(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  return trimmed;
}

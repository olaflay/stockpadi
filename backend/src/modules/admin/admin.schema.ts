import { HttpError } from "../../shared/errors/http-error.js";
import type { BroadcastAudience } from "../broadcasts/broadcast.service.js";

export type AdminAction =
  | "list_businesses"
  | "get_business"
  | "set_business_status"
  | "resend_approval_email"
  | "soft_delete_business"
  | "restore_business"
  | "publish_broadcast"
  | "list_broadcasts"
  | "list_broadcast_recipients"
  | "get_system_stats";

export interface AdminRequest {
  action: AdminAction;
  businessId?: string;
  status?: "pending" | "verified" | "suspended" | "rejected";
  title?: string;
  content?: string;
  priority?: 0 | 1;
  audience?: BroadcastAudience;
  targetBusinessIds?: string[];
  targetUserIds?: string[];
  actionHref?: string;
  confirmation?: string;
}

const ADMIN_ACTIONS: readonly AdminAction[] = [
  "list_businesses",
  "get_business",
  "set_business_status",
  "resend_approval_email",
  "soft_delete_business",
  "restore_business",
  "publish_broadcast",
  "list_broadcasts",
  "list_broadcast_recipients",
  "get_system_stats",
];

function parseStringArray(value: unknown, fieldName: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new HttpError(400, "INVALID_BODY", `${fieldName} must be an array of strings`);
  }
  return value as string[];
}

export function parseAdminRequest(input: unknown): AdminRequest {
  if (!input || typeof input !== "object") throw new HttpError(400, "INVALID_BODY", "Request body must be an object");
  const body = input as Record<string, unknown>;
  if (!ADMIN_ACTIONS.includes(body.action as AdminAction)) throw new HttpError(400, "INVALID_BODY", "Unknown admin action");
  if (body.businessId !== undefined && typeof body.businessId !== "string") throw new HttpError(400, "INVALID_BODY", "businessId must be a string");
  if (body.title !== undefined && typeof body.title !== "string") throw new HttpError(400, "INVALID_BODY", "title must be a string");
  if (body.content !== undefined && typeof body.content !== "string") throw new HttpError(400, "INVALID_BODY", "content must be a string");
  if (body.actionHref !== undefined && typeof body.actionHref !== "string") throw new HttpError(400, "INVALID_BODY", "actionHref must be a string");
  if (body.confirmation !== undefined && typeof body.confirmation !== "string") throw new HttpError(400, "INVALID_BODY", "confirmation must be a string");

  const statuses = ["pending", "verified", "suspended", "rejected"];
  if (body.status !== undefined && !statuses.includes(String(body.status))) {
    throw new HttpError(400, "INVALID_BODY", "Invalid business status");
  }

  const audiences: readonly BroadcastAudience[] = ["all", "businesses", "users"];
  if (body.audience !== undefined && !audiences.includes(body.audience as BroadcastAudience)) {
    throw new HttpError(400, "INVALID_BODY", "Invalid broadcast audience");
  }

  if (body.priority !== undefined && body.priority !== 0 && body.priority !== 1) {
    throw new HttpError(400, "INVALID_BODY", "priority must be 0 or 1");
  }

  return {
    action: body.action as AdminAction,
    businessId: body.businessId as string | undefined,
    status: body.status as AdminRequest["status"],
    title: typeof body.title === "string" ? body.title.trim() : undefined,
    content: typeof body.content === "string" ? body.content.trim() : undefined,
    priority: body.priority as 0 | 1 | undefined,
    audience: body.audience as BroadcastAudience | undefined,
    targetBusinessIds: parseStringArray(body.targetBusinessIds, "targetBusinessIds"),
    targetUserIds: parseStringArray(body.targetUserIds, "targetUserIds"),
    actionHref: typeof body.actionHref === "string" ? body.actionHref.trim() : undefined,
    confirmation: typeof body.confirmation === "string" ? body.confirmation : undefined,
  };
}

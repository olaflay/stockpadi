import { randomUUID } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { HttpError } from "../../shared/errors/http-error.js";
import { resolveAccountContext } from "../accounts/account-context.js";
import { insertBroadcastRows, insertPlatformBroadcast, type BroadcastInsertRow } from "./broadcast.repository.js";
import { sanitizeInternalActionHref } from "./broadcast-template.js";

export type BroadcastAudience = "all" | "businesses" | "users";

export interface PublishAdminBroadcastInput {
  title?: string;
  content: string;
  priority?: 0 | 1;
  audience?: BroadcastAudience;
  targetBusinessIds?: string[];
  targetUserIds?: string[];
  actionHref?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function publishPlatformBroadcast(db: SupabaseClient, actor: User, content: string) {
  const context = await resolveAccountContext(db, actor);
  if (context.accountType !== "ADMIN") throw new HttpError(403, "FORBIDDEN", "Platform admin access required");
  const normalized = content.trim();
  if (!normalized) throw new HttpError(400, "INVALID_BODY", "Broadcast content is required");
  return insertPlatformBroadcast(db, actor.id, normalized);
}

export async function publishAdminBroadcast(
  db: SupabaseClient,
  actor: User,
  input: PublishAdminBroadcastInput,
): Promise<{ broadcastId: string; batchId: string | null; targetCount: number; audience: BroadcastAudience }> {
  const context = await resolveAccountContext(db, actor);
  if (context.accountType !== "ADMIN") throw new HttpError(403, "FORBIDDEN", "Platform admin access required");

  const content = (input.content ?? "").trim();
  if (!content) throw new HttpError(400, "INVALID_BODY", "Message content is required");
  if (content.length > 1000) throw new HttpError(400, "INVALID_BODY", "Message must be 1,000 characters or fewer");

  const title = (input.title ?? "").trim() || null;
  if (title && title.length > 120) throw new HttpError(400, "INVALID_BODY", "Title must be 120 characters or fewer");

  const priority: 0 | 1 = input.priority === 1 ? 1 : 0;
  const rawHref = (input.actionHref ?? "").trim();
  const actionHref = rawHref ? sanitizeInternalActionHref(rawHref) : null;
  if (rawHref && !actionHref) {
    throw new HttpError(400, "INVALID_BODY", "Action link must be an internal path starting with /");
  }

  const audience: BroadcastAudience = input.audience ?? "all";

  if (audience === "all") {
    const [id] = await insertBroadcastRows(db, [{
      scope: "platform",
      business_id: null,
      recipient_user_id: null,
      sender_scope: "platform",
      title,
      content,
      priority,
      status: "published",
      batch_id: null,
      action_href: actionHref,
      created_by: actor.id,
    }]);
    return { broadcastId: id, batchId: null, targetCount: 1, audience };
  }

  if (audience === "businesses") {
    const ids = [...new Set((input.targetBusinessIds ?? []).filter((id) => typeof id === "string" && UUID_REGEX.test(id)))];
    if (ids.length === 0) {
      throw new HttpError(400, "INVALID_BODY", "Select at least one store");
    }
    const check = await db.from("business_profile").select("id").in("id", ids);
    if (check.error) throw new HttpError(500, "QUERY_FAILED", check.error.message);
    const validIds = ((check.data ?? []) as Array<{ id: string }>).map((row) => row.id);
    if (validIds.length === 0) {
      throw new HttpError(404, "NOT_FOUND", "None of the selected stores were found");
    }

    const batchId = validIds.length > 1 ? randomUUID() : null;
    const rows: BroadcastInsertRow[] = validIds.map((businessId) => ({
      scope: "business",
      business_id: businessId,
      recipient_user_id: null,
      sender_scope: "platform",
      title,
      content,
      priority,
      status: "published",
      batch_id: batchId,
      action_href: actionHref,
      created_by: actor.id,
    }));
    const insertedIds = await insertBroadcastRows(db, rows);
    return { broadcastId: insertedIds[0], batchId, targetCount: insertedIds.length, audience };
  }

  const userIds = [...new Set((input.targetUserIds ?? []).filter((id) => typeof id === "string" && UUID_REGEX.test(id)))];
  if (userIds.length === 0) {
    throw new HttpError(400, "INVALID_BODY", "Select at least one user");
  }
  const checkUsers = await db.from("users").select("id, business_id").in("id", userIds);
  if (checkUsers.error) throw new HttpError(500, "QUERY_FAILED", checkUsers.error.message);
  const validUsers = (checkUsers.data ?? []) as Array<{ id: string; business_id: string | null }>;
  if (validUsers.length === 0) {
    throw new HttpError(404, "NOT_FOUND", "None of the selected users were found");
  }

  const batchId = validUsers.length > 1 ? randomUUID() : null;
  const rows: BroadcastInsertRow[] = validUsers.map((user) => ({
    scope: "direct",
    business_id: user.business_id,
    recipient_user_id: user.id,
    sender_scope: "platform",
    title,
    content,
    priority,
    status: "published",
    batch_id: batchId,
    action_href: actionHref,
    created_by: actor.id,
  }));
  const insertedIds = await insertBroadcastRows(db, rows);
  return { broadcastId: insertedIds[0], batchId, targetCount: insertedIds.length, audience };
}

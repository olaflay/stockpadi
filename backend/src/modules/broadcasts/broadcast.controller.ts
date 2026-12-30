import { authenticateRequest } from "../../middleware/authenticate.js";
import { supabaseAdmin, supabaseForAccessToken } from "../../shared/supabase/client.js";
import { resolveAccountContext } from "../accounts/account-context.js";
import { HttpError } from "../../shared/errors/http-error.js";
import { renderBroadcastTemplate, sanitizeInternalActionHref } from "./broadcast-template.js";

async function loadViewerPersonalization(
  dbAdmin: ReturnType<typeof supabaseAdmin>,
  userId: string,
  businessId: string | null,
): Promise<{ fullName: string | null; businessName: string | null; createdAt: string | null }> {
  if (typeof (dbAdmin as { from?: unknown })?.from !== "function") {
    return { fullName: null, businessName: null, createdAt: null };
  }
  try {
    const [userResult, businessResult] = await Promise.all([
      dbAdmin.from("users").select("full_name, created_at").eq("id", userId).maybeSingle(),
      businessId
        ? dbAdmin.from("business_profile").select("name").eq("id", businessId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    const userData = userResult.data as { full_name?: string | null; created_at?: string | null } | null;
    return {
      fullName: userData?.full_name ?? null,
      businessName: (businessResult.data as { name?: string | null } | null)?.name ?? null,
      createdAt: typeof userData?.created_at === "string" && Number.isFinite(Date.parse(userData.created_at))
        ? userData.created_at
        : null,
    };
  } catch {
    return { fullName: null, businessName: null, createdAt: null };
  }
}

export async function handleBroadcastList(request: Request) {
  const auth = await authenticateRequest(request);
  const db = supabaseForAccessToken(auth.accessToken);
  const dbAdmin = supabaseAdmin();
  const context = await resolveAccountContext(dbAdmin, auth.user);
  const recipient = await loadViewerPersonalization(dbAdmin, auth.user.id, context.businessId);
  const now = new Date().toISOString();
  const url = new URL(request.url);
  const before = url.searchParams.get("before");
  if (before && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(before) || !Number.isFinite(Date.parse(before)))) {
    throw new HttpError(400, "INVALID_CURSOR", "Invalid announcement cursor.");
  }
  // Request-scoped credentials preserve RLS: active platform announcements
  // since account creation, store messages, and direct messages addressed to this user only.
  const platformClause = recipient.createdAt
    ? `and(scope.eq.platform,or(created_at.gte.${recipient.createdAt},start_at.gte.${recipient.createdAt}))`
    : "scope.eq.platform";
  let query = db.from("broadcasts")
    .select("id, scope, title, content, priority, sender_scope, action_href, created_at")
    .eq("status", "published")
    .lte("start_at", now)
    .or("end_at.is.null,end_at.gt." + now)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(51);
  query = context.businessId
    ? query.or(`${platformClause},and(scope.eq.business,business_id.eq.${context.businessId}),and(scope.eq.direct,recipient_user_id.eq.${auth.user.id})`)
    : query.or(`${platformClause},and(scope.eq.direct,recipient_user_id.eq.${auth.user.id})`);
  // The authenticated RLS policy enforces start_at, end_at, business_id, and recipient_user_id visibility.
  // Cursor has both fields so messages with equal timestamps are not lost.
  const beforeId = url.searchParams.get("beforeId");
  if (before && beforeId) {
    if (!/^[0-9a-f-]{36}$/i.test(beforeId)) throw new HttpError(400, "INVALID_CURSOR", "Invalid announcement cursor.");
    query = query.or(`created_at.lt.${before},and(created_at.eq.${before},id.lt.${beforeId})`);
  } else if (before || beforeId) {
    throw new HttpError(400, "INVALID_CURSOR", "Invalid announcement cursor.");
  }
  const result = await query;
  if (result.error) throw new HttpError(500, "QUERY_FAILED", "Announcements could not be loaded.");
  const rows = (result.data ?? []).slice(0, 50) as Array<{
    id: string;
    scope?: string;
    title?: string | null;
    content: string;
    priority?: number;
    sender_scope?: string;
    action_href?: string | null;
    created_at: string;
  }>;
  const broadcasts = rows.map((row) => ({
    id: row.id,
    scope: row.scope ?? "platform",
    title: row.title ? renderBroadcastTemplate(row.title, recipient) : null,
    content: renderBroadcastTemplate(row.content, recipient),
    priority: row.priority === 1 ? 1 : 0,
    sender_scope: row.sender_scope ?? "platform",
    action_href: sanitizeInternalActionHref(row.action_href),
    created_at: row.created_at,
  }));
  const last = broadcasts.at(-1);
  return {
    viewerId: auth.user.id,
    broadcasts,
    nextCursor: result.data && result.data.length > 50 && last ? { before: last.created_at, beforeId: last.id } : null,
  };
}

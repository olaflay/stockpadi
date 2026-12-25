import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "../../shared/errors/http-error.js";

export interface BroadcastInsertRow {
  scope: "platform" | "business" | "direct";
  business_id: string | null;
  recipient_user_id: string | null;
  sender_scope: "platform";
  title: string | null;
  content: string;
  priority: 0 | 1;
  status: "published";
  batch_id: string | null;
  action_href: string | null;
  created_by: string;
}

export interface PlatformBroadcastHistoryItem {
  id: string;
  scope: string;
  title: string | null;
  content: string;
  priority: number;
  status: string;
  action_href: string | null;
  batch_id: string | null;
  target_label: string;
  target_count: number;
  target_names: string[];
  created_at: string;
  created_by?: string;
}

export async function insertPlatformBroadcast(db: SupabaseClient, actorId: string, content: string) {
  const result = await db.from("broadcasts").insert({
    scope: "platform",
    sender_scope: "platform",
    content,
    priority: 0,
    status: "published",
    created_by: actorId,
  }).select("id").single();
  if (result.error) throw new HttpError(500, "INSERT_FAILED", result.error.message);
  return result.data.id;
}

export async function insertBroadcastRows(db: SupabaseClient, rows: BroadcastInsertRow[]): Promise<string[]> {
  if (rows.length === 0) return [];
  const result = await db.from("broadcasts").insert(rows).select("id");
  if (result.error) throw new HttpError(500, "INSERT_FAILED", result.error.message);
  return (result.data ?? []).map((row: { id: string }) => row.id);
}

export async function listPlatformBroadcasts(db: SupabaseClient): Promise<PlatformBroadcastHistoryItem[]> {
  const result = await db
    .from("broadcasts")
    .select("id, scope, business_id, recipient_user_id, sender_scope, title, content, priority, status, batch_id, action_href, created_at, created_by")
    .eq("sender_scope", "platform")
    .order("created_at", { ascending: false })
    .limit(200);
  if (result.error) throw new HttpError(500, "QUERY_FAILED", result.error.message);

  const rows = (result.data ?? []) as Array<{
    id: string;
    scope: string;
    business_id: string | null;
    recipient_user_id: string | null;
    title: string | null;
    content: string;
    priority: number;
    status: string;
    batch_id: string | null;
    action_href: string | null;
    created_at: string;
    created_by?: string;
  }>;

  const businessIds = [...new Set(rows.map((r) => r.business_id).filter((id): id is string => Boolean(id)))];
  const userIds = [...new Set(rows.map((r) => r.recipient_user_id).filter((id): id is string => Boolean(id)))];

  const [businessesRes, usersRes] = await Promise.all([
    businessIds.length > 0
      ? db.from("business_profile").select("id, name").in("id", businessIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }>, error: null }),
    userIds.length > 0
      ? db.from("users").select("id, full_name").in("id", userIds)
      : Promise.resolve({ data: [] as Array<{ id: string; full_name: string }>, error: null }),
  ]);

  const businessNames = new Map<string, string>(
    ((businessesRes.data ?? []) as Array<{ id: string; name: string }>).map((b) => [b.id, b.name]),
  );
  const userNames = new Map<string, string>(
    ((usersRes.data ?? []) as Array<{ id: string; full_name: string }>).map((u) => [u.id, u.full_name]),
  );

  const grouped = new Map<string, PlatformBroadcastHistoryItem>();
  for (const row of rows) {
    const key = row.batch_id ?? row.id;
    const targetName =
      row.scope === "direct"
        ? (row.recipient_user_id ? userNames.get(row.recipient_user_id) ?? "User" : "User")
        : row.scope === "business"
          ? (row.business_id ? businessNames.get(row.business_id) ?? "Store" : "Store")
          : "All stores";

    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        id: row.id,
        scope: row.scope,
        title: row.title,
        content: row.content,
        priority: row.priority ?? 0,
        status: row.status,
        action_href: row.action_href,
        batch_id: row.batch_id,
        target_label: targetName,
        target_count: 1,
        target_names: row.scope === "platform" ? [] : [targetName],
        created_at: row.created_at,
        created_by: row.created_by,
      });
    } else {
      existing.target_count += 1;
      if (row.scope !== "platform" && !existing.target_names.includes(targetName)) {
        existing.target_names.push(targetName);
      }
      existing.target_label =
        existing.scope === "direct"
          ? `${existing.target_count} users`
          : `${existing.target_count} stores`;
    }
  }

  return [...grouped.values()];
}

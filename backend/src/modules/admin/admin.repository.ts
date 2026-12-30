import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "../../shared/errors/http-error.js";
import { queueSyncHints } from "../sync/sync-hints.js";
import { sendEmail } from "../../shared/email/mailer.js";
import { getBrandConfig, renderWelcomeEmail } from "../../shared/email/email-templates.js";

export async function listBusinesses(db: SupabaseClient, actorId?: string) {
  const businesses = await db.from("business_profile").select("id, name, business_type, currency, is_active, status, deleted_at, created_at").order("created_at", { ascending: false });
  if (businesses.error) throw new HttpError(500, "QUERY_FAILED", businesses.error.message);
  const owners = await db.from("users").select("id, business_id, full_name").eq("account_type", "BUSINESS_OWNER");
  if (owners.error) throw new HttpError(500, "QUERY_FAILED", owners.error.message);
  const authUsers = await listAllAuthUsers(db);
  const result = (businesses.data ?? []).map((business) => {
    const owner = owners.data?.find((candidate) => candidate.business_id === business.id);
    return {
      ...business,
      owner_name: owner?.full_name ?? "Unknown Owner",
      owner_email: owner ? authUsers.get(owner.id)?.email ?? null : null,
    };
  });
  if (actorId) {
    await writePlatformAudit(db, actorId, "list_businesses", "business_profile", null, null, { count: result.length });
  }
  return result;
}

export async function getBusiness(db: SupabaseClient, actorId: string, businessId: string) {
  const result = await db.from("business_profile").select("id, name, business_type, currency, status, is_active, deleted_at, branding, created_at, updated_at").eq("id", businessId).maybeSingle();
  if (result.error) throw new HttpError(500, "QUERY_FAILED", result.error.message);
  if (!result.data) return null;

  const owner = await db.from("users").select("id, full_name, is_active, email_verified").eq("business_id", businessId).eq("account_type", "BUSINESS_OWNER").maybeSingle();
  const branches = await db.from("branches").select("id, name, address, is_active").eq("business_id", businessId);
  const productsCount = await db.from("products").select("id", { count: "exact", head: true }).eq("business_id", businessId);
  const workersCount = await db.from("users").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("account_type", "WORKER");

  await writePlatformAudit(db, actorId, "get_business", "business_profile", businessId, businessId);

  const authOwner = owner.data?.id ? await db.auth.admin.getUserById(owner.data.id) : null;
  return {
    ...result.data,
    owner_name: owner.data?.full_name ?? "Unknown Owner",
    owner_id: owner.data?.id ?? null,
    owner_email: authOwner?.data.user?.email ?? null,
    owner_email_verified: owner.data?.email_verified ?? null,
    branches: branches.data ?? [],
    branch_count: branches.data?.length ?? 0,
    product_count: productsCount.count ?? 0,
    worker_count: workersCount.count ?? 0,
  };
}

export async function getSystemStats(db: SupabaseClient, actorId?: string) {
  const businesses = await db.from("business_profile").select("id, status, is_active");
  if (businesses.error) throw new HttpError(500, "QUERY_FAILED", businesses.error.message);
  const allBusinesses = businesses.data ?? [];
  const total = allBusinesses.length;
  const verified = allBusinesses.filter((b) => b.status === "verified" || b.is_active).length;
  const suspended = allBusinesses.filter((b) => b.status === "suspended" || !b.is_active).length;
  const pending = allBusinesses.filter((b) => b.status === "pending").length;

  const totalUsers = await db.from("users").select("id", { count: "exact", head: true });
  const totalProducts = await db.from("products").select("id", { count: "exact", head: true });
  const totalBroadcasts = await db.from("broadcasts").select("id", { count: "exact", head: true }).eq("sender_scope", "platform");

  if (actorId) {
    await writePlatformAudit(db, actorId, "get_system_stats", "platform", null, null);
  }

  return {
    total_tenants: total,
    verified_tenants: verified,
    suspended_tenants: suspended,
    pending_tenants: pending,
    total_users: totalUsers.count ?? 0,
    total_products: totalProducts.count ?? 0,
    total_broadcasts: totalBroadcasts.count ?? 0,
    status: "healthy",
    checked_at: new Date().toISOString(),
  };
}

export async function setBusinessStatus(db: SupabaseClient, actorId: string, businessId: string, status: NonNullable<AdminRequestStatus>) {
  const rpcResult = await db.rpc("platform_set_business_status", {
    p_business_id: businessId,
    p_status: status,
    p_actor_id: actorId,
    p_metadata: { status },
  });
  if (rpcResult.error) {
    if (rpcResult.error.message?.includes("BUSINESS_NOT_FOUND")) {
      throw new HttpError(404, "NOT_FOUND", "Business not found");
    }
    throw new HttpError(500, "UPDATE_FAILED", rpcResult.error.message);
  }
  await queueSyncHints(businessId, [null]);
}

export async function softDeleteBusiness(db: SupabaseClient, actorId: string, businessId: string) {
  const result = await db.rpc("platform_soft_delete_business", { p_business_id: businessId, p_actor_id: actorId });
  if (result.error) {
    if (result.error.message?.includes("BUSINESS_NOT_FOUND")) throw new HttpError(404, "NOT_FOUND", "Business not found");
    if (result.error.message?.includes("BUSINESS_ALREADY_DELETED")) throw new HttpError(409, "ALREADY_DELETED", "This business is already removed.");
    throw new HttpError(500, "UPDATE_FAILED", "Business access could not be removed.");
  }
  await queueSyncHints(businessId, [null]);
}

export async function restoreBusiness(db: SupabaseClient, actorId: string, businessId: string) {
  const result = await db.rpc("platform_restore_business", { p_business_id: businessId, p_actor_id: actorId });
  if (result.error) {
    if (result.error.message?.includes("BUSINESS_NOT_FOUND")) throw new HttpError(404, "NOT_FOUND", "Business not found");
    if (result.error.message?.includes("BUSINESS_NOT_DELETED")) throw new HttpError(409, "NOT_DELETED", "This business is not removed.");
    throw new HttpError(500, "UPDATE_FAILED", "Business access could not be restored.");
  }
  await queueSyncHints(businessId, [null]);
}

export async function sendBusinessApprovalEmail(db: SupabaseClient, businessId: string): Promise<boolean> {
  const business = await db.from("business_profile").select("name").eq("id", businessId).maybeSingle();
  const owner = await db.from("users").select("id, full_name").eq("business_id", businessId).eq("account_type", "BUSINESS_OWNER").maybeSingle();
  if (business.error || owner.error || !business.data || !owner.data) return false;
  const authOwner = await db.auth.admin.getUserById(owner.data.id);
  const email = authOwner.data.user?.email;
  if (authOwner.error || !email) return false;
  try {
    await sendEmail({ to: email, ...renderWelcomeEmail(owner.data.full_name, business.data.name) });
    return true;
  } catch (error) {
    console.error("Approval welcome email delivery failed", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

/**
 * Send one idempotent personalized direct message addressed strictly to the
 * approved business owner when their account is verified by an admin.
 */
export async function sendBusinessApprovalMessage(db: SupabaseClient, actorId: string, businessId: string): Promise<boolean> {
  try {
    const owner = await db
      .from("users")
      .select("id")
      .eq("business_id", businessId)
      .eq("account_type", "BUSINESS_OWNER")
      .eq("is_active", true)
      .maybeSingle();
    if (owner.error || !owner.data?.id) return false;

    const brandName = getBrandConfig().displayName.trim();
    const title = brandName ? `Welcome to ${brandName}, {{firstName}}` : "Welcome aboard, {{firstName}}";
    const content = [
      "Congratulations, {{firstName}}. Your store {{businessName}} has been verified and is ready to use.",
      "Start by adding your products or recording your first sale. Everything saves offline on your device and syncs automatically once you connect.",
    ].join("\n\n");

    const { error } = await db.from("broadcasts").upsert(
      {
        scope: "direct",
        business_id: businessId,
        recipient_user_id: owner.data.id,
        sender_scope: "platform",
        title,
        content,
        priority: 0,
        status: "published",
        action_href: "/products",
        system_key: `owner_welcome:${businessId}:${owner.data.id}`,
        created_by: actorId,
      },
      { onConflict: "system_key", ignoreDuplicates: true },
    );
    if (error) {
      if (error.code === "23505") return true;
      console.error("Approval welcome message insert failed", error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Approval welcome message delivery failed", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

async function listAllAuthUsers(db: SupabaseClient) {
  const users = new Map<string, { email?: string }>();
  for (let page = 1; ; page++) {
    const result = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (result.error) throw new HttpError(500, "AUTH_QUERY_FAILED", result.error.message);
    for (const user of result.data.users) users.set(user.id, { email: user.email });
    if (result.data.users.length < 1000) break;
  }
  return users;
}

export async function listBroadcastRecipients(db: SupabaseClient) {
  const [businessesRes, usersRes, authUsers] = await Promise.all([
    db
      .from("business_profile")
      .select("id, name, status, is_active, deleted_at")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    db
      .from("users")
      .select("id, full_name, business_id, account_type, is_active")
      .in("account_type", ["BUSINESS_OWNER", "WORKER"])
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
    listAllAuthUsers(db),
  ]);
  if (businessesRes.error) throw new HttpError(500, "QUERY_FAILED", businessesRes.error.message);
  if (usersRes.error) throw new HttpError(500, "QUERY_FAILED", usersRes.error.message);

  const businessRows = (businessesRes.data ?? []) as Array<{
    id: string;
    name: string;
    status: string;
    is_active: boolean;
  }>;
  const businessMap = new Map(businessRows.map((b) => [b.id, b.name]));
  const userRows = (usersRes.data ?? []) as Array<{
    id: string;
    full_name: string;
    business_id: string | null;
    account_type: string;
    is_active: boolean;
  }>;

  const businesses = businessRows.map((business) => {
    const owner = userRows.find((u) => u.business_id === business.id && u.account_type === "BUSINESS_OWNER");
    return {
      id: business.id,
      name: business.name,
      status: business.status,
      is_active: business.is_active,
      owner_name: owner?.full_name ?? "Store owner",
      owner_email: owner ? authUsers.get(owner.id)?.email ?? null : null,
    };
  });

  const users = userRows
    .filter((u) => !u.business_id || businessMap.has(u.business_id))
    .map((u) => ({
      id: u.id,
      full_name: u.full_name,
      email: authUsers.get(u.id)?.email ?? null,
      account_type: u.account_type,
      business_id: u.business_id,
      business_name: u.business_id ? businessMap.get(u.business_id) ?? null : null,
    }));

  return { businesses, users };
}

export async function writePlatformAudit(
  db: SupabaseClient,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string | null = null,
  businessId: string | null = null,
  metadata: Record<string, unknown> = {}
) {
  const table = db.from("platform_audit_logs");
  if (typeof table?.insert !== "function") return;
  const result = await table.insert({
    actor_user_id: actorId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    business_id: businessId,
    metadata,
  });
  if (result?.error) throw new HttpError(500, "AUDIT_FAILED", result.error.message);
}

type AdminRequestStatus = "pending" | "verified" | "suspended" | "rejected";

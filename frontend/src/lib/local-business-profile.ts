import { db, BUSINESS_PROFILE_SINGLETON_ID } from "@/lib/db";
import { getLocalBusinessId } from "@/lib/local-tenant";

export async function getBusinessProfile(businessId: string | null | undefined) {
  // Older builds could relabel the singleton during login. Its fields cannot
  // establish ownership. Keep the old row intact and refresh from the server.
  if (!businessId || businessId === BUSINESS_PROFILE_SINGLETON_ID) return null;
  const profile = await db.businessProfile.get(businessId);
  return profile?.businessId === businessId ? profile : null;
}

export async function getActiveBusinessProfile() {
  return getBusinessProfile(await getLocalBusinessId());
}

export async function cacheServerBusinessProfile(businessId: string, profile: Record<string, unknown>) {
  const name = profile.name;
  if (profile.id !== businessId || typeof name !== "string") return false;
  await db.transaction("rw", db.businessProfile, async () => {
    const existing = await getBusinessProfile(businessId);
    await db.businessProfile.put({
      id: businessId,
      businessId,
      name,
      businessTypeId: typeof profile.business_type === "string" ? profile.business_type : "general_retail",
      currency: typeof profile.currency === "string" ? profile.currency : "NGN",
      ...(existing?.whatsappNumber !== undefined && { whatsappNumber: existing.whatsappNumber }),
      ...(typeof profile.owing_message_template === "string" && { owingMessageTemplate: profile.owing_message_template }),
    });
  });
  return true;
}

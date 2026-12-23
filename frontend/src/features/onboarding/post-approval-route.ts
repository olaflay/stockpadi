import { db } from "@/lib/db";

const ONBOARDING_DONE_PREFIX = "stockpadi.onboarding-done.v1:";

export function onboardingDoneKey(businessId: string): string {
  return `${ONBOARDING_DONE_PREFIX}${businessId}`;
}

export function isOnboardingDone(businessId?: string | null): boolean {
  if (!businessId || typeof window === "undefined") return false;
  return window.localStorage.getItem(onboardingDoneKey(businessId)) === "1";
}

export function markOnboardingDone(businessId?: string | null): void {
  if (!businessId || typeof window === "undefined") return;
  window.localStorage.setItem(onboardingDoneKey(businessId), "1");
}

export interface PostLoginRouteInput {
  accountType: "ADMIN" | "BUSINESS_OWNER" | "WORKER";
  businessId?: string;
  businessStatus?: string;
  emailVerified?: boolean;
  reviewRoute?: string | null;
}

/**
 * Routes newly approved owners to `/onboarding` on their first entry only.
 * Returning owners (onboarding done, or existing products/sales), workers,
 * and admins always go straight to their workspace.
 */
export async function resolvePostLoginDestination(input: PostLoginRouteInput): Promise<string> {
  if (input.accountType === "ADMIN") return input.reviewRoute ?? "/admin";
  if (input.accountType === "WORKER") return "/dashboard";
  if (input.emailVerified === false) return "/verify-email";
  if (input.businessStatus !== "verified") return "/pending-approval";
  if (!input.businessId || isOnboardingDone(input.businessId)) return "/dashboard";

  const [productCount, saleCount] = await Promise.all([
    db.products.where("businessId").equals(input.businessId).count().catch(() => 0),
    db.sales.where("businessId").equals(input.businessId).count().catch(() => 0),
  ]);
  if (productCount > 0 || saleCount > 0) {
    markOnboardingDone(input.businessId);
    return "/dashboard";
  }
  return "/onboarding";
}

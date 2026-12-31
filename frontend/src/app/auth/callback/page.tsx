"use client";

export const dynamic = "force-dynamic";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { db } from "@/lib/db";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { startSession } from "@/features/auth/session";
import type { CurrentUser } from "@/features/auth/use-current-user";
import { WORKER_CAPABILITIES, type WorkerCapability } from "@/features/auth/authorization";
import { resolvePostLoginDestination } from "@/features/onboarding/post-approval-route";
import { Skeleton } from "@/components/ui/Skeleton";
import { BackendError, callBackend } from "@/features/auth/backend-client";

/**
 * Landing point for "Continue with Google" from the login screen.
 * Must be a client page, not a server route: the rest of the app reads its
 * Supabase session from the browser client's localStorage (see lib/supabase.ts),
 * while a server route can only exchange the OAuth code into a cookie-based
 * session the browser client never sees. Letting the client SDK's own
 * detectSessionInUrl pick up the code here keeps both in the same store.
 *
 * This route must be rendered dynamically because it depends on browser-side
 * OAuth state and cannot be statically generated during build time.
 */
export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      router.replace("/login?error=auth_callback_failed");
      return;
    }

    supabase.auth.getUser().then(async ({ data, error }) => {
      if (error || !data.user) {
        router.replace("/login?error=auth_callback_failed");
        return;
      }

      type Profile = {
        id: string;
        full_name: string;
        role: string;
        is_active: boolean;
        account_type?: "ADMIN" | "BUSINESS_OWNER" | "WORKER";
        email_verified?: boolean;
      };
      let profile: Profile | null = null;
      let accountType: "ADMIN" | "BUSINESS_OWNER" | "WORKER" = "WORKER";
      let accountState: string | undefined;
      let businessStatus: string | undefined;
      let permissions: WorkerCapability[] = [];
      let branchIds: string[] = [];
      let businessId: string | undefined;
      try {
        const context = await callBackend<{
          accountType?: "ADMIN" | "BUSINESS_OWNER" | "WORKER";
          accountState?: string;
          businessStatus?: string;
          profile: Profile;
          permissions?: string[];
          branchIds?: string[];
          businessId?: string;
        }>("account-context", {});
        profile = context.profile;
        accountType = context.accountType ?? profile.account_type ?? "WORKER";
        accountState = context.accountState;
        businessStatus = context.businessStatus;
        permissions = (context.permissions ?? []).filter((permission): permission is WorkerCapability =>
          (WORKER_CAPABILITIES as readonly string[]).includes(permission)
        );
        branchIds = context.branchIds ?? [];
        businessId = context.businessId;
      } catch (err) {
        if (err instanceof BackendError && (err.code === "ACCOUNT_NOT_APPROVED" || err.message?.includes("not approved") || err.message?.includes("wait for approval"))) {
          await supabase.auth.signOut().catch(() => {});
          router.replace("/login?error=account_not_approved");
          return;
        }
        profile = null;
      }

      if (!profile || !profile.is_active) {
        // Authenticated with Google but no account exists for
        // this email — send them to create one instead of stranding them.
        await supabase.auth.signOut().catch(() => {});
        router.replace("/register?error=no_account");
        return;
      }

      const emailVerified = profile.email_verified ?? false;
      const currentUser: CurrentUser = {
        id: profile.id,
        fullName: profile.full_name,
        emailVerified,
        accountType,
        permissions,
        businessId,
        branchIds,
        businessStatus,
      };
      await db.localUsers.put({
        id: profile.id,
        fullName: profile.full_name,
        accountType,
        permissions,
        businessId,
        branchIds,
        isActive: profile.is_active,
        emailVerified,
        businessStatus,
        updatedAt: new Date().toISOString(),
      });
      if (businessId) await setLocalBusinessId(businessId);
      await startSession(profile.id, currentUser);

      if (accountState === "REGISTERED_UNVERIFIED") {
        router.replace("/verify-email");
        return;
      }
      if (accountState === "EMAIL_VERIFIED_PENDING_ADMIN" || accountState === "PENDING_ADMIN_APPROVAL") {
        router.replace("/pending-approval");
        return;
      }
      const destination = await resolvePostLoginDestination({
        accountType,
        businessId,
        businessStatus,
        emailVerified,
      });
      router.replace(destination);
    });
  }, [router]);

  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-center gap-4 px-6 max-w-md mx-auto">
      <Skeleton className="h-16 w-16 rounded-2xl" />
      <Skeleton className="h-4 w-48" />
    </div>
  );
}

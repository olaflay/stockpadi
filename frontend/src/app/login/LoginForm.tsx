"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { db } from "@/lib/db";
import { startSession } from "@/features/auth/session";
import type { CurrentUser } from "@/features/auth/use-current-user";
import { WORKER_CAPABILITIES, type WorkerCapability } from "@/features/auth/authorization";
import { useOnlineStatus } from "@/lib/use-online-status";
import { RippleButton } from "@/components/ui/Ripple";
import { GoogleIcon } from "@/components/ui/GoogleIcon";
import { WelcomeIllustration } from "@/components/illustrations/WelcomeIllustration";
import { TextInput } from "@/components/ui/TextInput";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AuthErrorBanner, AuthOfflineBanner, PasswordInput } from "@/components/auth/AuthFormParts";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { BackendError, callBackend } from "@/features/auth/backend-client";
import { removeLegacyTestUser } from "@/features/auth/legacy-cleanup";
import { useScrollToError } from "@/hooks/use-scroll-to-error";
import { GOOGLE_AUTH_ENABLED } from "@/features/auth/auth-config";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { useAuthFieldVisibility } from "@/hooks/use-auth-field-visibility";
import { adminReviewRoute } from "@/features/auth/admin-review-route";
import { resolvePostLoginDestination } from "@/features/onboarding/post-approval-route";

export default function LoginForm() {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const formRegionRef = useRef<HTMLDivElement>(null);
  useAuthFieldVisibility(formRegionRef);

  const errorRef = useScrollToError<HTMLDivElement>(error);

  useEffect(() => {
    void removeLegacyTestUser();
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "account_not_approved") {
      queueMicrotask(() => {
        setIsApprovalModalOpen(true);
        setError("Account is not approved. Please wait for approval.");
      });
    }
  }, []);

  async function handleSignIn() {
    setError(null);
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    if (!isOnline) {
      setError("Sign-in needs an internet connection.");
      return;
    }

    setBusy(true);
    try {
      const supabase = getSupabase();
      if (!supabase) throw new Error("Supabase is not configured.");
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError || !signInData.user) {
        setError("Incorrect email or password.");
        return;
      }
      const context = await callBackend<{
        accountType: "ADMIN" | "BUSINESS_OWNER" | "WORKER";
        accountState?: "REGISTERED_UNVERIFIED" | "EMAIL_VERIFIED_PENDING_ADMIN" | "PENDING_ADMIN_APPROVAL" | "FULLY_ACTIVATED" | "SUSPENDED" | "REJECTED";
        businessId?: string;
        businessStatus?: string;
        branchIds?: string[];
        profile: {
          id: string;
          full_name: string;
          role: string;
          account_type: "ADMIN" | "BUSINESS_OWNER" | "WORKER";
          is_active: boolean;
          email_verified?: boolean;
        };
        permissions: string[];
      }>("account-context", {});
      const profile = context.profile;
      const currentUser: CurrentUser = {
        id: profile.id,
        fullName: profile.full_name,
        emailVerified: profile.email_verified ?? false,
        accountType: context.accountType,
        permissions: (context.permissions ?? []).filter((permission): permission is WorkerCapability =>
          (WORKER_CAPABILITIES as readonly string[]).includes(permission)
        ),
        businessId: context.businessId,
        branchIds: context.branchIds ?? [],
        businessStatus: context.businessStatus,
      };
      await db.localUsers.put({
        id: profile.id,
        businessId: context.businessId,
        branchIds: context.branchIds ?? [],
        fullName: profile.full_name,
        accountType: context.accountType,
        permissions: context.permissions,
        isActive: profile.is_active,
        emailVerified: profile.email_verified ?? false,
        businessStatus: context.businessStatus,
        updatedAt: new Date().toISOString(),
      });
      if (context.businessId) {
        await setLocalBusinessId(context.businessId);
      }
      await startSession(profile.id, currentUser);
      const state = context.accountState;
      if (state === "REGISTERED_UNVERIFIED") {
        router.replace("/verify-email");
        return;
      }
      if (state === "EMAIL_VERIFIED_PENDING_ADMIN" || state === "PENDING_ADMIN_APPROVAL") {
        router.replace("/pending-approval");
        return;
      }
      const review = adminReviewRoute(new URLSearchParams(window.location.search).get("review"));
      const destination = await resolvePostLoginDestination({
        accountType: profile.account_type,
        businessId: context.businessId,
        businessStatus: context.businessStatus,
        emailVerified: profile.email_verified ?? false,
        reviewRoute: review,
      });
      router.replace(destination);
    } catch (err) {
      if (err instanceof BackendError && (err.code === "ACCOUNT_NOT_APPROVED" || err.message?.includes("not approved") || err.message?.includes("wait for approval"))) {
        const supabase = getSupabase();
        if (supabase) {
          await supabase.auth.signOut().catch(() => {});
        }
        setIsApprovalModalOpen(true);
        setError("Account is not approved. Please wait for approval.");
      } else if (err instanceof BackendError && err.status === 403) {
        setError(err.message || "This Worker account is not active for business operations.");
      } else if (err instanceof BackendError && err.status === 401) {
        setError("Your session expired. Please sign in again.");
      } else {
        setError("Could not sign in. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    if (!isOnline) {
      setError("Sign-in needs an internet connection.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setError("This device is not connected to a server yet. Ask an admin to finish setup.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;

    setBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (oauthError) throw oauthError;
    } catch {
      setError("Google sign-in didn't work. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div className="auth-viewport mx-auto flex w-full max-w-md flex-col">
      <div className="flex shrink-0 flex-col items-center gap-3 px-6 pt-8 pb-5 text-center">
        <div
          className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-container text-on-brand-container"
          aria-hidden
        >
          <WelcomeIllustration className="h-11 w-11" />
        </div>
        <div className="flex flex-col gap-0.5">
          <h1 className="text-[length:var(--font-size-title-lg)] font-bold tracking-tight text-on-surface">
            Welcome back
          </h1>
          <p className="text-sm text-on-surface-muted">
            Sign in to manage your shop
          </p>
        </div>
      </div>

      <div ref={formRegionRef} data-auth-scroll-region className="auth-scroll-region px-5 pb-8 sm:px-6">
        {!isOnline && <AuthOfflineBanner message="Sign-in needs a connection. Your details will stay here." />}
        {error && <AuthErrorBanner ref={errorRef} id="login-form-error" message={error} />}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSignIn();
          }}
          className="flex flex-col gap-4"
        >
          {GOOGLE_AUTH_ENABLED && (
            <>
              <RippleButton
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busy}
                className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-surface-container px-5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-high disabled:opacity-50"
              >
                <GoogleIcon />
                Continue with Google
              </RippleButton>

              <div className="flex w-full items-center gap-3 opacity-60">
                <hr className="flex-1 border-outline-variant/40" />
                <span className="text-xs font-medium text-on-surface-muted">or</span>
                <hr className="flex-1 border-outline-variant/40" />
              </div>
            </>
          )}

          <div className="flex flex-col gap-3 rounded-2xl bg-surface-container p-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-on-surface-muted">
                Email address
              </span>
              <TextInput
                id="login-email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                autoCapitalize="none"
                inputMode="email"
                enterKeyHint="next"
                aria-describedby={error ? "login-form-error" : undefined}
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="login-password" className="text-xs font-semibold text-on-surface-muted">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-brand-accent no-underline hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                id="login-password"
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
                enterKeyHint="done"
                ariaDescribedBy={error ? "login-form-error" : undefined}
              />
            </div>
          </div>

          <RippleButton
            id="login-submit"
            type="submit"
            disabled={busy}
            className="min-h-12 w-full rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
          >
            {busy ? "Signing in…" : "Sign in"}
          </RippleButton>

          <Link
            href="/register"
            className="flex min-h-11 items-center justify-center rounded-full text-center text-sm font-semibold text-brand-accent hover:underline"
          >
            Create a business account
          </Link>
        </form>
      </div>

      <ConfirmDialog
        isOpen={isApprovalModalOpen}
        onClose={() => setIsApprovalModalOpen(false)}
        onConfirm={() => setIsApprovalModalOpen(false)}
        title="Account pending review"
        description="Your registration has been submitted and is awaiting administrator approval. You will be able to sign in once verified."
        confirmLabel="Got it"
        variant="warning"
        hideCancelButton
        icon={<Clock size={22} />}
      />
    </div>
  );
}

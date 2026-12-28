"use client";

/**
 * /pending-approval — Pending admin review lobby.
 *
 * Shown when the business is awaiting admin approval (accountState
 * EMAIL_VERIFIED_PENDING_ADMIN or legacy PENDING_ADMIN_APPROVAL).
 * NOT wrapped in AuthProvider — operates outside the authenticated app shell.
 *
 * Email verification is issued during registration. This page is shown after
 * the owner has verified their email and is waiting for business approval:
 *
 * Guard logic:
 *   - No local session → redirect to /login
 *   - businessStatus='verified' + emailVerified=true → redirect to /dashboard
 *   - businessStatus='verified' + emailVerified=false → redirect to /verify-email
 *   - Otherwise (business still pending) → stay here and poll
 *
 * Polling: every 60 seconds, calls account-context backend to detect approval.
 * When approved (businessStatus flips to 'verified'):
 *   - if the email is already verified → go straight to /dashboard
 *   - otherwise → the code email is in the owner's inbox; go to /verify-email
 */

import { useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { CheckCircle2, Clock, Mail } from "lucide-react";
import { db, SESSION_SINGLETON_ID } from "@/lib/db";
import { RippleButton } from "@/components/ui/Ripple";
import { AuthShell } from "@/components/auth/AuthShell";
import { getBrandingConfig } from "@/config/branding";
import { signOut } from "@/features/auth/logout";
import { callBackend, BackendError } from "@/features/auth/backend-client";
import { Skeleton } from "@/components/ui/Skeleton";
import { setLocalBusinessId } from "@/lib/local-tenant";
import { resolvePostLoginDestination } from "@/features/onboarding/post-approval-route";

const POLL_INTERVAL_MS = 60_000;

export default function PendingApprovalPage() {
  const router = useRouter();
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resolved = useLiveQuery(async () => {
    const session = await db.session.get(SESSION_SINGLETON_ID);
    if (!session) return { kind: "no-session" as const };
    if (new Date(session.expiresAt).getTime() < Date.now()) return { kind: "expired" as const };
    const user = await db.localUsers.get(session.userId);
    if (!user) return { kind: "no-session" as const };
    return { kind: "active" as const, user };
  }, []);

  // Poll the backend for status change and update IndexedDB on approval.
  // Once businessStatus flips to 'verified', route based on the server's
  // email status. The normal flow verifies email before reaching this page.
  const checkApprovalStatus = useCallback(async () => {
    try {
      const context = await callBackend<{
        accountType: string;
        accountState?: string;
        businessId?: string;
        businessStatus?: string;
        profile: { id: string; full_name: string; email_verified?: boolean; is_active: boolean };
        permissions: string[];
        branchIds?: string[];
      }>("account-context", {});

      if (context.businessStatus === "verified") {
        const emailVerified = context.profile.email_verified === true;
        // Approved! Update IndexedDB and move forward based on email status.
        await db.localUsers.update(context.profile.id, {
          businessStatus: "verified",
          emailVerified,
          updatedAt: new Date().toISOString(),
        });
        if (context.businessId) {
          await setLocalBusinessId(context.businessId);
        }
        const destination = await resolvePostLoginDestination({
          accountType: "BUSINESS_OWNER",
          businessId: context.businessId,
          businessStatus: "verified",
          emailVerified,
        });
        router.replace(destination);
        return;
      }
    } catch (error) {
      if (error instanceof BackendError && (error.code === "ACCOUNT_SUSPENDED" || error.code === "ACCOUNT_REJECTED")) {
        // Sign out and show them the login page with the error
        await signOut();
        router.replace(`/login?error=${error.code.toLowerCase()}`);
      }
      // Other errors (network, etc.) — silently ignore, will retry on next poll
    }
  }, [router]);

  // Routing guards
  useEffect(() => {
    if (!resolved) return;
    if (resolved.kind === "no-session" || resolved.kind === "expired") {
      router.replace("/login?force=true");
      return;
    }
    const { user } = resolved;
    // Already approved — move forward based on email status.
    // The normal flow verifies email before approval. Keep the legacy route
    // for accounts that were created under the previous ordering.
    if (user.businessStatus === "verified") {
      void resolvePostLoginDestination({
        accountType: "BUSINESS_OWNER",
        businessId: user.businessId,
        businessStatus: "verified",
        emailVerified: user.emailVerified,
      }).then((destination) => router.replace(destination));
      return;
    }
    // Still pending — stay on this page regardless of email-status.
  }, [resolved, router]);

  // Start polling when the page mounts and the business is still pending
  useEffect(() => {
    if (!resolved || resolved.kind !== "active") return;
    if (resolved.user.businessStatus === "verified") return;

    // First check immediately (without delay) then on interval
    void checkApprovalStatus();

    pollTimerRef.current = setInterval(() => {
      void checkApprovalStatus();
    }, POLL_INTERVAL_MS);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [resolved, checkApprovalStatus]);

  if (!resolved || resolved.kind !== "active") {
    return (
      <AuthShell
        title="Under review"
        subtitle="Checking your store approval status..."
      >
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Under review"
      subtitle="Your email is verified. We are reviewing your store profile now. Approval usually takes under 24 hours."
      badge={
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-warning-container text-on-warning-container" aria-hidden>
          <Clock size={28} />
        </div>
      }
      footer={
        <RippleButton
          type="button"
          onClick={async () => {
            await signOut();
            router.replace("/login?force=true");
          }}
          className="inline-flex min-h-[var(--touch-target-min)] items-center justify-center rounded-full px-4 text-sm font-semibold text-brand-accent hover:underline"
        >
          Sign out / Switch account
        </RippleButton>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Progress indicator */}
        <div className="flex items-center gap-2 text-[length:var(--font-size-caption)] text-on-surface-muted">
          <div className="flex items-center gap-1.5 opacity-60">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-accent text-brand-accent-contrast">
              <CheckCircle2 className="h-3 w-3" />
            </span>
            <span className="line-through">Account</span>
          </div>
          <div className="h-px flex-1 bg-brand-accent/40" />
          <div className="flex items-center gap-1.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-accent text-[length:var(--font-size-caption)] font-bold text-brand-accent-contrast">2</span>
            <span className="font-semibold text-brand-accent">Approval</span>
          </div>
          <div className="h-px flex-1 bg-outline-variant/40" />
          <div className="flex items-center gap-1.5 opacity-45">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-container-high text-[length:var(--font-size-caption)] font-bold">3</span>
            <span>Start</span>
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-2xl bg-surface-container p-5">
          {/* Checklist */}
          <div className="flex flex-col gap-2.5 text-left">
            <div className="flex items-center gap-2.5 text-[length:var(--font-size-body)]">
              <CheckCircle2 size={16} className="shrink-0 text-success" aria-hidden />
              <span className="text-on-surface">Account created</span>
            </div>
            <div className="flex items-center gap-2.5 text-[length:var(--font-size-body)]">
              <CheckCircle2 size={16} className="shrink-0 text-success" aria-hidden />
              <span className="text-on-surface">Email verified</span>
            </div>
            <div className="flex items-center gap-2.5 text-[length:var(--font-size-body)]">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-warning-container text-[10px] font-bold text-on-warning-container" aria-hidden>3</span>
              <span className="text-on-surface-muted">Waiting for admin approval</span>
            </div>
          </div>

          {getBrandingConfig().supportEmail && (
            <div className="flex items-start gap-3 rounded-xl bg-surface-container-low px-4 py-3 text-left">
              <Mail size={16} className="mt-0.5 shrink-0 text-brand-accent" aria-hidden />
              <p className="text-[length:var(--font-size-body)] leading-snug text-on-surface-muted">
                Need help? Email{" "}
                <a
                  href={`mailto:${getBrandingConfig().supportEmail}`}
                  className="font-semibold text-brand-accent hover:underline"
                >
                  {getBrandingConfig().supportEmail}
                </a>
              </p>
            </div>
          )}

          <p className="text-center text-[length:var(--font-size-caption)] text-on-surface-muted">
            This page checks for approval automatically every minute.
          </p>
        </div>
      </div>
    </AuthShell>
  );
}

"use client";

/**
 * /verify-email — Verify a business owner's email address.
 *
 * The verification code email is issued during registration. A manual
 * "Send again" inside the OTP card is available if it was lost.
 *
 * Guard logic:
 *   - No local session → redirect to /login
 *   - Session + emailVerified=true + businessStatus='verified' → /dashboard
 *   - Session + emailVerified=true + not verified → /pending-approval
 *   - Otherwise: show the OTP card to complete verification.
 *
 * On successful verification: IndexedDB is updated (emailVerified=true) and
 * the page routes forward based on business status.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { MailCheck } from "lucide-react";
import { db, SESSION_SINGLETON_ID } from "@/lib/db";
import { AuthShell } from "@/components/auth/AuthShell";
import { EmailVerificationCard } from "@/features/auth/EmailVerificationCard";
import { signOut } from "@/features/auth/logout";
import { Skeleton } from "@/components/ui/Skeleton";
import { resolvePostLoginDestination } from "@/features/onboarding/post-approval-route";

export default function VerifyEmailPage() {
  const router = useRouter();

  const resolved = useLiveQuery(async () => {
    const session = await db.session.get(SESSION_SINGLETON_ID);
    if (!session) return { kind: "no-session" as const };
    if (new Date(session.expiresAt).getTime() < Date.now()) return { kind: "expired" as const };
    const user = await db.localUsers.get(session.userId);
    if (!user) return { kind: "no-session" as const };
    return { kind: "active" as const, user };
  }, []);

  useEffect(() => {
    if (!resolved) return;
    if (resolved.kind === "no-session" || resolved.kind === "expired") {
      router.replace("/login?force=true");
      return;
    }
    if (resolved.user.emailVerified) {
      void resolvePostLoginDestination({
        accountType: "BUSINESS_OWNER",
        businessId: resolved.user.businessId,
        businessStatus: resolved.user.businessStatus,
        emailVerified: true,
      }).then((destination) => router.replace(destination));
    }
  }, [resolved, router]);

  if (!resolved || resolved.kind !== "active") {
    return (
      <AuthShell
        title="Verify your email"
        subtitle="Enter or paste the 6-digit code from your email."
      >
        <div className="w-full flex flex-col gap-4 items-center">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      </AuthShell>
    );
  }

  if (resolved.user.emailVerified) {
    return null;
  }

  return (
    <AuthShell
      title="Verify your email"
      subtitle="Enter or paste the 6-digit code from your email."
      badge={
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-container text-on-brand-container lg:hidden" aria-hidden>
          <MailCheck size={26} />
        </div>
      }
      footer={
        <button
          type="button"
          onClick={async () => {
            await signOut();
            router.replace("/login?force=true");
          }}
          className="inline-flex min-h-[var(--touch-target-min)] items-center justify-center rounded-full px-4 text-sm font-semibold text-on-surface-muted transition-colors hover:text-on-surface hover:underline"
        >
          Use a different account
        </button>
      }
    >
      <EmailVerificationCard
        userId={resolved.user.id}
        hideHeader
        onSuccess={() => {
          void resolvePostLoginDestination({
            accountType: "BUSINESS_OWNER",
            businessId: resolved.user.businessId,
            businessStatus: resolved.user.businessStatus,
            emailVerified: true,
          }).then((destination) => router.replace(destination));
        }}
      />
    </AuthShell>
  );
}

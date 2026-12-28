"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { useOnlineStatus } from "@/lib/use-online-status";
import { RippleButton } from "@/components/ui/Ripple";
import { TextInput } from "@/components/ui/TextInput";
import { AuthShell } from "@/components/auth/AuthShell";
import { AuthErrorBanner, AuthOfflineBanner } from "@/components/auth/AuthFormParts";
import { useScrollToError } from "@/hooks/use-scroll-to-error";
import { useAuthFieldVisibility } from "@/hooks/use-auth-field-visibility";
import { BackendRequestError, serverPostAnonymous } from "@/platform/api/backend-client";

export default function ForgotPasswordForm() {
  const isOnline = useOnlineStatus();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  const errorRef = useScrollToError<HTMLDivElement>(error);
  const formRegionRef = useRef<HTMLDivElement>(null);
  useAuthFieldVisibility(formRegionRef);

  async function handleSubmit(form: HTMLFormElement) {
    if (busy) return;
    setError(null);
    const email = String(new FormData(form).get("email") ?? "").trim().toLowerCase();
    if (!email) {
      setError("Enter your email address.");
      return;
    }
    if (!isOnline) {
      setError("An internet connection is required to reset your password.");
      return;
    }

    setBusy(true);
    try {
      await serverPostAnonymous("/api/auth/password/recovery/request", { email });
      setSuccess(true);
    } catch (cause) {
      setError(cause instanceof BackendRequestError
        ? cause.message
        : "Could not request a password reset. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (success) {
    return (
      <AuthShell
        title="Check your email"
        subtitle="If an account exists for that email, you'll get a reset link. Check spam if you don't see it."
        badge={
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-success-container text-on-success-container" aria-hidden>
            <MailCheck size={28} />
          </div>
        }
      >
        <Link
          href="/login"
          className="flex min-h-12 w-full items-center justify-center rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast no-underline transition-all hover:brightness-105"
        >
          Return to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your email to get a reset link"
      scrollRef={formRegionRef}
      footer={
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-on-surface-muted transition-colors hover:text-on-surface hover:underline"
        >
          <ArrowLeft size={16} aria-hidden />
          Back to sign in
        </Link>
      }
    >
      {!isOnline && <AuthOfflineBanner message="Password reset needs a connection. Your email will stay here." />}
      {error && <AuthErrorBanner ref={errorRef} id="forgot-password-error" message={error} />}

      <form
        method="post"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(event.currentTarget);
        }}
      >
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-container p-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface-muted">
              Email address
            </span>
            <TextInput
              id="reset-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              autoCapitalize="none"
              inputMode="email"
              enterKeyHint="done"
              aria-describedby={error ? "forgot-password-error" : undefined}
            />
          </label>
        </div>

        <RippleButton
          type="submit"
          disabled={busy}
          className="min-h-12 w-full rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
        >
          {busy ? "Sending…" : "Send reset link"}
        </RippleButton>
      </form>
    </AuthShell>
  );
}

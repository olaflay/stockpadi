"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useOnlineStatus } from "@/lib/use-online-status";
import { RippleButton } from "@/components/ui/Ripple";
import { TextInput } from "@/components/ui/TextInput";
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
      <div className="auth-viewport mx-auto flex w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="mb-2 text-[length:var(--font-size-title-lg)] font-bold tracking-tight text-on-surface">
          Check your email
        </h1>
        <p className="mb-8 text-sm text-on-surface-muted">
          If an account exists for that email, you&apos;ll get a reset link. Check spam if you don&apos;t see it.
        </p>
        <Link
          href="/login"
          className="flex min-h-12 w-full items-center justify-center rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast no-underline transition-all hover:brightness-105"
        >
          Return to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="auth-viewport mx-auto flex w-full max-w-md flex-col">
      <div className="flex shrink-0 flex-col items-center gap-1 px-6 pt-10 pb-6 text-center">
        <h1 className="text-[length:var(--font-size-title-lg)] font-bold tracking-tight text-on-surface">
          Reset password
        </h1>
        <p className="text-sm text-on-surface-muted">
          Enter your email to get a reset link
        </p>
      </div>

      <div ref={formRegionRef} data-auth-scroll-region className="auth-scroll-region px-5 pb-10 sm:px-6">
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

          <Link
            href="/login"
            className="flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-on-surface-muted transition-colors hover:text-on-surface hover:underline"
          >
            <ArrowLeft size={16} aria-hidden />
            Back to sign in
          </Link>
        </form>
      </div>
    </div>
  );
}

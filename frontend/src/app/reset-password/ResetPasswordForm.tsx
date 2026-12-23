"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useOnlineStatus } from "@/lib/use-online-status";
import { RippleButton } from "@/components/ui/Ripple";
import { AuthErrorBanner, AuthOfflineBanner, PasswordInput } from "@/components/auth/AuthFormParts";
import { useScrollToError } from "@/hooks/use-scroll-to-error";
import { isPasswordPwned } from "@/lib/pwned-passwords";
import { PasswordGuidance } from "@/components/auth/PasswordGuidance";
import { meetsPasswordPolicy } from "@stockpadi/contracts";
import { BackendRequestError, serverPostAnonymous } from "@/platform/api/backend-client";
import { useAuthFieldVisibility } from "@/hooks/use-auth-field-visibility";

function subscribeToResetLink(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function readResetToken() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token_hash") ?? "";
  return /^[a-z0-9_-]{32,128}$/i.test(token) ? token : "";
}

export default function ResetPasswordForm() {
  const isOnline = useOnlineStatus();
  const recoveryToken = useSyncExternalStore(subscribeToResetLink, readResetToken, () => null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const formRegionRef = useRef<HTMLDivElement>(null);
  useAuthFieldVisibility(formRegionRef, Boolean(recoveryToken && !linkError && !success));

  const errorRef = useScrollToError<HTMLDivElement>(error);

  async function handleSubmit(form: HTMLFormElement) {
    if (!recoveryToken || busy) return;
    setError(null);
    const submittedPassword = String(new FormData(form).get("password") ?? "");
    if (!isOnline) {
      setError("An internet connection is required to change your password.");
      return;
    }

    if (!meetsPasswordPolicy(submittedPassword)) {
      setError("Finish the password guidance before continuing.");
      return;
    }

    setBusy(true);
    try {
      if (await isPasswordPwned(submittedPassword)) {
        setError("This password has appeared in a data breach. Please choose a different one.");
        return;
      }

      await serverPostAnonymous("/api/auth/password/recovery/complete", { tokenHash: recoveryToken, password: submittedPassword });
      window.history.replaceState(null, "", window.location.pathname);
      setPassword("");
      setSuccess(true);
    } catch (cause) {
      if (cause instanceof BackendRequestError) {
        if (cause.code === "RESET_LINK_INVALID" || cause.code === "RESET_LINK_USED") {
          window.history.replaceState(null, "", window.location.pathname);
          setLinkError(cause.message);
        } else {
          setError(cause.message);
        }
      } else {
        setError("We couldn't update your password. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (success) {
    return (
      <div className="auth-viewport mx-auto flex w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="mb-2 text-[length:var(--font-size-title-lg)] font-bold tracking-tight text-on-surface">
          Password updated
        </h1>
        <p className="mb-8 text-sm text-on-surface-muted">
          Your password has been changed successfully.
        </p>
        <Link
          href="/login?force=true"
          className="flex min-h-12 w-full items-center justify-center rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast no-underline transition-all hover:brightness-105"
        >
          Sign in
        </Link>
      </div>
    );
  }

  if (recoveryToken === null) {
    return <p role="status" className="p-6 text-center text-sm text-on-surface-muted">Checking your reset link…</p>;
  }

  if (!recoveryToken || linkError) {
    return (
      <div className="auth-viewport mx-auto flex w-full max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-[length:var(--font-size-title-lg)] font-bold text-on-surface">
          Request a new reset link
        </h1>
        <p className="text-sm text-on-surface-muted">{linkError ?? "This reset link is missing, invalid, or expired."}</p>
        <Link
          href="/forgot-password"
          className="inline-flex min-h-12 items-center rounded-full bg-brand-accent px-6 text-sm font-bold text-brand-accent-contrast no-underline transition-all hover:brightness-105"
        >
          Send a new reset link
        </Link>
      </div>
    );
  }

  return (
    <div className="auth-viewport mx-auto flex w-full max-w-md flex-col">
      <div className="flex shrink-0 flex-col items-center gap-1 px-6 pt-10 pb-6 text-center">
        <h1 className="text-[length:var(--font-size-title-lg)] font-bold tracking-tight text-on-surface">
          Create new password
        </h1>
        <p className="text-sm text-on-surface-muted">
          Choose a strong password you can remember
        </p>
      </div>

      <div ref={formRegionRef} data-auth-scroll-region className="auth-scroll-region px-5 pb-10 sm:px-6">
        {!isOnline && <AuthOfflineBanner message="Password change needs a connection. Your work will stay here." />}
        {error && <AuthErrorBanner ref={errorRef} id="reset-password-error" message={error} />}

        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit(e.currentTarget);
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-3 rounded-2xl bg-surface-container p-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reset-password" className="text-xs font-semibold text-on-surface-muted">
                New password
              </label>
              <PasswordInput
                id="reset-password"
                name="password"
                value={password}
                onChange={setPassword}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                enterKeyHint="done"
                ariaDescribedBy="reset-password-guidance"
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
              />
              <div id="reset-password-guidance">
                <PasswordGuidance password={password} active={passwordFocused} />
              </div>
            </div>
          </div>

          <RippleButton
            type="submit"
            disabled={busy}
            className="min-h-12 w-full rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
          >
            {busy ? "Updating…" : "Reset password"}
          </RippleButton>
        </form>
      </div>
    </div>
  );
}

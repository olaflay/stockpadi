"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, KeyRound } from "lucide-react";
import { useOnlineStatus } from "@/lib/use-online-status";
import { RippleButton } from "@/components/ui/Ripple";
import { AuthShell } from "@/components/auth/AuthShell";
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
      <AuthShell
        title="Password updated"
        subtitle="Your password has been changed successfully."
        badge={
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-success-container text-on-success-container" aria-hidden>
            <CheckCircle2 size={28} />
          </div>
        }
      >
        <Link
          href="/login?force=true"
          className="flex min-h-12 w-full items-center justify-center rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast no-underline transition-all hover:brightness-105"
        >
          Sign in
        </Link>
      </AuthShell>
    );
  }

  if (recoveryToken === null) {
    return (
      <AuthShell
        title="Checking your link"
        subtitle="Just a moment while we verify your reset request."
      >
        <p role="status" className="py-4 text-center text-sm text-on-surface-muted">
          Checking your reset link…
        </p>
      </AuthShell>
    );
  }

  if (!recoveryToken || linkError) {
    return (
      <AuthShell
        title="Request a new reset link"
        subtitle={linkError ?? "This reset link is missing, invalid, or expired."}
        badge={
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-warning-container text-on-warning-container" aria-hidden>
            <AlertTriangle size={28} />
          </div>
        }
      >
        <Link
          href="/forgot-password"
          className="flex min-h-12 w-full items-center justify-center rounded-full bg-brand-accent px-6 text-sm font-bold text-brand-accent-contrast no-underline transition-all hover:brightness-105"
        >
          Send a new reset link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create new password"
      subtitle="Choose a strong password you can remember"
      scrollRef={formRegionRef}
      badge={
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-container text-on-brand-container lg:hidden" aria-hidden>
          <KeyRound size={26} />
        </div>
      }
    >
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
    </AuthShell>
  );
}

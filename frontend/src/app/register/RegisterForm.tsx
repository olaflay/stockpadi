"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { db } from "@/lib/db";
import { BUSINESS_TYPE_TEMPLATES } from "@/config/business-types";
import { startSession } from "@/features/auth/session";
import { useOnlineStatus } from "@/lib/use-online-status";
import { useToast } from "@/components/ui/Toast";
import { RippleButton } from "@/components/ui/Ripple";
import { GoogleIcon } from "@/components/ui/GoogleIcon";
import { TextInput } from "@/components/ui/TextInput";
import { AuthErrorBanner, AuthOfflineBanner, PasswordInput } from "@/components/auth/AuthFormParts";
import { BackendError, callBackend } from "@/features/auth/backend-client";
import { useScrollToError } from "@/hooks/use-scroll-to-error";
import { GOOGLE_AUTH_ENABLED } from "@/features/auth/auth-config";
import { setLocalBusinessId, withLocalBusinessId, withLocalBusinessIds } from "@/lib/local-tenant";
import { sanitizeString } from "@/lib/sanitize";
import { isPasswordPwned } from "@/lib/pwned-passwords";
import { enqueueOutboxWrite } from "@/features/sync/enqueue-outbox-write";
import { PasswordGuidance } from "@/components/auth/PasswordGuidance";
import { meetsPasswordPolicy } from "@stockpadi/contracts";
import { useAuthFieldVisibility } from "@/hooks/use-auth-field-visibility";

export default function RegisterForm() {
  const router = useRouter();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRegionRef = useRef<HTMLDivElement>(null);
  useAuthFieldVisibility(formRegionRef);

  const errorRef = useScrollToError<HTMLDivElement>(error);

  const formComplete = Boolean(
    fullName.trim() && businessName.trim() && email.trim() && meetsPasswordPolicy(password)
  );

  async function handleGoogleSignUp() {
    setError(null);
    if (!isOnline) {
      setError("Creating an account needs an internet connection.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setError("Server is not configured yet. Contact an admin.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;

    setBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/register/callback`,
        },
      });
      if (oauthError) throw oauthError;
    } catch {
      setError("Google sign-up didn't work. Check your connection and try again.");
      setBusy(false);
    }
  }

  async function handleSubmit() {
    setError(null);
    if (!formComplete) {
      setError("Complete all fields and password requirements to continue.");
      return;
    }
    if (!isOnline) {
      setError("Creating an account needs an internet connection.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;

    setBusy(true);
    try {
      if (await isPasswordPwned(password)) {
        setError("This password has appeared in a data breach. Please choose a different one.");
        return;
      }

      const defaultTemplate = BUSINESS_TYPE_TEMPLATES.find((t) => t.id === "general_retail") || BUSINESS_TYPE_TEMPLATES[0];
      const cleanFullName = sanitizeString(fullName);
      const cleanBusinessName = sanitizeString(businessName);
      const cleanEmail = email.trim().toLowerCase();

      const registration = await callBackend<{
        userId: string;
        businessId?: string;
        branch?: { id: string; name: string; isActive?: boolean };
        accountState?: string;
        businessStatus?: string;
        emailVerified?: boolean;
        verificationEmailSent?: boolean;
      }>("register-business", {
        email: cleanEmail,
        password,
        fullName: cleanFullName,
        businessName: cleanBusinessName,
        businessTypeId: defaultTemplate.id,
      });

      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInError || !signInData.user) {
        setError("Couldn't complete sign-in. If you already have an account, try logging in instead.");
        router.push("/login");
        return;
      }

      const userId = signInData.user.id;
      const businessId = registration.businessId;
      if (!businessId) throw new Error("The server did not return a business account.");
      await setLocalBusinessId(businessId);

      const branchRecord = registration.branch
        ? { id: registration.branch.id, name: registration.branch.name, isActive: true, isPrimary: true }
        : { id: crypto.randomUUID(), name: "Main branch", isActive: true, isPrimary: true };

      if (typeof window !== "undefined") {
        window.localStorage.removeItem("stockpadi-theme");
        document.documentElement.removeAttribute("data-theme");
      }

      await db.transaction("rw", db.businessProfile, db.categories, db.branches, db.localUsers, db.outbox, async () => {
        await db.businessProfile.put({
          id: businessId,
          businessId,
          name: cleanBusinessName,
          businessTypeId: defaultTemplate.id,
          currency: "NGN",
        });
        const starterCategories = ["General Goods"];
        const categoryRecords = await withLocalBusinessIds(starterCategories.map((catName) => ({ id: crypto.randomUUID(), name: catName })));
        await db.categories.bulkPut(categoryRecords);
        for (const category of categoryRecords) {
          await enqueueOutboxWrite(category.id, "category", category, new Date().toISOString(), { entityId: category.id });
        }
        await db.branches.put(await withLocalBusinessId(branchRecord));
        await db.localUsers.put({
          id: userId,
          businessId,
          fullName: cleanFullName,
          accountType: "BUSINESS_OWNER",
          isActive: true,
          emailVerified: registration.emailVerified ?? false,
          businessStatus: registration.businessStatus ?? "pending",
          updatedAt: new Date().toISOString(),
        });
      });

      await startSession(userId);

      showToast(
        registration.verificationEmailSent === false
          ? "Account created, but the verification email could not be delivered. Use Resend code on the next screen."
          : "Account created. Check your email for the verification code.",
        registration.verificationEmailSent === false ? "warning" : "success"
      );
      router.replace(registration.accountState === "REGISTERED_UNVERIFIED" ? "/verify-email" : "/pending-approval");
    } catch (e: unknown) {
      if (e instanceof BackendError) {
        if (e.code === "EMAIL_ALREADY_REGISTERED") {
          setError("An account with this email already exists. Sign in instead.");
        } else if (e.code === "AUTH_VALIDATION_FAILED") {
          setError("Check your email and password, then try again.");
        } else if (e.status && e.status >= 500) {
          setError("We couldn't create the account right now. Check your connection and try again.");
        } else {
          setError("We couldn't create the account. Check your details and try again.");
        }
      } else {
        setError("We couldn't create the account. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-viewport mx-auto flex w-full max-w-md flex-col">
      <div className="flex shrink-0 flex-col items-center gap-2 px-6 pt-6 pb-4 text-center sm:pt-8">
        <div
          className="mb-1 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-container"
          aria-hidden
        >
          <Image src="/register-shop.webp" alt="" width={64} height={64} unoptimized className="h-full w-full rounded-[inherit] object-cover" />
        </div>
        <h1 className="text-[length:var(--font-size-title-lg)] font-bold tracking-tight text-on-surface">
          Create your account
        </h1>
        <p className="text-sm text-on-surface-muted">
          Set up your shop in under a minute.
        </p>
      </div>

      <div ref={formRegionRef} data-auth-scroll-region className="auth-scroll-region px-5 pb-8 sm:px-6">
        {!isOnline && <AuthOfflineBanner message="No connection. Initial signup needs internet." />}
        {error && <AuthErrorBanner ref={errorRef} id="register-form-error" message={error} />}

        <form
          id="register-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          {GOOGLE_AUTH_ENABLED && (
            <>
              <RippleButton
                type="button"
                onClick={handleGoogleSignUp}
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
              <span className="text-xs font-semibold text-on-surface-muted">Full name</span>
              <TextInput
                id="register-full-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Kola Alao"
                type="text"
                autoComplete="name"
                autoCapitalize="words"
                enterKeyHint="next"
                aria-describedby={error ? "register-form-error" : undefined}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-on-surface-muted">Shop name</span>
              <TextInput
                id="register-business-name"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Kola Provisions"
                type="text"
                autoCapitalize="words"
                enterKeyHint="next"
                aria-describedby={error ? "register-form-error" : undefined}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-on-surface-muted">Email address</span>
              <TextInput
                id="register-email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                inputMode="email"
                enterKeyHint="next"
                aria-describedby={error ? "register-form-error" : undefined}
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="register-password" className="text-xs font-semibold text-on-surface-muted">
                Password
              </label>
              <PasswordInput
                id="register-password"
                value={password}
                onChange={setPassword}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                enterKeyHint="done"
                ariaDescribedBy={error ? "register-password-guidance register-form-error" : "register-password-guidance"}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
              />
              <div id="register-password-guidance">
                <PasswordGuidance password={password} active={passwordFocused} />
              </div>
            </div>
          </div>

          <RippleButton
            id="register-submit"
            type="submit"
            disabled={busy}
            className="min-h-12 w-full rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
          >
            {busy ? "Creating account…" : "Create account"}
          </RippleButton>

          <Link
            href="/login"
            className="flex min-h-11 items-center justify-center rounded-full text-center text-sm font-semibold text-brand-accent hover:underline"
          >
            Already have an account? Sign in
          </Link>
        </form>
      </div>
    </div>
  );
}

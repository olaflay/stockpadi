"use client";

/**
 * Lead system: Samsung One UI — bottom-interaction layout.
 * Business Owner adds a Worker: name, email and optional branch.
 * Online-required: creates an auth.users row via the Node manage-staff API.
 * The app generates the worker password and emails it after creation.
 * See .agents/rules/design-system.md and zero-ai-slop-design.md.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { WifiOff } from "lucide-react";
import { db } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";
import { callManageStaff, ManageStaffError } from "@/features/auth/manage-staff-client";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { SelectInput } from "@/components/ui/SelectInput";
import { useToast } from "@/components/ui/Toast";
import { RippleButton } from "@/components/ui/Ripple";

import { TextInput } from "@/components/ui/TextInput";
import { getBrandingConfig } from "@/config/branding";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { resolveDefaultBranch } from "@/features/branches/resolve-default-branch";
import { useOnlineStatus } from "@/lib/use-online-status";
import { useScrollToError } from "@/hooks/use-scroll-to-error";
import type { WorkerCapability } from "@/features/auth/authorization";
import { WorkerCapabilityPicker } from "@/features/auth/WorkerCapabilityPicker";

import { useAccountDraft } from "@/hooks/use-account-draft";

export default function NewStaffPage() {
  const router = useRouter();
  const user = useCurrentUser();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const branches = useLiveQuery(() => tenantArray(db.branches), [], []);

  const [fullName, setFullName, clearFullName] = useAccountDraft("stockpadi-draft-staff-name", "");
  const [phone, setPhone, clearPhone] = useAccountDraft("stockpadi-draft-staff-phone", "");
  const [email, setEmail, clearEmail] = useAccountDraft("stockpadi-draft-staff-email", "");
  const [branchId, setBranchId, clearBranchId] = useAccountDraft<string | null>("stockpadi-draft-staff-branch", null);
  const [capabilities, setCapabilities, clearCapabilities] = useAccountDraft<WorkerCapability[]>("stockpadi-draft-staff-caps", []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdPassword, setCreatedPassword] = useState<string | null>(null);
  const errorRef = useScrollToError<HTMLDivElement>(error);

  if (user.accountType !== "BUSINESS_OWNER") {
    return (
      <div>
        <ScreenHeader title="Add staff" backHref="/staff" />
        <PermissionDenied requiredAccountType="BUSINESS_OWNER" />
      </div>
    );
  }

  const assignedBranchId = branchId ?? resolveDefaultBranch(branches, user) ?? null;

  const canSubmit =
    fullName.trim() &&
    email.trim() &&
    typeof assignedBranchId === "string";

  async function handleCreate() {
    setError(null);
    if (!isOnline) {
      setError("Adding staff needs an internet connection.");
      return;
    }
    setBusy(true);
    try {
      const result = await callManageStaff({
        action: "create",
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        email: email.trim(),
        branchId: assignedBranchId,
        capabilities,
      });
      setCreatedPassword(result.password ?? null);
      showToast(`${fullName.trim()} added.`, "success");
      clearFullName();
      clearPhone();
      clearEmail();
      clearBranchId();
      clearCapabilities();
    } catch (err) {
      setError(err instanceof ManageStaffError ? err.message : "Could not add this staff member. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (createdPassword) {
    return (
      <div className="flex flex-col gap-4 pb-10">
        <ScreenHeader title="Worker added" backHref="/staff" />
        <div className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-surface-container p-4">
          <p className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted uppercase tracking-wide">
            {fullName.trim()} is ready to sign in
          </p>
          <p className="text-[length:var(--font-size-body)] text-on-surface">
            Share this password with them yourself (WhatsApp or in person). It won&apos;t be shown again and is never sent by email.
          </p>
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-surface-container p-3">
            <code className="select-all font-mono text-[length:var(--font-size-body-lg)] text-on-surface">{createdPassword}</code>
            <RippleButton type="button" onClick={() => navigator.clipboard?.writeText(createdPassword)} className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] border border-brand-accent px-4 font-semibold text-brand-accent">
              Copy
            </RippleButton>
          </div>
        </div>
        <RippleButton type="button" onClick={() => router.replace("/staff")} className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-brand-accent py-3 text-[length:var(--font-size-body-lg)] font-bold text-brand-accent-contrast">
          Done
        </RippleButton>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0">
      <ScreenHeader title="Add staff" backHref="/staff" />

      <div className="flex flex-col gap-4 pt-3 pb-10">
        {/* Offline banner */}
        {!isOnline && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-[var(--radius-card)] bg-warning-container px-4 py-3 text-[length:var(--font-size-body)] text-on-warning-container"
          >
            <WifiOff size={16} aria-hidden />
            <span>No connection. Adding staff requires internet.</span>
          </div>
        )}

        {error && (
          <div
            ref={errorRef}
            role="alert"
            className="rounded-[var(--radius-card)] bg-danger-container px-4 py-3 text-[length:var(--font-size-body)] text-on-danger-container font-medium"
          >
            {error}
          </div>
        )}

        {/* Personal info card */}
        <div className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-surface-container p-4">
          <p className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted uppercase tracking-wide">
            Staff details
          </p>

          <label className="flex flex-col gap-1.5">
            <span className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted">
              Full name
            </span>
            <TextInput
              id="staff-full-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Amina Ibrahim"
              type="text"
              autoComplete="name"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted">
              Phone (optional)
            </span>
            <TextInput
              id="staff-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 08012345678"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted">
              Email (for their login)
            </span>
            <TextInput
              id="staff-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. staff@example.com"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              inputMode="email"
            />
          </label>

          <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">{getBrandingConfig().businessName} generates a secure password that you&apos;ll share with the worker yourself (WhatsApp or in person). It&apos;s never sent by email.</p>
        </div>

        {/* Access card */}
        <div className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-surface-container p-4">
          <p className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted uppercase tracking-wide">
            Access
          </p>

          <p className="text-[length:var(--font-size-body)] text-on-surface-muted">Account type: <strong className="text-on-surface">Worker</strong></p>

          {branches.length === 0 && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-warning-container px-4 py-3 text-[length:var(--font-size-body)] text-on-warning-container"
            >
              <span className="font-semibold">No branches yet.</span>
              <span>Create a branch first, then add staff. Every worker belongs to one branch.</span>
            </div>
          )}

          {branches.length === 1 && (
            <label className="flex flex-col gap-1.5">
              <span className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted">
                Branch
              </span>
              <div className="rounded-[var(--radius-control)] border border-border bg-surface-container px-4 py-3 text-[length:var(--font-size-body)] text-on-surface">
                {branches[0]!.name}
              </div>
              <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">New staff are assigned to your only branch.</span>
            </label>
          )}

          {branches.length > 1 && (
            <label className="flex flex-col gap-1.5">
              <span className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted">
                Branch
              </span>
              <SelectInput
                id="staff-branch"
                value={assignedBranchId ?? ""}
                onChange={(e) => setBranchId(e.target.value || null)}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </SelectInput>
              <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">Every worker is assigned to one branch.</span>
            </label>
          )}
          <WorkerCapabilityPicker value={capabilities} onChange={setCapabilities} />
        </div>

        <RippleButton
          id="staff-create-submit"
          type="button"
          onClick={handleCreate}
          disabled={!canSubmit || busy}
          className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-brand-accent text-[length:var(--font-size-body-lg)] font-bold text-brand-accent-contrast disabled:opacity-[var(--state-opacity-disabled-content)] hover:opacity-95 transition-opacity duration-[var(--motion-duration-short)] py-3 shadow-[var(--shadow-elevation-1)]"
        >
          {busy ? "Adding…" : "Add staff member"}
        </RippleButton>
      </div>
    </div>
  );
}

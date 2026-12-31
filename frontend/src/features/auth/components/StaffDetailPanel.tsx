"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type LocalBranch } from "@/lib/db";
import { tenantArray } from "@/lib/local-tenant";
import { callManageStaff, fetchStaffMember, ManageStaffError, type StaffListItem } from "@/features/auth/manage-staff-client";
import { useCurrentUser } from "@/features/auth/use-current-user";
import type { WorkerCapability } from "@/features/auth/authorization";
import { WorkerCapabilityPicker } from "@/features/auth/WorkerCapabilityPicker";
import { getBrandingConfig } from "@/config/branding";
import { useToast } from "@/components/ui/Toast";
import { FormDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ErrorState } from "@/components/ui/ErrorState";
import { RippleButton } from "@/components/ui/Ripple";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectInput } from "@/components/ui/SelectInput";

interface StaffDetailPanelProps {
  staffId: string;
  onStatusChanged?: () => void;
  onNotFoundRetry?: () => void;
}

/** Shared team member management view used on both mobile `/staff/[id]` and desktop side pane. */
export function StaffDetailPanel({ staffId, onStatusChanged, onNotFoundRetry }: StaffDetailPanelProps) {
  const user = useCurrentUser();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staffMember, setStaffMember] = useState<StaffListItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [newPassword, setNewPassword] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<WorkerCapability[]>([]);
  const [branchId, setBranchId] = useState<string>("");
  const branches = useLiveQuery(() => tenantArray<LocalBranch>(db.branches), [], []);
  const localUser = useLiveQuery(() => db.localUsers.get(staffId), [staffId]);

  const cachedMember: StaffListItem | null = useMemo(() => {
    if (!localUser) return null;
    return {
      id: localUser.id,
      fullName: localUser.fullName,
      email: null,
      accountType: (localUser.accountType as StaffListItem["accountType"]) ?? "WORKER",
      status: localUser.isActive ? "active" : "deactivated",
      branchIds: localUser.branchIds ?? [],
      capabilities: ((localUser.permissions as unknown) as WorkerCapability[]) ?? [],
      isActive: localUser.isActive,
      deactivatedAt: null,
      managerBranchIds: [],
    };
  }, [localUser]);

  const member = staffMember ?? cachedMember;

  useEffect(() => {
    let cancelled = false;
    fetchStaffMember(staffId)
      .then((m) => {
        if (!cancelled) {
          setStaffMember(m);
          setCapabilities(m.capabilities);
          setBranchId(m.branchIds && m.branchIds.length > 0 ? m.branchIds[0] : "");
        }
      })
      .catch(() => {
        if (!cancelled) setStaffMember((prev) => prev ?? null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [staffId]);

  if (loading && !member) return <FormDetailSkeleton fieldGroups={3} twoColumnPair={false} />;
  if (!member) {
    return (
      <ErrorState
        message="Could not find this staff member."
        onRetry={onNotFoundRetry ?? (() => window.location.reload())}
      />
    );
  }

  const memberAccountType = member.accountType;
  const canModify = user.accountType === "BUSINESS_OWNER";

  async function resetWorkerPassword() {
    if (!member) return;
    setError(null);
    setBusy(true);
    try {
      const result = await callManageStaff({ action: "reset_password", userId: member.id });
      setNewPassword(result.password ?? null);
    } catch (err) {
      setError(err instanceof ManageStaffError ? err.message : "Could not rotate the worker password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeactivate() {
    if (!member) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "deactivate", userId: member.id });
      await db.localUsers.update(member.id, { isActive: false, updatedAt: new Date().toISOString() });
      showToast(`${member.fullName} deactivated`, "success");
      setShowDeactivateConfirm(false);
      onStatusChanged?.();
    } catch (err) {
      setError(err instanceof ManageStaffError ? err.message : "Could not deactivate worker.");
    } finally {
      setBusy(false);
    }
  }

  async function reactivate() {
    if (!member) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "reactivate", userId: member.id });
      await db.localUsers.update(member.id, { isActive: true, updatedAt: new Date().toISOString() });
      showToast(`${member.fullName} reactivated`, "success");
      onStatusChanged?.();
    } catch (err) {
      setError(err instanceof ManageStaffError ? err.message : "Could not reactivate worker.");
    } finally {
      setBusy(false);
    }
  }

  async function savePermissions() {
    if (!member) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "update_permissions", userId: member.id, capabilities });
      showToast("Permissions updated", "success");
    } catch (err) {
      setError(err instanceof ManageStaffError ? err.message : "Could not update permissions.");
    } finally {
      setBusy(false);
    }
  }

  async function saveManagerAssignment() {
    if (!member || !branchId) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "designate_manager", userId: member.id, branchId, isManager: true });
      showToast("Branch manager assignment updated", "success");
    } catch (err) {
      setError(err instanceof ManageStaffError ? err.message : "Could not update branch manager assignment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <div className="rounded-[var(--radius-card)] bg-danger-container px-4 py-3 text-xs text-on-danger-container">
          {error}
        </div>
      )}

      <div className="flex items-start justify-between gap-3 border-b border-outline-variant/35 pb-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-on-surface">{member.fullName}</h2>
          <p className="mt-0.5 text-xs text-on-surface-muted">
            {memberAccountType === "BUSINESS_OWNER" ? "Business Owner" : "Worker"}
            {member.email ? ` · ${member.email}` : ""}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
            member.isActive ? "bg-success-container text-on-success-container" : "bg-surface-container text-on-surface-muted"
          }`}
        >
          {member.isActive ? "Active" : "Deactivated"}
        </span>
      </div>

      {memberAccountType === "WORKER" && (
        <>
          <section>
            <h3 className="mb-2 text-[length:var(--font-size-label)] font-semibold uppercase tracking-wide text-on-surface-muted">
              Worker password
            </h3>
            <div className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-surface-container p-4">
              <p className="text-xs leading-relaxed text-on-surface-muted">
                A password is created by {getBrandingConfig().businessName} and shown once. Share it directly with the worker (WhatsApp or in person).
              </p>
              {newPassword && (
                <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-surface-container-low p-3">
                  <code className="select-all font-mono text-[length:var(--font-size-body-lg)] text-on-surface">{newPassword}</code>
                  <RippleButton
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(newPassword)}
                    className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-secondary-container px-4 text-xs font-semibold text-on-secondary-container"
                  >
                    Copy
                  </RippleButton>
                </div>
              )}
              <RippleButton
                type="button"
                onClick={resetWorkerPassword}
                disabled={busy || !canModify}
                className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-secondary-container px-4 text-sm font-semibold text-on-secondary-container disabled:opacity-50"
              >
                {busy ? "Generating…" : "Generate new password"}
              </RippleButton>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-[length:var(--font-size-label)] font-semibold uppercase tracking-wide text-on-surface-muted">
              Capabilities
            </h3>
            <WorkerCapabilityPicker value={capabilities} onChange={setCapabilities} />
            <RippleButton
              type="button"
              onClick={savePermissions}
              disabled={busy}
              className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast"
            >
              Save permissions
            </RippleButton>
            <div className="mt-2 flex gap-2">
              <SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)} className="flex-1">
                <option value="">Choose manager branch</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </SelectInput>
              <RippleButton
                type="button"
                onClick={saveManagerAssignment}
                disabled={busy || !branchId}
                className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-secondary-container px-4 text-sm font-semibold text-on-secondary-container disabled:opacity-50"
              >
                Assign
              </RippleButton>
            </div>
          </section>

          {member.isActive ? (
            <RippleButton
              type="button"
              onClick={() => setShowDeactivateConfirm(true)}
              disabled={busy || !canModify}
              className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-danger-container px-4 text-sm font-semibold text-on-danger-container transition-all hover:brightness-95 disabled:opacity-50"
            >
              Deactivate worker
            </RippleButton>
          ) : (
            <RippleButton
              type="button"
              onClick={reactivate}
              disabled={busy || !canModify}
              className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-secondary-container px-4 text-sm font-semibold text-on-secondary-container transition-all hover:brightness-95 disabled:opacity-50"
            >
              Reactivate worker
            </RippleButton>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={showDeactivateConfirm}
        onClose={() => setShowDeactivateConfirm(false)}
        onConfirm={handleConfirmDeactivate}
        isBusy={busy}
        title={`Deactivate ${member.fullName}?`}
        description="They will immediately lose access to sign in on all devices. You can reactivate their account anytime."
        confirmLabel="Deactivate worker"
        cancelLabel="Keep active"
        variant="danger"
      />
    </div>
  );
}

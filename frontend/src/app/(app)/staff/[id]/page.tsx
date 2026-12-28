"use client";

import { use, useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/db";
import { callManageStaff, fetchStaffMember, ManageStaffError, type StaffListItem } from "@/features/auth/manage-staff-client";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/components/ui/Toast";
import { RippleButton } from "@/components/ui/Ripple";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useCurrentUser } from "@/features/auth/use-current-user";
import type { WorkerCapability } from "@/features/auth/authorization";
import { WorkerCapabilityPicker } from "@/features/auth/WorkerCapabilityPicker";
import { SelectInput } from "@/components/ui/SelectInput";
import { getBrandingConfig } from "@/config/branding";
import { tenantArray } from "@/lib/local-tenant";
import type { LocalBranch } from "@/lib/db";
import { useLiveQuery } from "dexie-react-hooks";

interface PageProps { params: Promise<{ id: string }> }

export default function StaffDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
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
  const localUser = useLiveQuery(() => db.localUsers.get(id), [id]);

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
    fetchStaffMember(id)
      .then((m) => {
        if (!cancelled) {
          setStaffMember(m);
          setCapabilities(m.capabilities);
          if (m.branchIds && m.branchIds.length > 0) setBranchId(m.branchIds[0]);
        }
      })
      .catch(() => {
        if (!cancelled && !cachedMember) setStaffMember(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, cachedMember]);

  if (user.accountType !== "BUSINESS_OWNER") return <PermissionDenied requiredAccountType="BUSINESS_OWNER" />;
  if (loading && !member) return <Skeleton className="h-40" />;
  if (!member) return <ErrorState message="Could not find this staff member." onRetry={() => router.replace("/staff")} />;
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
    } finally { setBusy(false); }
  }

  function deactivate() {
    if (!member) return;
    setShowDeactivateConfirm(true);
  }

  async function handleConfirmDeactivate() {
    if (!member) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "deactivate", userId: member.id });
      await db.localUsers.update(member.id, { isActive: false, updatedAt: new Date().toISOString() });
      showToast(`${member.fullName} deactivated`, "success");
      setShowDeactivateConfirm(false);
      router.replace("/staff");
    } catch (err) { setError(err instanceof ManageStaffError ? err.message : "Could not deactivate worker."); }
    finally { setBusy(false); }
  }

  async function reactivate() {
    if (!member) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "reactivate", userId: member.id });
      await db.localUsers.update(member.id, { isActive: true, updatedAt: new Date().toISOString() });
      showToast(`${member.fullName} reactivated`, "success");
      router.replace("/staff");
    } catch (err) { setError(err instanceof ManageStaffError ? err.message : "Could not reactivate worker."); }
    finally { setBusy(false); }
  }

  async function savePermissions() {
    if (!member) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "update_permissions", userId: member.id, capabilities });
      showToast("Permissions updated", "success");
    } catch (err) { setError(err instanceof ManageStaffError ? err.message : "Could not update permissions."); }
    finally { setBusy(false); }
  }

  async function saveManagerAssignment() {
    if (!member || !branchId) return;
    setBusy(true);
    try {
      await callManageStaff({ action: "designate_manager", userId: member.id, branchId, isManager: true });
      showToast("Branch manager assignment updated", "success");
    } catch (err) { setError(err instanceof ManageStaffError ? err.message : "Could not update branch manager assignment."); }
    finally { setBusy(false); }
  }

  return <div className="flex flex-col gap-6">
    <ScreenHeader title={member.fullName} backHref="/staff" />
    {error && <div className="rounded-[var(--radius-card)] bg-danger-container px-4 py-3 text-on-danger-container">{error}</div>}
    <section>
      <h2 className="mb-2 text-[length:var(--font-size-label)] font-medium text-on-surface-muted">Account type</h2>
      <p className="text-[length:var(--font-size-body)] text-on-surface">{memberAccountType === "BUSINESS_OWNER" ? "Business Owner" : "Worker"}</p>
    </section>
    {memberAccountType === "WORKER" && <section>
      <h2 className="mb-2 text-[length:var(--font-size-label)] font-semibold text-on-surface-muted uppercase tracking-wide">Worker password</h2>
      <div className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-surface-container p-4">
        <p className="text-[length:var(--font-size-body)] text-on-surface">A password is created by {getBrandingConfig().businessName} and shown once. Share it directly with the worker (WhatsApp or in person). It is never sent by email.</p>
        {newPassword && (
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-surface-container-low p-3">
            <code className="select-all font-mono text-[length:var(--font-size-body-lg)] text-on-surface">{newPassword}</code>
            <RippleButton type="button" onClick={() => navigator.clipboard?.writeText(newPassword)} className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-secondary-container px-4 font-semibold text-on-secondary-container">
              Copy
            </RippleButton>
          </div>
        )}
        <RippleButton type="button" onClick={resetWorkerPassword} disabled={busy || !canModify} className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-secondary-container px-4 font-semibold text-on-secondary-container disabled:opacity-50">
          {busy ? "Generating…" : "Generate new password"}
        </RippleButton>
      </div>
    </section>}
    {memberAccountType === "WORKER" && <section className="flex flex-col gap-2">
      <h2 className="text-[length:var(--font-size-label)] font-semibold text-on-surface-muted uppercase tracking-wide">Capabilities</h2>
      <WorkerCapabilityPicker value={capabilities} onChange={setCapabilities} />
      <RippleButton type="button" onClick={savePermissions} disabled={busy} className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-brand-accent px-4 text-brand-accent-contrast">Save permissions</RippleButton>
      <div className="mt-3 flex gap-2">
        <SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)} className="flex-1">
          <option value="">Choose manager branch</option>
          {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </SelectInput>
        <RippleButton type="button" onClick={saveManagerAssignment} disabled={busy || !branchId} className="min-h-[var(--touch-target-min)] rounded-[var(--radius-control)] bg-secondary-container px-4 font-semibold text-on-secondary-container disabled:opacity-50">Assign</RippleButton>
      </div>
    </section>}
    {memberAccountType === "WORKER" && member.isActive && <RippleButton type="button" onClick={deactivate} disabled={busy || !canModify} className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-danger-container px-4 font-semibold text-on-danger-container hover:brightness-95 disabled:opacity-50 transition-all">Deactivate worker</RippleButton>}
    {memberAccountType === "WORKER" && !member.isActive && <RippleButton type="button" onClick={reactivate} disabled={busy || !canModify} className="min-h-[var(--touch-target-min)] w-full rounded-[var(--radius-control)] bg-secondary-container px-4 font-semibold text-on-secondary-container hover:brightness-95 disabled:opacity-50 transition-all">Reactivate worker</RippleButton>}

    <ConfirmDialog
      isOpen={showDeactivateConfirm}
      onClose={() => setShowDeactivateConfirm(false)}
      onConfirm={handleConfirmDeactivate}
      isBusy={busy}
      title={`Deactivate ${member?.fullName ?? "worker"}?`}
      description="They will immediately lose access to sign in on all devices. You can reactivate their account anytime."
      confirmLabel="Deactivate worker"
      cancelLabel="Keep active"
      variant="danger"
    />
  </div>;
}

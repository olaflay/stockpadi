"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  exportStaffAudit,
  fetchStaffAudit,
  type StaffAuditItem,
} from "@/features/auth/manage-staff-client";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FilterDropdownBar } from "@/components/ui/FilterDropdownBar";
import { OnlineOnlyButton } from "@/components/ui/OnlineOnlyButton";
import { useToast } from "@/components/ui/Toast";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { buildAuditCsv } from "@/features/reports/csv-export";
import { exportAccountingWorkbook } from "@/features/reports/accounting-export";
import { downloadBlob } from "@/lib/download-blob";
import { localDateKey } from "@/lib/date";

const ACTION_LABELS: Record<string, string> = {
  staff_created: "Staff added",
  role_change: "Role changed",
  pin_reset: "Password reset",
  password_reset: "Password reset",
  staff_permissions_updated: "Permissions updated",
  staff_branches_updated: "Branch assignments updated",
  staff_manager_designated: "Branch manager assigned",
  staff_manager_removed: "Branch manager removed",
  staff_reactivated: "Staff reactivated",
  staff_deactivated: "Staff deactivated",
  void_sale: "Sale cancelled",
  sale_void: "Sale cancelled",
  refund_sale: "Sale refunded",
  adjustment: "Stock adjustment",
  stock_count_submission: "Stock count submitted",
  audit_trail_exported: "Audit trail exported",
};

const ACTION_FILTERS = [
  { value: "all", label: "All activity" },
  { value: "staff_created", label: "Staff added" },
  { value: "staff_permissions_updated", label: "Permissions updated" },
  { value: "void_sale", label: "Sales voided" },
  { value: "refund_sale", label: "Sales refunded" },
  { value: "adjustment", label: "Stock adjustments" },
  { value: "audit_trail_exported", label: "Audit exports" },
];

/** Business Owner read-only audit log with authenticated export. */
export default function StaffAuditPage() {
  const router = useRouter();
  const user = useCurrentUser();
  const { showToast } = useToast();

  const [logs, setLogs] = useState<StaffAuditItem[] | undefined>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [actionFilter, setActionFilter] = useState("all");
  const [format, setFormat] = useState<"xlsx" | "csv">("xlsx");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchStaffAudit({ action: actionFilter })
      .then((result) => {
        if (active) setLogs(result.logs);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, actionFilter]);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const result = await exportStaffAudit({
        format,
        action: actionFilter,
      });
      const blob =
        format === "xlsx"
          ? await exportAccountingWorkbook({ dataset: "audit", logs: result.logs })
          : new Blob(["\uFEFF", buildAuditCsv(result.logs)], { type: "text/csv;charset=utf-8" });
      downloadBlob(blob, `audit-trail-${localDateKey(new Date())}.${format}`);
      showToast(`Exported ${result.count} audit record${result.count === 1 ? "" : "s"}.`, "success");
      setAttempt((value) => value + 1);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not export audit log.", "danger");
    } finally {
      setExporting(false);
    }
  }

  if (user.accountType !== "BUSINESS_OWNER") {
    return (
      <div>
        <ScreenHeader title="Audit log" backHref="/staff" />
        <PermissionDenied requiredAccountType="BUSINESS_OWNER" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div>
        <ScreenHeader title="Audit log" backHref="/staff" />
        <ErrorState
          message="Couldn't load the audit log."
          onRetry={() => {
            setLoadError(false);
            setAttempt((value) => value + 1);
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 pb-8">
      <ScreenHeader title="Audit log" backHref="/staff" />

      <div className="flex flex-col gap-3 rounded-2xl bg-surface-container p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <FilterDropdownBar
            filters={[
              {
                id: "action",
                label: "Activity",
                options: ACTION_FILTERS,
                selectedValue: actionFilter,
                onChange: (value) => {
                  setLogs(undefined);
                  setActionFilter(value);
                },
              },
            ]}
            size="compact"
            ariaLabel="Filter audit activity"
          />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:w-44">
            <SegmentedControl
              options={[
                { value: "xlsx", label: "Excel (.xlsx)" },
                { value: "csv", label: "CSV" },
              ]}
              selected={format}
              onChange={(value) => setFormat(value === "csv" ? "csv" : "xlsx")}
              size="compact"
              ariaLabel="Audit export format"
            />
          </div>
          <OnlineOnlyButton
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="inline-flex min-h-[var(--touch-target-min)] shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-brand-accent px-4 text-sm font-semibold text-brand-accent-contrast hover:brightness-105 disabled:opacity-60"
          >
            <Download size={16} aria-hidden />
            <span>{exporting ? "Exporting..." : "Export audit trail"}</span>
          </OnlineOnlyButton>
        </div>
      </div>

      {logs === undefined ? (
        <Skeleton className="h-40" />
      ) : logs.length === 0 ? (
        <EmptyState
          scene="records"
          title={actionFilter === "all" ? "Nothing logged yet" : "No matching activity"}
          description={
            actionFilter === "all"
              ? "Staff, sale void, refund, and stock actions show up here."
              : "Switch back to All activity to view other audit entries."
          }
          action={
            actionFilter === "all"
              ? { label: "Manage staff", onClick: () => router.replace("/staff") }
              : { label: "Show all activity", onClick: () => setActionFilter("all") }
          }
        />
      ) : (
        <div className="flex flex-col divide-y divide-outline-variant/30 overflow-hidden rounded-[var(--radius-card)] bg-surface-container-low">
          {logs.map((log) => (
            <div key={log.id} className="flex flex-col gap-0.5 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[length:var(--font-size-body)] font-medium text-on-surface">
                  {ACTION_LABELS[log.action] ?? log.action}
                </p>
                {log.entity_type && (
                  <span className="shrink-0 rounded-full bg-surface-container px-2.5 py-0.5 text-[length:var(--font-size-caption)] text-on-surface-muted">
                    {log.entity_type}
                  </span>
                )}
              </div>
              <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                {log.actor_name ?? `Actor ${log.actor_user_id.slice(0, 8)}`} ·{" "}
                {new Date(log.created_at).toLocaleString()}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

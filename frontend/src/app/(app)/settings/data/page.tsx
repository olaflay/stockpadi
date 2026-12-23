"use client";

import { useState } from "react";
import { Download, Upload, RefreshCw } from "lucide-react";
import { getBusinessProfile } from "@/lib/local-business-profile";
import { db } from "@/lib/db";
import { tenantArray, getLocalBusinessId } from "@/lib/local-tenant";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { useToast } from "@/components/ui/Toast";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { usePendingSyncCount, useFailedSyncCount } from "@/lib/use-pending-sync-count";
import { useLiveQuery } from "dexie-react-hooks";
import { useOnlineStatus } from "@/lib/use-online-status";
import { retryFailedOutboxItems } from "@/features/sync/drain-outbox";
import {
  UnsyncedBackupRestoreBlocked,
  countUnsyncedOutbox,
  restoreBackup,
} from "@/features/data/restore-backup";
import { buildProductsCsv, buildSalesCsv } from "@/features/reports/csv-export";
import { exportAccountingWorkbook } from "@/features/reports/accounting-export";
import { localDateKey } from "@/lib/date";
import { getBrandingConfig } from "@/config/branding";

export default function DataSettingsPage() {
  const user = useCurrentUser();
  const { showToast } = useToast();
  const [pendingBackupFile, setPendingBackupFile] = useState<File | null>(null);
  const [unsyncedWarning, setUnsyncedWarning] = useState<{ file: File; count: number } | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [format, setFormat] = useState<"xlsx" | "csv">("xlsx");
  const [exporting, setExporting] = useState<"products" | "sales" | null>(null);
  const pendingCount = usePendingSyncCount();
  const failedCount = useFailedSyncCount();
  const online = useOnlineStatus();
  const businessId = user.businessId;
  const pullState = useLiveQuery(
    () => businessId ? db.syncPullState.get(`${businessId}:session`) : undefined,
    [businessId],
  );
  const fullySynced = online && pendingCount === 0 && failedCount === 0 && Boolean(pullState?.lastCompletePullAt);

  if (user.accountType !== "BUSINESS_OWNER" && user.accountType !== "ADMIN") {
    return (
      <div>
        <ScreenHeader title="Backup" backHref="/settings" />
        <PermissionDenied requiredAccountType="BUSINESS_OWNER" />
      </div>
    );
  }

  async function handleExportBackup() {
    try {
      const [businessProfile, branches, products, categories, customers, customerCreditMovements, stockMovements, sales, expenses, suppliers, purchases, saleRefunds] = await Promise.all([
        getBusinessProfile(user.businessId),
        tenantArray(db.branches),
        tenantArray(db.products),
        tenantArray(db.categories),
        tenantArray(db.customers),
        tenantArray(db.customerCreditMovements),
        tenantArray(db.stockMovements),
        tenantArray(db.sales),
        tenantArray(db.expenses),
        tenantArray(db.suppliers),
        tenantArray(db.purchases),
        tenantArray(db.saleRefunds),
      ]);

      const branding = getBrandingConfig();
      const backupData = {
        appName: branding.businessName.toLowerCase().replace(/\s+/g, "-"),
        legacyAppName: "stockpadi",
        version: 2,
        exportedAt: new Date().toISOString(),
        data: { businessProfile: businessProfile ? [businessProfile] : [], branches, products, categories, customers, customerCreditMovements, stockMovements, sales, expenses, suppliers, purchases, saleRefunds },
      };

      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Backup downloaded.", "success");
    } catch {
      showToast("Couldn't export the backup. Try again.", "danger");
    }
  }

  function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPendingBackupFile(file);
    event.target.value = "";
  }

  async function proceedWithSelectedBackup(file: File) {
    setPendingBackupFile(null);
    const activeBusinessId = await getLocalBusinessId();
    if (!activeBusinessId) return;
    const unsyncedCount = await countUnsyncedOutbox(activeBusinessId);
    if (unsyncedCount > 0) {
      setUnsyncedWarning({ file, count: unsyncedCount });
      return;
    }
    await executeRestore(file, false);
  }

  async function executeRestore(file: File, discardOutbox: boolean) {
    setRestoringBackup(true);
    try {
      const text = await file.text();
      const backup = JSON.parse(text);
      const branding = getBrandingConfig();
      const validNames = ["stockpadi", "ojapadi", branding.businessName.toLowerCase().replace(/\s+/g, "-")];

      if (!validNames.includes(backup.appName?.toLowerCase()) && !validNames.includes(backup.legacyAppName?.toLowerCase()) || !backup.data) {
        showToast(`That file doesn't look like an authorized backup. Check the file and try again.`, "danger");
        return;
      }

      const { businessProfile, branches, products, categories, customers, customerCreditMovements, creditMovements, stockMovements, sales, expenses, suppliers, purchases, saleRefunds } = backup.data;
      const activeBusinessId = await getLocalBusinessId();
      const importedRows = [businessProfile, branches, products, categories, customers, customerCreditMovements ?? creditMovements, stockMovements, sales, expenses, suppliers, purchases, saleRefunds]
        .flatMap((rows) => Array.isArray(rows) ? rows : []);
      if (!activeBusinessId || importedRows.some((row) => row.businessId && row.businessId !== activeBusinessId)) {
        showToast("This backup was made for a different shop. It can't be restored here.", "danger");
        return;
      }

      const result = await restoreBackup(backup.data, {
        businessId: activeBusinessId,
        discardOutbox,
      });

      if (result.discardedOutboxCount > 0) {
        showToast(
          `Backup restored. ${result.discardedOutboxCount} unsynced change${result.discardedOutboxCount === 1 ? "" : "s"} discarded.`,
          "danger"
        );
      } else {
        showToast("Backup restored.", "success");
      }
      setUnsyncedWarning(null);
      window.location.reload();
    } catch (error) {
      if (error instanceof UnsyncedBackupRestoreBlocked) {
        showToast(error.message, "danger");
      } else {
        showToast("Couldn't restore the backup. Try a different file.", "danger");
      }
    } finally {
      setRestoringBackup(false);
    }
  }

  async function exportData(dataset: "products" | "sales") {
    if (exporting) return;
    setExporting(dataset);
    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();
      const [products, sales] = await db.transaction("r", [db.products, db.sales, db.businessProfile, db.session, db.localUsers], () =>
        Promise.all([
          tenantArray(db.products),
          dataset === "sales" ? tenantArray(db.sales.where("createdAtLocal").between(start, end, true, false)) : [],
        ])
      );
      const blob = format === "xlsx"
        ? await exportAccountingWorkbook(dataset === "sales" ? { dataset, sales, products } : { dataset, products })
        : new Blob(["\uFEFF", dataset === "sales" ? buildSalesCsv(sales, products) : buildProductsCsv(products)], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = dataset === "sales" ? `sales-${localDateKey(now).slice(0, 7)}.${format}` : `products-${localDateKey(now)}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      showToast("Spreadsheet ready.", "success");
    } catch (error) {
      console.error("Spreadsheet export failed:", error);
      showToast(error instanceof Error ? error.message : "Couldn't export the spreadsheet. Try again.", "danger");
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-8">
      <ScreenHeader title="Backup & data" backHref="/settings" />

      <section className="rounded-2xl bg-surface-container p-4 sm:p-5">
        <h2 className="text-xs font-semibold text-on-surface-muted">Save status</h2>
        <p className="mt-1 text-base font-semibold text-on-surface">
          {!online
            ? "Offline. Changes stay on this device."
            : pendingCount > 0
            ? `${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting to upload`
            : failedCount > 0
              ? "Some changes need attention"
              : fullySynced
                ? "Everything is saved"
                : "Still checking for updates"}
        </p>
        {failedCount > 0 ? (
          <div className="mt-3 flex flex-col gap-2 rounded-xl bg-danger-container/75 p-3 text-on-danger-container">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">
                {failedCount} change{failedCount === 1 ? "" : "s"} need attention
              </p>
              <button
                type="button"
                onClick={() => retryFailedOutboxItems()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container-highest px-3 text-xs font-semibold text-on-surface"
              >
                <RefreshCw size={12} aria-hidden />
                Retry all
              </button>
            </div>
            <RippleLink
              href="/settings/data/reconciliation"
              className="flex items-center justify-between pt-1 text-xs font-semibold underline"
            >
              <span>Review changes that need attention</span>
              <span>→</span>
            </RippleLink>
          </div>
        ) : (
          <div className="mt-3 border-t border-outline-variant/25 pt-3">
            <RippleLink
              href="/settings/data/reconciliation"
              className="flex items-center justify-between text-xs font-semibold text-brand-accent hover:underline"
            >
              <span>Review saved changes</span>
              <span>→</span>
            </RippleLink>
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-surface-container p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-on-surface">Backup file</h2>
        <p className="mt-1 mb-4 text-xs leading-relaxed text-on-surface-muted">
          Save a copy of your shop data to keep safe or move to another device.
        </p>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <RippleButton
            type="button"
            onClick={handleExportBackup}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-brand-accent px-5 text-sm font-semibold text-brand-accent-contrast transition-all hover:brightness-105"
          >
            <Download size={17} aria-hidden />
            Export backup
          </RippleButton>
          <label className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-surface-container-high px-5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest">
            <Upload size={17} aria-hidden />
            Import backup
            <input type="file" accept="application/json" onChange={handleFileSelected} className="hidden" />
          </label>
        </div>
      </section>

      <section className="rounded-2xl bg-surface-container p-4 sm:p-5">
        <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-on-surface">Export for accounting</h2>
            <p className="mt-0.5 text-xs text-on-surface-muted">Download products or monthly sales.</p>
          </div>
          <select
            aria-label="Export format"
            value={format}
            disabled={Boolean(exporting)}
            onChange={(event) => setFormat(event.target.value === "csv" ? "csv" : "xlsx")}
            className="min-h-10 w-full rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-brand-accent sm:w-auto"
          >
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="csv">CSV (.csv)</option>
          </select>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2" aria-busy={Boolean(exporting)}>
          {(["products", "sales"] as const).map((dataset) => (
            <RippleButton
              key={dataset}
              type="button"
              disabled={Boolean(exporting)}
              onClick={() => void exportData(dataset)}
              className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-surface-container-high px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-60"
            >
              <Download size={16} aria-hidden />
              {exporting === dataset ? "Preparing…" : dataset === "products" ? "Products" : "Sales this month"}
            </RippleButton>
          ))}
        </div>
      </section>

      {/* Confirmation before reading and verifying backup */}
      {pendingBackupFile && (
        <ConfirmDialog
          isOpen={pendingBackupFile !== null}
          onClose={() => setPendingBackupFile(null)}
          onConfirm={() => proceedWithSelectedBackup(pendingBackupFile)}
          title="Restore backup?"
          description="This replaces current data on this device with records from your backup file. Make sure you want to overwrite local data."
          confirmLabel="Restore backup"
          cancelLabel="Cancel"
          variant="danger"
        />
      )}

      {/* Confirmation if unsynced changes exist locally */}
      {unsyncedWarning && (
        <ConfirmDialog
          isOpen={unsyncedWarning !== null}
          onClose={() => setUnsyncedWarning(null)}
          onConfirm={() => executeRestore(unsyncedWarning.file, true)}
          isBusy={restoringBackup}
          title="Discard unsynced changes?"
          description={`${unsyncedWarning.count} change${unsyncedWarning.count === 1 ? "" : "s"} on this device haven't synced to the cloud yet. Restoring now will overwrite and permanently remove them.`}
          confirmLabel="Discard & restore"
          cancelLabel="Keep unsynced"
          variant="danger"
        />
      )}
    </div>
  );
}

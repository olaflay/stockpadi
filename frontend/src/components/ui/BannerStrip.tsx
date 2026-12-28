"use client";

import { useEffect, useState } from "react";
import { useOnlineStatus } from "@/lib/use-online-status";
import { useFailedSyncCount, usePendingSyncCount } from "@/lib/use-pending-sync-count";
import { useCurrentUserOptional } from "@/features/auth/use-current-user";
import { useSyncRuntimePhase } from "@/features/sync/sync-runtime-state";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { getLocalBusinessId } from "@/lib/local-tenant";
import { useSyncSafety } from "@/lib/use-sync-safety";
import Link from "next/link";

export function BannerStrip() {
  const isOnline = useOnlineStatus();
  const pendingCount = usePendingSyncCount();
  const failedCount = useFailedSyncCount();
  const syncPhase = useSyncRuntimePhase();
  const [showRecoveryNotice, setShowRecoveryNotice] = useState(false);
  const user = useCurrentUserOptional();
  const safety = useSyncSafety();
  const statusDetails = useLiveQuery(async () => {
    const businessId = await getLocalBusinessId();
    if (!businessId) return null;
    const [pull, diagnostics] = await Promise.all([
      db.syncPullState.get(`${businessId}:session`),
      db.syncDiagnostics.where("businessId").equals(businessId).toArray(),
    ]);
    return { lastUpdated: pull?.lastCompletePullAt, failed: diagnostics.some((entry) => !entry.success) };
  }, [user?.id]);
  useEffect(() => {
    if (syncPhase === "idle") {
      const timer = window.setTimeout(() => setShowRecoveryNotice(false), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setShowRecoveryNotice(true), 1800);
    return () => window.clearTimeout(timer);
  }, [syncPhase]);
  const showUnverified = Boolean(
    user?.accountType === "BUSINESS_OWNER" &&
    user.businessStatus &&
    user.businessStatus !== "verified" &&
    user.businessStatus !== "active"
  );
  const neutral = "bg-surface-container-high text-on-surface";
  const warning = "bg-warning-container text-on-warning-container";
  const status = failedCount > 0
    ? { label: isOnline ? "Changes need review" : "Offline · Changes need review", tone: "bg-danger", surface: "bg-danger-container text-on-danger-container", action: true }
    : !isOnline
      ? { label: "Offline · Sales stay on this device", tone: "bg-on-surface-muted", surface: neutral, action: false }
      : syncPhase !== "idle"
        ? { label: syncPhase === "downloading" ? "Checking for updates…" : "Saving changes…", tone: "bg-warning", surface: warning, action: false }
        : statusDetails?.failed
          ? { label: "Connection problem", tone: "bg-warning", surface: warning, action: true }
          : safety?.required || pendingCount > 0
            ? { label: safety?.required ? "Save required" : "Changes waiting to upload", tone: "bg-warning", surface: warning, action: true }
            : statusDetails?.lastUpdated
              ? { label: "All saved", tone: "bg-success", surface: "bg-success-container text-on-success-container", action: false }
              : { label: "Online · Waiting for confirmation", tone: "bg-on-surface-muted", surface: neutral, action: false };
  const hasPersistentStatus = Boolean(
    failedCount > 0 || !isOnline || safety?.required || (syncPhase === "idle" && statusDetails?.failed)
  );
  return (
    <div className="flex w-full flex-col">
      {showRecoveryNotice && !hasPersistentStatus && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--shell-nav-bottom)+var(--shell-safe-bottom)+0.75rem)] z-[var(--z-toast)] flex justify-center px-4 sm:justify-end sm:px-6" role="status" aria-live="polite">
          <div className="pointer-events-auto inline-flex max-w-[min(28rem,calc(100vw-2rem))] items-center gap-2.5 rounded-full bg-surface-container-high px-3.5 py-2 text-xs font-medium text-on-surface shadow-[var(--shadow-elevation-3)] ring-1 ring-outline-variant/25">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-warning animate-pulse motion-reduce:animate-none" />
            <span className="truncate">Still saving in the background. You can keep working.</span>
            <Link href="/settings/sync-health" className="shrink-0 font-semibold text-brand-accent underline-offset-2 hover:underline">Details</Link>
          </div>
        </div>
      )}
      {showUnverified && (
        <div className="bg-warning-container border-b border-warning/20 px-4 py-1 text-center text-[length:var(--font-size-caption)] font-medium leading-tight text-on-warning-container">
          Store setup is waiting for approval
        </div>
      )}

      {hasPersistentStatus && (
        <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 px-gutter py-0.5 text-[length:var(--font-size-caption)] sm:px-gutter-lg ${status.surface}`}>
          <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span aria-hidden data-testid="connection-status-dot" className={`h-2 w-2 shrink-0 rounded-full ${status.tone}`} />
            <span className="font-semibold">{status.label}</span>
          </div>
          {status.action && (
            <Link href="/settings/sync-health" className="ml-auto inline-flex min-h-8 items-center font-semibold underline underline-offset-2">Details</Link>
          )}
        </div>
      )}
    </div>
  );
}

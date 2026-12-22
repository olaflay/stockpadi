"use client";

import { useState, useEffect, useCallback } from "react";
import { callBackend } from "@/features/auth/backend-client";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Server,
  Database,
  ShieldCheck,
  Zap,
  RefreshCw,
  CheckCircle2,
  Download,
} from "lucide-react";
import { getBrandingConfig } from "@/config/branding";

interface SystemStats {
  total_tenants: number;
  verified_tenants: number;
  suspended_tenants: number;
  pending_tenants: number;
  total_users: number;
  total_products: number;
  total_broadcasts: number;
  status: string;
  checked_at: string;
}

export default function AdminSettingsPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const brand = getBrandingConfig().businessName;

  const fetchStats = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await callBackend<{ stats: SystemStats }>("platform-api", {
        action: "get_system_stats",
      });
      setStats(res.stats);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load platform health.", "danger");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await callBackend<{ stats: SystemStats }>("platform-api", {
          action: "get_system_stats",
        });
        if (!ignore) setStats(res.stats);
      } catch (err) {
        if (!ignore) showToast(err instanceof Error ? err.message : "Failed to load platform health.", "danger");
      } finally {
        if (!ignore) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }
    void load();
    return () => { ignore = true; };
  }, [showToast]);

  function handleExportAudit() {
    if (!stats) return;
    const exportData = {
      system: `${brand} Platform`,
      exported_at: new Date().toISOString(),
      cluster: "Supabase Cloud Managed",
      stats,
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${brand.toLowerCase()}-platform-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Snapshot downloaded.", "success");
  }

  const healthLabel = loading
    ? "Checking…"
    : stats?.status === "degraded"
      ? "Degraded"
      : stats
        ? "Healthy"
        : "Unavailable";

  const services = [
    { label: "Database", detail: "Supabase Cloud", icon: Server, state: healthLabel },
    { label: "Access rules", detail: "Row-level security", icon: ShieldCheck, state: "Active" },
    { label: "Stock ledger", detail: "Append-only history", icon: Database, state: "Active" },
    { label: "Hosting", detail: "Vercel", icon: Zap, state: "Active" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-on-surface">Health</h1>
          <p className="mt-0.5 text-sm text-on-surface-muted">
            Platform status and summary for {brand}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchStats(true)}
          disabled={refreshing}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin text-brand-accent" : ""} aria-hidden />
          <span>{refreshing ? "Checking…" : "Refresh"}</span>
        </button>
      </div>

      {/* Core service tiles */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {services.map(({ label, detail, icon: Icon, state }) => (
          <div
            key={label}
            className="flex flex-col justify-between rounded-2xl bg-success-container/55 p-4 text-on-success-container"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium opacity-85">{label}</span>
              <Icon size={16} className="shrink-0 opacity-85" aria-hidden />
            </div>
            <div className="mt-3">
              <p className="text-sm font-semibold text-on-surface">{detail}</p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium">
                <CheckCircle2 size={12} aria-hidden />
                <span>{state}</span>
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Summary counts */}
      <section className="rounded-2xl bg-surface-container-low p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-on-surface">Summary</h2>
          {stats?.checked_at && (
            <span className="text-xs tabular-nums text-on-surface-muted">
              Updated {new Date(stats.checked_at).toLocaleTimeString()}
            </span>
          )}
        </div>

        {loading ? (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            <div className="rounded-xl bg-surface p-4">
              <span className="text-xs font-medium text-on-surface-muted">Businesses</span>
              <p className="mt-1 font-number text-2xl font-bold leading-none tabular-nums text-on-surface">
                {stats?.total_tenants ?? 0}
              </p>
              <p className="mt-1 text-xs text-success">
                {stats?.verified_tenants ?? 0} active
              </p>
            </div>

            <div className="rounded-xl bg-surface p-4">
              <span className="text-xs font-medium text-on-surface-muted">Users</span>
              <p className="mt-1 font-number text-2xl font-bold leading-none tabular-nums text-on-surface">
                {stats?.total_users ?? 0}
              </p>
              <p className="mt-1 text-xs text-on-surface-muted">All stores</p>
            </div>

            <div className="rounded-xl bg-surface p-4">
              <span className="text-xs font-medium text-on-surface-muted">Products</span>
              <p className="mt-1 font-number text-2xl font-bold leading-none tabular-nums text-on-surface">
                {stats?.total_products ?? 0}
              </p>
              <p className="mt-1 text-xs text-on-surface-muted">Tracked items</p>
            </div>

            <div className="rounded-xl bg-surface p-4">
              <span className="text-xs font-medium text-on-surface-muted">Announcements</span>
              <p className="mt-1 font-number text-2xl font-bold leading-none tabular-nums text-on-surface">
                {stats?.total_broadcasts ?? 0}
              </p>
              <p className="mt-1 text-xs text-on-surface-muted">Sent</p>
            </div>
          </div>
        )}
      </section>

      {/* Safeguards & tools */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-2xl bg-surface-container-low p-5">
          <h2 className="text-base font-semibold text-on-surface">Key safeguards</h2>
          <ul className="mt-3 flex flex-col gap-3 text-sm text-on-surface-muted">
            <li>
              <strong className="font-semibold text-on-surface">Stock history is append-only.</strong>{" "}
              Quantities are calculated from movements, never overwritten.
            </li>
            <li>
              <strong className="font-semibold text-on-surface">No card data stored.</strong>{" "}
              Payment methods are saved as labels only.
            </li>
            <li>
              <strong className="font-semibold text-on-surface">Voids require internet.</strong>{" "}
              Refunds and voids stay online-only to keep totals accurate.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl bg-surface-container-low p-5">
          <h2 className="text-base font-semibold text-on-surface">Tools</h2>
          <div className="mt-3 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={!stats}
              onClick={handleExportAudit}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-surface p-3.5 text-left transition-colors hover:bg-surface-container disabled:opacity-50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-on-surface">
                  <Download size={16} aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface">Download snapshot</p>
                  <p className="text-xs text-on-surface-muted">Save current counts as JSON</p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-surface-container-high px-3 py-1 text-xs font-semibold text-on-surface">
                JSON
              </span>
            </button>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void fetchStats(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-surface p-3.5 text-left transition-colors hover:bg-surface-container disabled:opacity-50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-on-surface">
                  <RefreshCw size={16} className={refreshing ? "animate-spin text-brand-accent" : ""} aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface">Refresh live stats</p>
                  <p className="text-xs text-on-surface-muted">Fetch the latest counts from the server</p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-surface-container-high px-3 py-1 text-xs font-semibold text-on-surface">
                {refreshing ? "Checking…" : "Run"}
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

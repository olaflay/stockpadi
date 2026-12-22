"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { callBackend } from "@/features/auth/backend-client";
import { Skeleton } from "@/components/ui/Skeleton";
import { SearchBar } from "@/components/ui/SearchBar";
import {
  ChevronRight,
  RefreshCw,
  ShieldAlert,
  Copy,
  Check,
} from "lucide-react";
import { formatShortDate } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { getBrandingConfig } from "@/config/branding";

interface Tenant {
  id: string;
  name: string;
  business_type: string;
  currency: string;
  is_active: boolean;
  status?: "pending" | "verified" | "suspended" | "rejected";
  deleted_at?: string | null;
  created_at: string;
  owner_name?: string;
  owner_email?: string;
}

type StatusFilter = "all" | "verified" | "pending" | "suspended";

function formatBusinessType(raw: string): string {
  const spaced = raw.replaceAll("_", " ").trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "";
}

function getStatusMeta(tenant: Tenant): { label: string; badgeClass: string } {
  if (tenant.deleted_at) {
    return { label: "Removed", badgeClass: "bg-danger-container/80 text-on-danger-container" };
  }
  if (tenant.status === "pending") {
    return { label: "Pending", badgeClass: "bg-warning-container/80 text-on-warning-container" };
  }
  if (tenant.status === "verified") {
    return { label: "Active", badgeClass: "bg-success-container/80 text-on-success-container" };
  }
  if (tenant.status === "rejected") {
    return { label: "Rejected", badgeClass: "bg-danger-container/80 text-on-danger-container" };
  }
  if (tenant.status === "suspended" || !tenant.is_active) {
    return { label: "Suspended", badgeClass: "bg-danger-container/80 text-on-danger-container" };
  }
  return { label: "Active", badgeClass: "bg-success-container/80 text-on-success-container" };
}

export default function SuperAdminTenantsPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchTenants = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    try {
      const result = await callBackend<{ businesses: Tenant[] }>("platform-api", { action: "list_businesses" });
      setTenants(result.businesses || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load businesses.", "danger");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const result = await callBackend<{ businesses: Tenant[] }>("platform-api", { action: "list_businesses" });
        if (!ignore) setTenants(result.businesses || []);
      } catch (err) {
        if (!ignore) showToast(err instanceof Error ? err.message : "Failed to load businesses.", "danger");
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

  async function updateStatus(tenantId: string, nextActive: boolean, wasPending: boolean) {
    setBusyId(tenantId);
    try {
      const result = await callBackend<{ welcomeEmailSent?: boolean }>("platform-api", {
        action: "set_business_status",
        businessId: tenantId,
        status: nextActive ? "verified" : "suspended",
      });

      const emailWarning = result.welcomeEmailSent === false;
      showToast(
        nextActive
          ? emailWarning
            ? `${wasPending ? "Business approved" : "Business activated"}. Open it to resend the email.`
            : result.welcomeEmailSent
              ? `${wasPending ? "Business approved" : "Business activated"} and email sent.`
              : wasPending ? "Business approved." : "Business activated."
          : "Business suspended.",
        nextActive && !emailWarning ? "success" : "warning"
      );

      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenantId
            ? { ...t, is_active: nextActive, status: nextActive ? "verified" : "suspended" }
            : t
        )
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update business status.", "danger");
    } finally {
      setBusyId(null);
    }
  }

  async function restoreTenant(tenant: Tenant) {
    setBusyId(tenant.id);
    try {
      await callBackend("platform-api", { action: "restore_business", businessId: tenant.id, confirmation: tenant.name });
      setTenants((items) =>
        items.map((item) =>
          item.id === tenant.id ? { ...item, deleted_at: null, is_active: true, status: "verified" } : item
        )
      );
      showToast("Business restored.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not restore this business.", "danger");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard?.writeText(id);
      setCopiedId(id);
      showToast("Business ID copied.", "neutral");
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      showToast("Could not copy ID.", "warning");
    }
  }

  const metrics = useMemo(() => {
    const total = tenants.length;
    // Status is the source of truth; is_active is also true for 'pending'.
    const verified = tenants.filter((t) => t.status === "verified").length;
    const pending = tenants.filter((t) => t.status === "pending").length;
    const suspended = tenants.filter((t) => t.status === "suspended" || (!t.is_active && t.status !== "pending")).length;
    return { total, verified, pending, suspended };
  }, [tenants]);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenants.filter((t) => {
      if (q) {
        const matches =
          t.name.toLowerCase().includes(q) ||
          t.owner_name?.toLowerCase().includes(q) ||
          t.owner_email?.toLowerCase().includes(q) ||
          t.business_type.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q);
        if (!matches) return false;
      }

      if (statusFilter === "verified") return t.status === "verified";
      if (statusFilter === "pending") return t.status === "pending";
      if (statusFilter === "suspended") return t.status === "suspended" || (!t.is_active && t.status !== "pending");
      return true;
    });
  }, [tenants, searchQuery, statusFilter]);

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-10 w-24 rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
        <Skeleton className="h-14 rounded-full" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  const statTiles: {
    id: StatusFilter;
    label: string;
    count: number;
    tone: string;
    ring: string;
  }[] = [
    { id: "all", label: "Total", count: metrics.total, tone: "bg-surface-container-low text-on-surface", ring: "ring-on-surface/25" },
    { id: "verified", label: "Active", count: metrics.verified, tone: "bg-success-container/70 text-on-success-container", ring: "ring-success/50" },
    { id: "pending", label: "Pending", count: metrics.pending, tone: "bg-warning-container/70 text-on-warning-container", ring: "ring-warning/50" },
    { id: "suspended", label: "Suspended", count: metrics.suspended, tone: "bg-danger-container/70 text-on-danger-container", ring: "ring-danger/50" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-on-surface">Businesses</h1>
          <p className="mt-0.5 text-sm text-on-surface-muted">
            Manage stores on {getBrandingConfig().businessName}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchTenants(true)}
          disabled={refreshing}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin text-brand-accent" : ""} aria-hidden />
          <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
        </button>
      </div>

      {/* Summary tiles also act as the single status filter */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3" role="group" aria-label="Filter businesses by status">
        {statTiles.map((tile) => {
          const active = statusFilter === tile.id;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => setStatusFilter(tile.id)}
              aria-pressed={active}
              className={`flex flex-col items-start justify-between rounded-2xl p-4 text-left transition-all active:scale-[0.98] ${tile.tone} ${
                active ? `ring-2 ${tile.ring}` : "hover:brightness-97"
              }`}
            >
              <span className="text-xs font-medium opacity-80">{tile.label}</span>
              <span className="mt-2 font-number text-2xl font-bold leading-none tabular-nums sm:text-3xl">
                {tile.count}
              </span>
            </button>
          );
        })}
      </div>

      <SearchBar
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search businesses, owners, or ID"
        ariaLabel="Search businesses by name, owner, email, type, or ID"
        shape="standalone"
      />

      {filteredTenants.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-surface-container-low px-6 py-14 text-center">
          <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-surface-container-high text-on-surface-muted">
            <ShieldAlert size={22} aria-hidden />
          </span>
          <p className="text-base font-semibold text-on-surface">No businesses found</p>
          <p className="mt-1 max-w-sm text-sm text-on-surface-muted">
            {searchQuery.trim()
              ? `Nothing matched "${searchQuery.trim()}".`
              : "No businesses in this view right now."}
          </p>
          {(searchQuery.trim() || statusFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setStatusFilter("all");
              }}
              className="mt-4 inline-flex min-h-10 items-center rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
            >
              Show all businesses
            </button>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-outline-variant/35 overflow-hidden rounded-2xl bg-surface-container-low">
          {filteredTenants.map((tenant) => {
            const status = getStatusMeta(tenant);
            const isPending = tenant.status === "pending";
            const isBusy = busyId === tenant.id;
            const businessType = formatBusinessType(tenant.business_type);
            const initial = tenant.name.trim().slice(0, 1).toLocaleUpperCase() || "B";

            return (
              <li
                key={tenant.id}
                className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-surface-container/60 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-sm font-bold text-on-surface-muted"
                  >
                    {initial}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/businesses/${tenant.id}`}
                        className="truncate text-base font-semibold text-on-surface transition-colors hover:text-brand-accent"
                      >
                        {tenant.name}
                      </Link>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-semibold ${status.badgeClass}`}
                      >
                        {status.label}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-on-surface-muted">
                      <span>{tenant.owner_name || "No owner"}</span>
                      {tenant.owner_email && <span className="break-all">{tenant.owner_email}</span>}
                      {businessType && <span>{businessType}</span>}
                      <span>{formatShortDate(tenant.created_at.split("T")[0])}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyId(tenant.id)}
                        className="inline-flex items-center gap-1 rounded px-1 font-mono text-[11px] text-on-surface-muted transition-colors hover:bg-surface-container-high hover:text-on-surface"
                        title="Copy business ID"
                      >
                        {copiedId === tenant.id ? (
                          <Check size={11} className="text-success" aria-hidden />
                        ) : (
                          <Copy size={11} aria-hidden />
                        )}
                        <span>{tenant.id.slice(0, 8)}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-2 pl-[3.25rem] sm:pl-0">
                  {isPending ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void updateStatus(tenant.id, true, true)}
                      className="inline-flex min-h-10 items-center rounded-full bg-brand-accent px-4 text-xs font-semibold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
                    >
                      {isBusy ? "Approving…" : "Approve"}
                    </button>
                  ) : tenant.deleted_at ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void restoreTenant(tenant)}
                      className="inline-flex min-h-10 items-center rounded-full bg-success-container px-4 text-xs font-semibold text-on-success-container transition-all hover:brightness-95 disabled:opacity-50"
                    >
                      {isBusy ? "Restoring…" : "Restore"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void updateStatus(tenant.id, !tenant.is_active, false)}
                      className={`inline-flex min-h-10 items-center rounded-full px-4 text-xs font-semibold transition-all disabled:opacity-50 ${
                        tenant.is_active
                          ? "bg-danger-container/80 text-on-danger-container hover:bg-danger-container"
                          : "bg-success-container text-on-success-container hover:brightness-95"
                      }`}
                    >
                      {isBusy ? "Updating…" : tenant.is_active ? "Suspend" : "Activate"}
                    </button>
                  )}

                  <Link
                    href={`/admin/businesses/${tenant.id}`}
                    className="inline-flex min-h-10 items-center gap-0.5 rounded-full bg-surface-container-high pl-3.5 pr-2.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
                  >
                    <span>Open</span>
                    <ChevronRight size={14} aria-hidden />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

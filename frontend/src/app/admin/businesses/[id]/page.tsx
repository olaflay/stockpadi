"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { callBackend } from "@/features/auth/backend-client";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  Store,
  Power,
  ArrowLeft,
  Copy,
  Check,
  Mail,
  CheckCircle2,
  MapPin,
  RefreshCw,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { formatShortDate } from "@/lib/format";
import { Modal } from "@/components/ui/Modal";

interface BranchDetail {
  id: string;
  name: string;
  address?: string;
  is_active: boolean;
  deleted_at?: string | null;
}

interface BusinessDetail {
  id: string;
  name: string;
  business_type: string;
  currency: string;
  status?: "pending" | "verified" | "suspended" | "rejected";
  is_active: boolean;
  deleted_at?: string | null;
  created_at: string;
  updated_at?: string;
  owner_name?: string;
  owner_id?: string | null;
  owner_email?: string | null;
  owner_email_verified?: boolean | null;
  branches?: BranchDetail[];
  branch_count?: number;
  product_count?: number;
  worker_count?: number;
}

function formatBusinessType(raw: string): string {
  const spaced = raw.replaceAll("_", " ").trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "";
}

function getStatusMeta(business: BusinessDetail): { label: string; badgeClass: string } {
  if (business.deleted_at) {
    return { label: "Removed", badgeClass: "bg-danger-container/80 text-on-danger-container" };
  }
  if (business.status === "pending") {
    return { label: "Pending", badgeClass: "bg-warning-container/80 text-on-warning-container" };
  }
  if (business.status === "verified" && business.is_active) {
    return { label: "Active", badgeClass: "bg-success-container/80 text-on-success-container" };
  }
  if (business.status === "rejected") {
    return { label: "Rejected", badgeClass: "bg-danger-container/80 text-on-danger-container" };
  }
  return { label: "Suspended", badgeClass: "bg-danger-container/80 text-on-danger-container" };
}

export default function AdminBusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [business, setBusiness] = useState<BusinessDetail | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");

  const fetchDetail = useCallback(async (isSilent = false) => {
    if (!id) return;
    if (!isSilent) setLoading(true);
    else setRefreshing(true);

    try {
      const res = await callBackend<{ business: BusinessDetail | null }>("platform-api", {
        action: "get_business",
        businessId: id,
      });
      setBusiness(res.business);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load store details.", "danger");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      if (!id) return;
      try {
        const res = await callBackend<{ business: BusinessDetail | null }>("platform-api", {
          action: "get_business",
          businessId: id,
        });
        if (!ignore) setBusiness(res.business);
      } catch (err) {
        if (!ignore) showToast(err instanceof Error ? err.message : "Failed to load store details.", "danger");
      } finally {
        if (!ignore) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }
    void load();
    return () => { ignore = true; };
  }, [id, showToast]);

  async function handleToggleStatus() {
    if (!business || business.deleted_at) return;
    setToggling(true);
    const newStatus = business.status !== "verified";
    try {
      const result = await callBackend<{ welcomeEmailSent?: boolean }>("platform-api", {
        action: "set_business_status",
        businessId: business.id,
        status: newStatus ? "verified" : "suspended",
      });

      showToast(
        newStatus
          ? result.welcomeEmailSent === false
            ? "Store approved. Use Resend approval email to try again."
            : result.welcomeEmailSent ? "Store approved and approval email sent." : "Store approved."
          : "Store suspended.",
        newStatus && result.welcomeEmailSent !== false ? "success" : "warning"
      );
      setBusiness((prev) =>
        prev
          ? {
              ...prev,
              is_active: newStatus,
              status: newStatus ? "verified" : "suspended",
            }
          : null
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update store status.", "danger");
    } finally {
      setToggling(false);
    }
  }

  async function handleResendApproval() {
    if (!business || toggling) return;
    setToggling(true);
    try {
      const result = await callBackend<{ welcomeEmailSent: boolean }>("platform-api", {
        action: "resend_approval_email",
        businessId: business.id,
      });
      showToast(
        result.welcomeEmailSent ? "Approval email sent." : "Approval email could not be sent.",
        result.welcomeEmailSent ? "success" : "warning"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not resend the approval email.", "danger");
    } finally {
      setToggling(false);
    }
  }

  async function handleSoftDeleteOrRestore() {
    if (!business) return;
    setToggling(true);
    const wasDeleted = Boolean(business.deleted_at);
    try {
      await callBackend("platform-api", {
        action: wasDeleted ? "restore_business" : "soft_delete_business",
        businessId: business.id,
        ...(wasDeleted ? {} : { confirmation: deleteConfirmation }),
      });
      setShowDeleteModal(false);
      setDeleteConfirmation("");
      await fetchDetail(true);
      showToast(
        wasDeleted
          ? "Business access restored. Its records were kept."
          : "Business access removed. Its records were kept.",
        "success"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update business access.", "danger");
    } finally {
      setToggling(false);
    }
  }

  async function handleCopyId() {
    if (!business?.id) return;
    try {
      await navigator.clipboard?.writeText(business.id);
      setCopiedId(true);
      showToast("Business ID copied.", "neutral");
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      showToast("Could not copy ID.", "warning");
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-9 w-36 rounded-full" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!business) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl bg-surface-container-low px-6 py-16 text-center">
        <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-surface-container-high text-on-surface-muted">
          <Store size={22} aria-hidden />
        </span>
        <p className="text-base font-semibold text-on-surface">Store not found</p>
        <p className="mt-1 max-w-sm text-sm text-on-surface-muted">
          This store ID does not exist or is no longer available.
        </p>
        <Link
          href="/admin"
          className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
        >
          <ArrowLeft size={14} aria-hidden />
          <span>Back to businesses</span>
        </Link>
      </div>
    );
  }

  const isVerified = !business.deleted_at && business.is_active && business.status === "verified";
  const status = getStatusMeta(business);
  const businessType = formatBusinessType(business.business_type);
  const initial = business.name.trim().slice(0, 1).toLocaleUpperCase() || "B";

  return (
    <div className="flex flex-col gap-5">
      {/* Top breadcrumb and actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/admin"
          className="inline-flex w-fit min-h-10 items-center gap-1.5 rounded-full pr-2 text-sm font-semibold text-on-surface-muted transition-colors hover:text-on-surface"
        >
          <ArrowLeft size={16} aria-hidden />
          <span>Businesses</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchDetail(true)}
            disabled={refreshing}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin text-brand-accent" : ""} aria-hidden />
            <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
          </button>

          {!business.deleted_at && (
            <button
              type="button"
              onClick={() => void handleToggleStatus()}
              disabled={toggling}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all disabled:opacity-50 ${
                isVerified
                  ? "bg-danger-container/80 text-on-danger-container hover:bg-danger-container"
                  : business.status === "pending"
                    ? "bg-brand-accent text-brand-accent-contrast hover:brightness-105"
                    : "bg-success-container text-on-success-container hover:brightness-95"
              }`}
            >
              <Power size={14} aria-hidden />
              <span>{isVerified ? "Suspend" : business.status === "pending" ? "Approve" : "Activate"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => (business.deleted_at ? void handleSoftDeleteOrRestore() : setShowDeleteModal(true))}
            disabled={toggling}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all disabled:opacity-50 ${
              business.deleted_at
                ? "bg-success-container text-on-success-container hover:brightness-95"
                : "bg-surface-container-high text-danger hover:bg-danger-container/60"
            }`}
          >
            {business.deleted_at ? <RotateCcw size={14} aria-hidden /> : <Trash2 size={14} aria-hidden />}
            <span>{business.deleted_at ? "Restore" : "Remove"}</span>
          </button>
        </div>
      </div>

      {/* Store header card */}
      <section className="rounded-2xl bg-surface-container-low p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-surface-container-high text-lg font-bold text-on-surface-muted"
          >
            {initial}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-on-surface">
                {business.name}
              </h1>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-semibold ${status.badgeClass}`}
              >
                {status.label}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-on-surface-muted">
              {businessType && <span>{businessType}</span>}
              <span>{business.currency}</span>
              <span>Joined {formatShortDate(business.created_at.split("T")[0])}</span>
              <button
                type="button"
                onClick={() => void handleCopyId()}
                className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2.5 py-0.5 font-mono text-[11px] text-on-surface-muted transition-colors hover:bg-surface-container-highest hover:text-on-surface"
                title="Copy business ID"
              >
                {copiedId ? (
                  <Check size={11} className="text-success" aria-hidden />
                ) : (
                  <Copy size={11} aria-hidden />
                )}
                <span className="max-w-[14rem] truncate">{business.id}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setDeleteConfirmation("");
        }}
        title="Remove business access"
        variant="dialog"
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-on-surface-muted">
            The owner and staff will lose access. Sales and stock records are kept, and you can restore access later.
          </p>
          <label
            htmlFor="business-delete-confirmation"
            className="flex flex-col gap-2 text-xs font-medium text-on-surface"
          >
            <span>
              Type <strong className="font-semibold">{business.name}</strong> to confirm
            </span>
            <input
              id="business-delete-confirmation"
              value={deleteConfirmation}
              onChange={(event) => setDeleteConfirmation(event.target.value)}
              autoComplete="off"
              className="min-h-11 rounded-xl bg-surface-container px-3.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-danger/40"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowDeleteModal(false);
                setDeleteConfirmation("");
              }}
              className="inline-flex min-h-10 items-center rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={toggling || deleteConfirmation !== business.name}
              onClick={() => void handleSoftDeleteOrRestore()}
              className="inline-flex min-h-10 items-center rounded-full bg-danger px-4 text-xs font-semibold text-on-danger transition-all hover:brightness-105 disabled:opacity-50"
            >
              {toggling ? "Removing…" : "Remove business"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Detail cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Owner */}
        <section className="flex flex-col gap-4 rounded-2xl bg-surface-container-low p-5">
          <h2 className="text-base font-semibold text-on-surface">Owner</h2>

          <div className="flex flex-col gap-3">
            <div>
              <span className="text-xs font-medium text-on-surface-muted">Name</span>
              <p className="mt-0.5 text-sm font-semibold text-on-surface">
                {business.owner_name || "Unknown owner"}
              </p>
            </div>

            <div>
              <span className="text-xs font-medium text-on-surface-muted">Email</span>
              <p className="mt-0.5 break-all text-sm text-on-surface">
                {business.owner_email || "Not available"}
              </p>
              {business.owner_email_verified != null && (
                <p className="mt-0.5 text-xs text-on-surface-muted">
                  {business.owner_email_verified ? "Verified" : "Verification pending"}
                </p>
              )}
            </div>

            {business.owner_id && (
              <div>
                <span className="text-xs font-medium text-on-surface-muted">Owner ID</span>
                <p className="mt-0.5 truncate font-mono text-[11px] text-on-surface-muted">
                  {business.owner_id}
                </p>
              </div>
            )}

            {isVerified && business.owner_email && (
              <button
                type="button"
                onClick={() => void handleResendApproval()}
                disabled={toggling}
                className="inline-flex w-fit min-h-10 items-center gap-1.5 rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
              >
                <Mail size={14} aria-hidden />
                <span>Resend approval email</span>
              </button>
            )}
          </div>
        </section>

        {/* Scale & branches */}
        <section className="flex flex-col gap-4 rounded-2xl bg-surface-container-low p-5">
          <h2 className="text-base font-semibold text-on-surface">Scale</h2>

          <dl className="divide-y divide-outline-variant/35 overflow-hidden rounded-xl bg-surface">
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <dt className="text-xs font-medium text-on-surface-muted">Branches</dt>
              <dd className="font-number text-base font-bold tabular-nums text-on-surface">
                {business.branch_count ?? 0}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <dt className="text-xs font-medium text-on-surface-muted">Products</dt>
              <dd className="font-number text-base font-bold tabular-nums text-on-surface">
                {business.product_count ?? 0}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <dt className="text-xs font-medium text-on-surface-muted">Staff</dt>
              <dd className="font-number text-base font-bold tabular-nums text-on-surface">
                {business.worker_count ?? 0}
              </dd>
            </div>
          </dl>

          {business.branches && business.branches.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface-muted">Branches</span>
              <ul className="max-h-36 divide-y divide-outline-variant/35 overflow-y-auto rounded-xl bg-surface">
                {business.branches.map((branch) => (
                  <li key={branch.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <MapPin size={12} className="shrink-0 text-on-surface-muted" aria-hidden />
                      <span className="truncate font-medium text-on-surface">{branch.name}</span>
                    </div>
                    <span className="shrink-0 text-[length:var(--font-size-caption)] text-on-surface-muted">
                      {branch.is_active ? "Active" : "Inactive"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Safeguards */}
        <section className="flex flex-col gap-4 rounded-2xl bg-surface-container-low p-5">
          <h2 className="text-base font-semibold text-on-surface">Safeguards</h2>

          <dl className="flex flex-col gap-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-on-surface-muted">Data isolation</dt>
              <dd className="inline-flex items-center gap-1 font-semibold text-success">
                <CheckCircle2 size={12} aria-hidden />
                <span>Active</span>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2">
              <dt className="text-on-surface-muted">Stock ledger</dt>
              <dd className="font-semibold text-on-surface">Append-only</dd>
            </div>

            <div className="flex items-center justify-between gap-2">
              <dt className="text-on-surface-muted">Offline mode</dt>
              <dd className="font-semibold text-on-surface">Enabled</dd>
            </div>

            <div className="flex items-center justify-between gap-2">
              <dt className="text-on-surface-muted">Card storage</dt>
              <dd className="font-semibold text-on-surface">None</dd>
            </div>
          </dl>

          <p className="mt-auto rounded-xl bg-surface-container px-3 py-2.5 text-xs text-on-surface-muted">
            This store&apos;s data is isolated from every other business.
          </p>
        </section>
      </div>
    </div>
  );
}

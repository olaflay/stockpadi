"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCheck,
  ChevronRight,
  CloudOff,
  HandCoins,
  Mail,
  Megaphone,
  PackageMinus,
  RefreshCw,
} from "lucide-react";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/ErrorState";
import { PermissionDenied } from "@/components/ui/PermissionDenied";
import { Modal } from "@/components/ui/Modal";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";
import { useAlertCenter } from "@/features/alerts/use-alert-center";
import type { Alert, AlertType } from "@/features/alerts/get-alerts";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";
import { formatRelativeTime } from "@/lib/date";
import { getBrandingConfig } from "@/config/branding";

type AlertFilter = "all" | "unread" | "messages";

const ALERT_ICONS: Record<AlertType, React.ElementType> = {
  low_stock: PackageMinus,
  expiring: AlertTriangle,
  unsynced: CloudOff,
  customer_credit: HandCoins,
  broadcast: Megaphone,
  direct: Mail,
  pwa_update: RefreshCw,
};

function getAlertTone(alert: Alert): { iconBg: string; tagBg: string } {
  if (alert.priority === 1 || alert.type === "expiring") {
    return {
      iconBg: "bg-danger-container text-on-danger-container",
      tagBg: "bg-danger-container/80 text-on-danger-container",
    };
  }
  if (alert.type === "low_stock") {
    return {
      iconBg: "bg-warning-container text-on-warning-container",
      tagBg: "bg-warning-container/80 text-on-warning-container",
    };
  }
  if (alert.type === "direct") {
    return {
      iconBg: "bg-secondary-container text-on-secondary-container",
      tagBg: "bg-secondary-container/80 text-on-secondary-container",
    };
  }
  if (alert.type === "broadcast") {
    return {
      iconBg: "bg-brand-container text-on-brand-container",
      tagBg: "bg-brand-container/80 text-on-brand-container",
    };
  }
  if (alert.type === "customer_credit") {
    return {
      iconBg: "bg-secondary-container text-on-secondary-container",
      tagBg: "bg-surface-container-high text-on-surface-muted",
    };
  }
  if (alert.type === "pwa_update") {
    return {
      iconBg: "bg-brand-container text-on-brand-container",
      tagBg: "bg-brand-container/80 text-on-brand-container",
    };
  }
  return {
    iconBg: "bg-surface-container-high text-on-surface-muted",
    tagBg: "bg-surface-container-high text-on-surface-muted",
  };
}

function getSenderLabel(alert: Alert): string {
  const brand = getBrandingConfig().businessName;
  if (alert.type === "direct") return `Direct from ${brand}`;
  if (alert.type === "broadcast") return `${brand} update`;
  if (alert.type === "low_stock") return "Stock alert";
  if (alert.type === "expiring") return "Expiry alert";
  if (alert.type === "customer_credit") return "Credit balance";
  if (alert.type === "pwa_update") return "App update";
  return "Sync status";
}

export default function AlertsPage() {
  const user = useCurrentUser();
  const {
    alerts,
    unreadCount,
    isLoading,
    error,
    markRead,
    markAllRead,
    readIds,
    broadcastError,
    retryBroadcasts,
    hasMore,
    loadMore,
    loadingMore,
  } = useAlertCenter();

  const [filter, setFilter] = useState<AlertFilter>("all");
  const [visibleCount, setVisibleCount] = useState(50);
  const [activeAlert, setActiveAlert] = useState<Alert | null>(null);

  const messageCount = useMemo(
    () => alerts.filter((alert) => alert.type === "broadcast" || alert.type === "direct").length,
    [alerts],
  );

  const filteredAlerts = useMemo(() => {
    if (filter === "unread") return alerts.filter((alert) => !readIds.has(alert.id));
    if (filter === "messages") return alerts.filter((alert) => alert.type === "broadcast" || alert.type === "direct");
    return alerts;
  }, [alerts, filter, readIds]);

  if (!hasCapability(user, "VIEW_ALERTS")) {
    return <PermissionDenied requiredCapabilities={["VIEW_ALERTS"]} />;
  }

  function openAlert(alert: Alert) {
    setActiveAlert(alert);
    if (!readIds.has(alert.id)) {
      markRead([alert.id]);
    }
  }

  const ActiveIcon = activeAlert ? ALERT_ICONS[activeAlert.type] : null;
  const activeTone = activeAlert ? getAlertTone(activeAlert) : null;

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      <ScreenHeader title="Alerts" backHref="/dashboard" />

      {/* Sticky compact filter strip pinned flush under TopStoreHeader */}
      <div
        data-sticky-filter-bar=""
        className="sticky top-0 z-20 -mx-gutter mb-2 flex items-center justify-between gap-[var(--filter-control-gap)] bg-surface px-gutter py-[var(--filter-bar-py)] sm:-mx-gutter-lg sm:px-gutter-lg"
      >
        <div className="flex min-w-0 items-center gap-[var(--filter-control-gap)] overflow-x-auto no-scrollbar" role="tablist" aria-label="Filter alerts">
          {([
            { id: "all", label: "All", count: alerts.length },
            { id: "unread", label: "Unread", count: unreadCount },
            { id: "messages", label: "Messages", count: messageCount },
          ] as const).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`inline-flex h-[var(--filter-control-height)] min-h-[var(--filter-control-height)] shrink-0 items-center gap-1.5 rounded-full px-[var(--filter-control-px)] text-xs font-semibold transition-colors ${
                  active
                    ? "bg-brand-container text-on-brand-container"
                    : "bg-surface-container text-on-surface-muted hover:bg-surface-container-high hover:text-on-surface"
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                      active
                        ? "bg-brand-accent/20 text-on-brand-container"
                        : "bg-surface-container-highest text-on-surface-muted"
                    }`}
                  >
                    {tab.count > 99 ? "99+" : tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex h-[var(--filter-control-height)] min-h-[var(--filter-control-height)] shrink-0 items-center gap-1.5 rounded-full bg-surface-container-high px-[var(--filter-control-px)] text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
          >
            <CheckCheck size={14} aria-hidden />
            <span className="hidden sm:inline">Mark all read</span>
            <span className="sm:hidden">Read all</span>
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 pb-4">
        {broadcastError && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container px-4 py-3 text-sm text-on-surface-muted"
          >
            <p className="min-w-0 flex-1">{broadcastError}</p>
            <RippleButton
              type="button"
              onClick={retryBroadcasts}
              className="min-h-9 shrink-0 rounded-full bg-surface-container-high px-3.5 text-xs font-semibold text-brand-accent"
            >
              Retry
            </RippleButton>
          </div>
        )}

        {isLoading ? (
          <div className="flex flex-col gap-2.5 py-1">
            <Skeleton className="h-[74px] rounded-2xl" />
            <Skeleton className="h-[74px] rounded-2xl" />
            <Skeleton className="h-[74px] rounded-2xl" />
          </div>
        ) : error ? (
          <ErrorState message="Couldn't load alerts." onRetry={() => window.location.reload()} />
        ) : filteredAlerts.length === 0 ? (
          <EmptyState
            scene="shop"
            title={filter === "unread" ? "All caught up" : filter === "messages" ? "No messages yet" : "All clear"}
            description={
              filter === "unread"
                ? "You have read every alert and message."
                : filter === "messages"
                  ? "Announcements and direct updates will appear here."
                  : user.accountType === "WORKER"
                    ? "No low-stock warnings for your assigned branches right now."
                    : "No low stock or expiry warnings right now."
            }
            action={
              filter !== "all"
                ? { label: "View all alerts", onClick: () => setFilter("all") }
                : { label: "Go to Dashboard", href: "/dashboard" }
            }
          />
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Alerts list">
            {filteredAlerts.slice(0, visibleCount).map((alert) => {
              const Icon = ALERT_ICONS[alert.type];
              const tone = getAlertTone(alert);
              const isUnread = !readIds.has(alert.id);
              const timeLabel = formatRelativeTime(alert.createdAt);

              return (
                <li key={alert.id}>
                  <button
                    type="button"
                    onClick={() => openAlert(alert)}
                    className={`flex w-full items-center gap-3.5 rounded-2xl p-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent ${
                      isUnread
                        ? "bg-surface-container-high hover:bg-surface-container-highest"
                        : "bg-surface-container hover:bg-surface-container-high"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${tone.iconBg}`}
                    >
                      <Icon size={18} />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span
                          className={`truncate text-[length:var(--font-size-body-lg)] leading-snug text-on-surface ${
                            isUnread ? "font-semibold" : "font-medium"
                          }`}
                        >
                          {alert.title}
                        </span>
                        {isUnread && (
                          <span
                            aria-label="Unread"
                            className="size-2 shrink-0 rounded-full bg-brand-accent"
                          />
                        )}
                      </span>

                      <span className="mt-0.5 line-clamp-2 break-words text-[length:var(--font-size-body)] leading-snug text-on-surface-muted">
                        {alert.description}
                      </span>

                      <span className="mt-1.5 flex flex-wrap items-center gap-2">
                        {alert.badgeLabel && (
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone.tagBg}`}>
                            {alert.badgeLabel}
                          </span>
                        )}
                        {timeLabel && (
                          <span className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                            {timeLabel}
                          </span>
                        )}
                      </span>
                    </span>

                    <ChevronRight size={18} className="shrink-0 text-on-surface-muted/70" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {(visibleCount < filteredAlerts.length || hasMore) && (
          <RippleButton
            type="button"
            disabled={loadingMore}
            onClick={() => {
              setVisibleCount((count) => count + 50);
              if (visibleCount >= filteredAlerts.length) loadMore();
            }}
            className="mt-1 min-h-[var(--touch-target-min)] rounded-full bg-surface-container-high px-5 text-xs font-semibold text-on-surface hover:bg-surface-container-highest disabled:opacity-50"
          >
            {loadingMore ? "Loading…" : "Show more"}
          </RippleButton>
        )}
      </div>

      {/* Full message reader modal with blurred backdrop */}
      <Modal
        isOpen={Boolean(activeAlert)}
        onClose={() => setActiveAlert(null)}
        title={activeAlert?.title ?? "Alert details"}
        backdropBlur
        maxWidth="max-w-md lg:max-w-[min(520px,40vw)]"
      >
        {activeAlert && ActiveIcon && activeTone && (
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${activeTone.iconBg}`}
              >
                <ActiveIcon size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-on-surface">{getSenderLabel(activeAlert)}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-on-surface-muted">
                  {activeAlert.badgeLabel && (
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${activeTone.tagBg}`}>
                      {activeAlert.badgeLabel}
                    </span>
                  )}
                  {activeAlert.createdAt && <span>{formatRelativeTime(activeAlert.createdAt)}</span>}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-surface-container p-4">
              <p className="whitespace-pre-wrap break-words text-[length:var(--font-size-body-lg)] leading-relaxed text-on-surface">
                {activeAlert.description}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveAlert(null)}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-surface-container-high px-5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
              >
                Close
              </button>
              {activeAlert.href && (
                  <RippleLink
                  href={activeAlert.href}
                  onClick={(event) => {
                    if (activeAlert.type === "pwa_update") {
                      event.preventDefault();
                      window.dispatchEvent(new CustomEvent("stockpadi:pwa-open-update"));
                    }
                    setActiveAlert(null);
                  }}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-accent px-5 text-sm font-semibold text-brand-accent-contrast transition-all hover:brightness-105"
                >
                  {activeAlert.actionLabel ?? "Open"}
                </RippleLink>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

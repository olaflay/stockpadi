"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useCachedLiveQuery } from "@/hooks/use-cached-live-query";
import { getAlerts, getAlertCounts, type Alert } from "./get-alerts";
import { usePendingSyncCount } from "@/lib/use-pending-sync-count";
import { useCurrentUserOptional } from "@/features/auth/use-current-user";
import { useAlertReadState } from "./alert-read-state";
import { alertScope, useBroadcasts } from "./BroadcastProvider";
import { sanitizeInternalActionHref } from "./broadcast-template";

function useAlertQueryOptions() {
  const user = useCurrentUserOptional();
  const branches = (user?.branchIds ?? []).join(",");
  const worker = user?.accountType === "WORKER";
  return useMemo(() => ({
    branchScope: worker ? (branches ? branches.split(",") : []) : null,
    lowStockOnly: worker,
  }), [worker, branches]);
}

/** Count unread alerts and messages so the bell badge matches the Unread list. */
export function useAlertBadgeCount(): number {
  const unsyncedCount = usePendingSyncCount();
  const user = useCurrentUserOptional();
  const options = useAlertQueryOptions();
  const { readIds } = useAlertReadState(alertScope(user));
  const { broadcasts } = useBroadcasts();
  const conditions = useCachedLiveQuery(
    "header-alert-counts",
    `${user?.id ?? "anon"}:${options.lowStockOnly ? "worker" : "owner"}:${options.branchScope ? options.branchScope.join(",") : "all"}:${unsyncedCount}:${readIds.size}`,
    () => getAlertCounts(unsyncedCount, readIds, options),
    [unsyncedCount, readIds, options, user?.businessId],
    user?.businessId,
    0,
  ) ?? 0;
  return conditions + broadcasts.filter((row) => !readIds.has(`broadcast-${row.id}`)).length;
}

export function useAlertCenter() {
  const unsyncedCount = usePendingSyncCount();
  const user = useCurrentUserOptional();
  const options = useAlertQueryOptions();
  const { readIds, markRead, markViewed } = useAlertReadState(alertScope(user));
  const feed = useBroadcasts();
  const result = useLiveQuery(async () => {
    try {
      return { alerts: await getAlerts(unsyncedCount, options), error: null as string | null };
    } catch {
      return { alerts: [] as Alert[], error: "Couldn't load alerts." };
    }
  }, [unsyncedCount, options, user?.businessId]);
  const alerts = useMemo(() => [
    ...feed.broadcasts.map((row): Alert => {
      const isDirect = row.scope === "direct";
      const isUrgent = row.priority === 1;
      const safeHref = sanitizeInternalActionHref(row.action_href);
      return {
        id: `broadcast-${row.id}`,
        type: isDirect ? "direct" : "broadcast",
        title: row.title?.trim() || (isDirect ? "Message for you" : isUrgent ? "Urgent notice" : "Announcement"),
        description: row.content,
        href: safeHref ?? undefined,
        createdAt: row.created_at,
        priority: isUrgent ? 1 : 0,
        badgeLabel: isUrgent ? "Urgent" : isDirect ? "Direct" : "Notice",
        actionLabel: safeHref ? "Open link" : undefined,
      };
    }),
    ...(result?.alerts ?? []),
  ], [feed.broadcasts, result]);
  const unreadCount = useMemo(
    () => alerts.filter((alert) => !readIds.has(alert.id)).length,
    [alerts, readIds],
  );
  return {
    isLoading: result === undefined || (feed.loading && alerts.length === 0),
    error: result?.error ?? null,
    broadcastError: feed.error,
    alerts,
    unreadCount,
    readIds,
    markRead,
    markViewed,
    markAllRead: () => markRead(alerts.map((alert) => alert.id)),
    allAlertsCount: alerts.length,
    acknowledgeAlert: (id: string) => markRead([id]),
    hasMore: feed.hasMore,
    loadMore: feed.loadMore,
    loadingMore: feed.loading,
    retryBroadcasts: feed.retry,
  };
}

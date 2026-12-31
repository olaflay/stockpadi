"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Mail, Megaphone, X } from "lucide-react";
import { useCurrentUserOptional } from "@/features/auth/use-current-user";
import { useAlertReadState } from "./alert-read-state";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";

export interface Broadcast {
  id: string;
  scope?: string;
  title?: string | null;
  content: string;
  priority?: number;
  sender_scope?: string;
  action_href?: string | null;
  created_at: string;
}

interface Cursor { before: string; beforeId: string; }
interface BroadcastResult { viewerId: string; broadcasts: Broadcast[]; nextCursor: Cursor | null; }
interface Feed { broadcasts: Broadcast[]; loading: boolean; error: string | null; hasMore: boolean; loadMore: () => void; retry: () => void; }
const Context = createContext<Feed>({ broadcasts: [], loading: false, error: null, hasMore: false, loadMore: () => {}, retry: () => {} });

export function alertScope(user: ReturnType<typeof useCurrentUserOptional>) {
  return `${user?.businessId ?? "none"}:${user?.id ?? "anonymous"}`;
}

export function BroadcastProvider({ children }: { children: ReactNode }) {
  const user = useCurrentUserOptional();
  const scope = alertScope(user);
  const viewerId = user?.businessStatus === "pending" ? undefined : user?.id;
  return <ScopedBroadcastProvider key={scope} scope={scope} viewerId={viewerId}>{children}</ScopedBroadcastProvider>;
}

function ScopedBroadcastProvider({ children, viewerId, scope }: { children: ReactNode; viewerId?: string; scope: string }) {
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>(() => {
    if (!viewerId || typeof navigator === "undefined" || navigator.onLine) return [];
    try {
      const cached = localStorage.getItem(`alerts.broadcasts.v1:${scope}`);
      const parsed: unknown = cached ? JSON.parse(cached) : [];
      return Array.isArray(parsed) ? parsed as Broadcast[] : [];
    } catch { return []; }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const broadcastsRef = useRef(broadcasts);
  useEffect(() => { broadcastsRef.current = broadcasts; }, [broadcasts]);
  const lastFetchedAtRef = useRef(0);
  const fetchFeed = useCallback(async (after?: Cursor, force = false) => {
    if (!viewerId || !navigator.onLine || busy.current) return;
    if (!after && !force && Date.now() - lastFetchedAtRef.current < 120_000) return;
    busy.current = true;
    setLoading(true);
    try {
      const { serverGet } = await import("@/platform/api/backend-client");
      const query = after ? `?${new URLSearchParams({ before: after.before, beforeId: after.beforeId })}` : "";
      const result = await serverGet<BroadcastResult>(`/api/broadcasts${query}`);
      if (!mounted.current || result.viewerId !== viewerId) return;
      lastFetchedAtRef.current = Date.now();
      setBroadcasts((existing) => after
        ? [...new Map([...existing, ...result.broadcasts].map((row) => [row.id, row])).values()]
        : result.broadcasts);
      const merged = after
        ? [...new Map([...broadcastsRef.current, ...result.broadcasts].map((row) => [row.id, row])).values()]
        : result.broadcasts;
      try { localStorage.setItem(`alerts.broadcasts.v1:${scope}`, JSON.stringify(merged)); } catch { /* Announcements remain available online. */ }
      setCursor(result.nextCursor);
      setError(null);
    } catch {
      if (mounted.current) setError("Messages couldn't be loaded. Connect and try again.");
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [viewerId, scope]);
  useEffect(() => {
    mounted.current = true;
    const refresh = (force = false) => {
      if (document.visibilityState !== "hidden") void fetchFeed(undefined, force);
    };
    const onOnline = () => refresh(true);
    const onVisibility = () => refresh(false);
    let bootTimer: number | null = null;
    let bootHandle: number | null = null;
    if (process.env.NODE_ENV === "test") {
      refresh(true);
    } else {
      const idleWindow = window as Window & {
        requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
        cancelIdleCallback?: (handle: number) => void;
      };
      if (typeof idleWindow.requestIdleCallback === "function") {
        bootHandle = idleWindow.requestIdleCallback(() => {
          bootHandle = null;
          refresh(false);
        }, { timeout: 1_200 });
      } else {
        bootTimer = window.setTimeout(() => {
          bootTimer = null;
          refresh(false);
        }, 600);
      }
    }
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mounted.current = false;
      if (bootTimer !== null) window.clearTimeout(bootTimer);
      if (bootHandle !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(bootHandle);
      }
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchFeed]);
  return <Context.Provider value={{ broadcasts, loading, error, hasMore: cursor !== null, loadMore: () => { if (cursor) void fetchFeed(cursor, true); }, retry: () => { void fetchFeed(undefined, true); } }}>{children}</Context.Provider>;
}

export function useBroadcasts() { return useContext(Context); }

/** Quiet, scannable top banner for the newest unread message or announcement. */
export function BroadcastBanner() {
  const user = useCurrentUserOptional();
  const { broadcasts } = useBroadcasts();
  const { readIds, markRead } = useAlertReadState(alertScope(user));
  const unread = broadcasts.filter((row) => !readIds.has(`broadcast-${row.id}`));
  const message = unread.find((row) => row.priority === 1) ?? unread.find((row) => row.scope === "direct") ?? unread[0];
  if (!message) return null;

  const isUrgent = message.priority === 1;
  const isDirect = message.scope === "direct";
  const Icon = isUrgent ? AlertTriangle : isDirect ? Mail : Megaphone;
  const heading = message.title?.trim() || (isUrgent ? "Urgent notice" : isDirect ? "Message for you" : "Announcement");

  return (
    <aside
      aria-label={heading}
      className={`flex items-start gap-3 border-b border-outline-variant/35 px-4 py-3 ${
        isUrgent ? "bg-warning-container/70 text-on-warning-container" : "bg-surface-container text-on-surface"
      }`}
    >
      <span
        aria-hidden
        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${
          isUrgent ? "bg-warning-container text-on-warning-container" : "bg-brand-container text-on-brand-container"
        }`}
      >
        <Icon size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[length:var(--font-size-label)] font-semibold">{heading}</p>
        <p className="line-clamp-1 break-words text-[length:var(--font-size-body)] text-on-surface-muted">{message.content}</p>
        <RippleLink
          href="/alerts"
          className="mt-0.5 inline-flex min-h-8 items-center text-[length:var(--font-size-caption)] font-semibold text-brand-accent"
        >
          {unread.length > 1 ? `Read alerts (${unread.length} unread)` : "Read message"}
        </RippleLink>
      </div>
      <RippleButton
        type="button"
        aria-label="Dismiss message banner"
        onClick={() => markRead([`broadcast-${message.id}`])}
        className="flex min-h-[var(--touch-target-min)] min-w-[var(--touch-target-min)] shrink-0 items-center justify-center rounded-full text-on-surface-muted hover:bg-surface-container-high"
      >
        <X size={18} aria-hidden />
      </RippleButton>
    </aside>
  );
}

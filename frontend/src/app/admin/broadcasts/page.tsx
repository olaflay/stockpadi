"use client";

import { useState, useEffect, useCallback } from "react";
import { callBackend } from "@/features/auth/backend-client";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Radio,
  Send,
  Sparkles,
  AlertTriangle,
  Info,
  Clock,
  RefreshCw,
} from "lucide-react";
import { formatShortDate } from "@/lib/format";
import { getBrandingConfig } from "@/config/branding";

interface BroadcastItem {
  id: string;
  scope: string;
  content: string;
  priority: number;
  status: string;
  created_at: string;
  created_by?: string;
}

export default function AdminBroadcastsPage() {
  const { showToast } = useToast();
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<number>(0);
  const [publishing, setPublishing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [broadcasts, setBroadcasts] = useState<BroadcastItem[]>([]);

  const fetchBroadcasts = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await callBackend<{ broadcasts: BroadcastItem[] }>("platform-api", {
        action: "list_broadcasts",
      });
      setBroadcasts(res.broadcasts || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load announcements.", "danger");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await callBackend<{ broadcasts: BroadcastItem[] }>("platform-api", {
          action: "list_broadcasts",
        });
        if (!ignore) setBroadcasts(res.broadcasts || []);
      } catch (err) {
        if (!ignore) showToast(err instanceof Error ? err.message : "Failed to load announcements.", "danger");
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

  async function handlePublish() {
    const trimmed = content.trim();
    if (!trimmed) {
      showToast("Write a message first.", "warning");
      return;
    }

    setPublishing(true);
    try {
      await callBackend("platform-api", {
        action: "publish_broadcast",
        content: trimmed,
      });

      setContent("");
      showToast("Message sent to all stores.", "success");
      void fetchBroadcasts(true);
    } catch {
      showToast("Couldn't send the message. Try again.", "danger");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-on-surface">
            Announcements
          </h1>
          <p className="mt-0.5 text-sm text-on-surface-muted">
            Send a message to all active stores.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchBroadcasts(true)}
          disabled={refreshing}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin text-brand-accent" : ""} aria-hidden />
          <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Composer */}
        <section className="flex flex-col justify-between gap-5 rounded-2xl bg-surface-container-low p-5 lg:col-span-7">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-on-surface">New announcement</h2>
              <span className="rounded-full bg-surface-container-high px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
                All stores
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="broadcast-content" className="text-xs font-medium text-on-surface-muted">
                Message
              </label>
              <textarea
                id="broadcast-content"
                value={content}
                onChange={(e) => setContent(e.target.value.slice(0, 500))}
                rows={4}
                placeholder="Write a short update for store owners and staff…"
                className="w-full resize-none rounded-xl bg-surface p-3.5 text-sm text-on-surface placeholder:text-on-surface-muted/65 transition-shadow focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
              />
              <div className="flex items-center justify-between text-[length:var(--font-size-caption)] text-on-surface-muted">
                <span>Shown to active online stores.</span>
                <span className={`tabular-nums ${content.length >= 480 ? "font-semibold text-danger" : ""}`}>
                  {content.length} / 500
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-on-surface-muted">Preview style</span>
              <div className="inline-flex w-fit items-center gap-1 rounded-full bg-surface-container p-1" role="group" aria-label="Announcement preview style">
                <button
                  type="button"
                  onClick={() => setPriority(0)}
                  aria-pressed={priority === 0}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                    priority === 0
                      ? "bg-secondary-container text-on-secondary-container"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  <Info size={14} aria-hidden />
                  <span>Standard</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPriority(1)}
                  aria-pressed={priority === 1}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                    priority === 1
                      ? "bg-warning-container text-on-warning-container"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  <AlertTriangle size={14} aria-hidden />
                  <span>Urgent</span>
                </button>
              </div>
              <p className="text-[length:var(--font-size-caption)] text-on-surface-muted">
                Preview only — messages are sent as standard notices.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            {content.trim() && (
              <button
                type="button"
                onClick={() => setContent("")}
                className="inline-flex min-h-10 items-center rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
              >
                Clear
              </button>
            )}

            <button
              type="button"
              disabled={publishing || !content.trim()}
              onClick={() => void handlePublish()}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand-accent px-5 text-xs font-semibold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
            >
              <Send size={14} aria-hidden />
              <span>{publishing ? "Sending…" : "Send announcement"}</span>
            </button>
          </div>
        </section>

        {/* Live Preview */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl bg-surface-container-low p-5 lg:col-span-5">
          <div className="flex flex-col gap-3">
            <h2 className="text-base font-semibold text-on-surface">Preview</h2>
            <p className="text-xs text-on-surface-muted">
              How this notice looks inside a store.
            </p>

            <div
              className={`rounded-2xl p-4 transition-colors ${
                priority === 1
                  ? "bg-warning-container/80 text-on-warning-container"
                  : "bg-brand-container/75 text-on-brand-container"
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 shrink-0">
                  {priority === 1 ? <AlertTriangle size={18} aria-hidden /> : <Sparkles size={18} aria-hidden />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      {getBrandingConfig().businessName} update
                    </span>
                    <span className="text-[length:var(--font-size-caption)] opacity-75">Just now</span>
                  </div>
                  <p className="mt-1 break-words text-sm leading-relaxed text-on-surface">
                    {content.trim() || "Your message will appear here as you type."}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="rounded-xl bg-surface-container px-3.5 py-2.5 text-xs text-on-surface-muted">
            Online only. Offline sales continue normally.
          </p>
        </section>
      </div>

      {/* Past Announcements */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-on-surface">Past announcements</h2>
          <span className="text-xs tabular-nums text-on-surface-muted">
            {broadcasts.length} sent
          </span>
        </div>

        {loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
          </div>
        ) : broadcasts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl bg-surface-container-low px-6 py-12 text-center">
            <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-surface-container-high text-on-surface-muted">
              <Radio size={22} aria-hidden />
            </span>
            <p className="text-base font-semibold text-on-surface">No announcements yet</p>
            <p className="mt-1 text-sm text-on-surface-muted">
              Write your first message above to notify all active stores.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-outline-variant/35 overflow-hidden rounded-2xl bg-surface-container-low">
            {broadcasts.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    aria-hidden
                    className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-on-surface-muted"
                  >
                    <Radio size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium leading-snug text-on-surface">
                      {item.content}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-on-surface-muted">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} aria-hidden />
                        <span>{formatShortDate(item.created_at.split("T")[0])}</span>
                      </span>
                      <span className="font-mono text-[11px]">{item.id.slice(0, 8)}</span>
                    </div>
                  </div>
                </div>

                <span className="ml-12 inline-flex w-fit shrink-0 items-center rounded-full bg-surface-container-high px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-semibold capitalize text-on-surface-muted sm:ml-0 sm:self-center">
                  {item.status || "Published"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Building2,
  Check,
  ChevronRight,
  Clock,
  Info,
  Link2,
  Mail,
  Megaphone,
  Radio,
  RefreshCw,
  Search,
  Send,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { callBackend } from "@/features/auth/backend-client";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import { formatRelativeTime } from "@/lib/date";
import { getBrandingConfig } from "@/config/branding";
import {
  BROADCAST_VARIABLES,
  STARTER_BROADCAST_TEMPLATES,
  renderBroadcastTemplate,
  sanitizeInternalActionHref,
  type BroadcastTemplateDraft,
} from "@/features/alerts/broadcast-template";

type Audience = "all" | "businesses" | "users";

interface BroadcastHistoryItem {
  id: string;
  scope: string;
  title?: string | null;
  content: string;
  priority: number;
  status: string;
  action_href?: string | null;
  batch_id?: string | null;
  target_label?: string;
  target_count?: number;
  target_names?: string[];
  created_at: string;
}

interface RecipientBusiness {
  id: string;
  name: string;
  status: string;
  is_active: boolean;
  owner_name: string;
  owner_email: string | null;
}

interface RecipientUser {
  id: string;
  full_name: string;
  email: string | null;
  account_type: string;
  business_id: string | null;
  business_name: string | null;
}

const CUSTOM_DRAFTS_KEY = "admin.broadcast.drafts.v1";

const QUICK_LINKS = [
  { label: "None", value: "" },
  { label: "Home", value: "/dashboard" },
  { label: "Products", value: "/products" },
  { label: "Reports", value: "/reports" },
  { label: "Backup", value: "/settings/data" },
  { label: "Help", value: "/settings/help" },
] as const;

function loadCustomDrafts(): BroadcastTemplateDraft[] {
  try {
    const raw = localStorage.getItem(CUSTOM_DRAFTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as BroadcastTemplateDraft[]) : [];
  } catch {
    return [];
  }
}

export default function AdminBroadcastsPage() {
  const { showToast } = useToast();
  const brandName = getBrandingConfig().businessName;

  const [audience, setAudience] = useState<Audience>("all");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<0 | 1>(0);
  const [actionHref, setActionHref] = useState("");
  const [selectedBusinessIds, setSelectedBusinessIds] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [customDrafts, setCustomDrafts] = useState<BroadcastTemplateDraft[]>([]);
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [draftName, setDraftName] = useState("");

  const [publishing, setPublishing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [broadcasts, setBroadcasts] = useState<BroadcastHistoryItem[]>([]);
  const [businesses, setBusinesses] = useState<RecipientBusiness[]>([]);
  const [users, setUsers] = useState<RecipientUser[]>([]);
  const [activeHistoryItem, setActiveHistoryItem] = useState<BroadcastHistoryItem | null>(null);
  const [activeField, setActiveField] = useState<"title" | "content">("content");

  const titleRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    try {
      const [broadcastRes, recipientRes] = await Promise.all([
        callBackend<{ broadcasts: BroadcastHistoryItem[] }>("platform-api", {
          action: "list_broadcasts",
        }),
        callBackend<{ businesses: RecipientBusiness[]; users: RecipientUser[] }>("platform-api", {
          action: "list_broadcast_recipients",
        }).catch(() => ({ businesses: [] as RecipientBusiness[], users: [] as RecipientUser[] })),
      ]);
      setBroadcasts(broadcastRes.broadcasts || []);
      setBusinesses(recipientRes.businesses || []);
      setUsers(recipientRes.users || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load messages.", "danger");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const [broadcastRes, recipientRes] = await Promise.all([
          callBackend<{ broadcasts: BroadcastHistoryItem[] }>("platform-api", {
            action: "list_broadcasts",
          }),
          callBackend<{ businesses: RecipientBusiness[]; users: RecipientUser[] }>("platform-api", {
            action: "list_broadcast_recipients",
          }).catch(() => ({ businesses: [] as RecipientBusiness[], users: [] as RecipientUser[] })),
        ]);
        if (!ignore) {
          setCustomDrafts(loadCustomDrafts());
          setBroadcasts(broadcastRes.broadcasts || []);
          setBusinesses(recipientRes.businesses || []);
          setUsers(recipientRes.users || []);
        }
      } catch (err) {
        if (!ignore) {
          setCustomDrafts(loadCustomDrafts());
          showToast(err instanceof Error ? err.message : "Failed to load messages.", "danger");
        }
      } finally {
        if (!ignore) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }
    void init();
    return () => { ignore = true; };
  }, [showToast]);

  const filteredBusinesses = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter((b) =>
      b.name.toLowerCase().includes(q)
      || b.owner_name.toLowerCase().includes(q)
      || (b.owner_email ?? "").toLowerCase().includes(q),
    );
  }, [businesses, recipientQuery]);

  const filteredUsers = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      u.full_name.toLowerCase().includes(q)
      || (u.email ?? "").toLowerCase().includes(q)
      || (u.business_name ?? "").toLowerCase().includes(q),
    );
  }, [users, recipientQuery]);

  const previewRecipient = useMemo(() => {
    if (audience === "businesses" && selectedBusinessIds.length > 0) {
      const biz = businesses.find((b) => b.id === selectedBusinessIds[0]);
      if (biz) return { fullName: biz.owner_name, businessName: biz.name };
    }
    if (audience === "users" && selectedUserIds.length > 0) {
      const user = users.find((u) => u.id === selectedUserIds[0]);
      if (user) return { fullName: user.full_name, businessName: user.business_name };
    }
    return { fullName: "Ada Obi", businessName: "Corner Market" };
  }, [audience, businesses, selectedBusinessIds, selectedUserIds, users]);

  const renderedPreviewTitle = useMemo(() => {
    const fallback = priority === 1 ? "Urgent notice" : audience === "users" ? "Message for you" : "Announcement";
    return title.trim() ? renderBroadcastTemplate(title.trim(), previewRecipient) : fallback;
  }, [audience, previewRecipient, priority, title]);

  const renderedPreviewContent = useMemo(
    () =>
      content.trim()
        ? renderBroadcastTemplate(content.trim(), previewRecipient)
        : "Your personalized message will preview here as you type.",
    [content, previewRecipient],
  );

  function insertVariable(token: string) {
    const targetRef = activeField === "title" ? titleRef.current : contentRef.current;
    const current = activeField === "title" ? title : content;
    const limit = activeField === "title" ? 120 : 1000;
    const start = targetRef?.selectionStart ?? current.length;
    const end = targetRef?.selectionEnd ?? current.length;
    const next = (current.slice(0, start) + token + current.slice(end)).slice(0, limit);

    if (activeField === "title") setTitle(next);
    else setContent(next);

    requestAnimationFrame(() => {
      targetRef?.focus();
      const pos = Math.min(start + token.length, limit);
      targetRef?.setSelectionRange(pos, pos);
    });
  }

  function applyTemplate(tpl: BroadcastTemplateDraft) {
    setTitle(tpl.title);
    setContent(tpl.content);
    setPriority(tpl.priority);
    setActionHref(tpl.actionHref ?? "");
    showToast(`Loaded "${tpl.label}" draft.`, "success");
  }

  function saveCustomDraft() {
    const label = draftName.trim() || title.trim().slice(0, 24) || "Custom draft";
    if (!content.trim()) {
      showToast("Write a message before saving a draft.", "warning");
      return;
    }
    const next: BroadcastTemplateDraft[] = [
      {
        id: `custom-${Date.now()}`,
        label,
        title: title.trim(),
        content: content.trim(),
        priority,
        actionHref: actionHref.trim(),
      },
      ...customDrafts,
    ].slice(0, 8);
    setCustomDrafts(next);
    try {
      localStorage.setItem(CUSTOM_DRAFTS_KEY, JSON.stringify(next));
    } catch {
      /* Local draft persistence is best-effort. */
    }
    setDraftName("");
    setDraftModalOpen(false);
    showToast(`Saved "${label}" template.`, "success");
  }

  function deleteCustomDraft(id: string) {
    const next = customDrafts.filter((d) => d.id !== id);
    setCustomDrafts(next);
    try {
      localStorage.setItem(CUSTOM_DRAFTS_KEY, JSON.stringify(next));
    } catch {
      /* Local draft persistence is best-effort. */
    }
  }

  function toggleBusiness(id: string) {
    setSelectedBusinessIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleUser(id: string) {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  const targetCount = audience === "businesses"
    ? selectedBusinessIds.length
    : audience === "users"
      ? selectedUserIds.length
      : 0;

  const canSend =
    !publishing
    && content.trim().length > 0
    && (audience === "all" || targetCount > 0);

  const sendButtonLabel = publishing
    ? "Sending…"
    : audience === "all"
      ? "Send to all stores"
      : audience === "businesses"
        ? targetCount > 0 ? `Send to ${targetCount} ${targetCount === 1 ? "store" : "stores"}` : "Select stores"
        : targetCount > 0 ? `Send to ${targetCount} ${targetCount === 1 ? "user" : "users"}` : "Select users";

  async function handlePublish() {
    const trimmedContent = content.trim();
    if (!trimmedContent) {
      showToast("Write a message first.", "warning");
      return;
    }
    if (audience === "businesses" && selectedBusinessIds.length === 0) {
      showToast("Pick at least one store.", "warning");
      return;
    }
    if (audience === "users" && selectedUserIds.length === 0) {
      showToast("Pick at least one user.", "warning");
      return;
    }
    const rawHref = actionHref.trim();
    if (rawHref && !sanitizeInternalActionHref(rawHref)) {
      showToast("Action link must start with / (for example /reports).", "warning");
      return;
    }

    setPublishing(true);
    try {
      await callBackend("platform-api", {
        action: "publish_broadcast",
        audience,
        title: title.trim() || undefined,
        content: trimmedContent,
        priority,
        actionHref: rawHref || undefined,
        targetBusinessIds: audience === "businesses" ? selectedBusinessIds : undefined,
        targetUserIds: audience === "users" ? selectedUserIds : undefined,
      });

      setTitle("");
      setContent("");
      setActionHref("");
      setPriority(0);
      setSelectedBusinessIds([]);
      setSelectedUserIds([]);
      showToast(
        audience === "all"
          ? "Announcement sent to all stores."
          : `Sent personalized message to ${targetCount} ${audience === "users" ? (targetCount === 1 ? "user" : "users") : (targetCount === 1 ? "store" : "stores")}.`,
        "success",
      );
      void loadData(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't send the message. Try again.", "danger");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-on-surface">
            Messages
          </h1>
          <p className="mt-0.5 text-sm text-on-surface-muted">
            Send personalized announcements to all stores or direct messages to specific vendors.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData(true)}
          disabled={refreshing}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin text-brand-accent" : ""} aria-hidden />
          <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Composer */}
        <section className="flex flex-col gap-5 rounded-2xl bg-surface-container-low p-5 lg:col-span-7">
          {/* Audience selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-on-surface-muted">Send to</span>
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-container p-1" role="group" aria-label="Message audience">
              {([
                { id: "all", label: "All stores", icon: Radio },
                { id: "businesses", label: "Stores", icon: Building2 },
                { id: "users", label: "Users", icon: UserIcon },
              ] as const).map(({ id, label, icon: Icon }) => {
                const active = audience === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setAudience(id);
                      setRecipientQuery("");
                    }}
                    className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-secondary-container text-on-secondary-container"
                        : "text-on-surface-muted hover:text-on-surface"
                    }`}
                  >
                    <Icon size={14} aria-hidden />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Targeted recipient picker */}
          {audience !== "all" && (
            <div className="flex flex-col gap-2.5 rounded-2xl bg-surface-container p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-on-surface">
                  {audience === "businesses" ? "Choose stores" : "Choose users"}
                  {targetCount > 0 ? ` (${targetCount} selected)` : ""}
                </span>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  {audience === "businesses" && filteredBusinesses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedBusinessIds([...new Set([...selectedBusinessIds, ...filteredBusinesses.map((b) => b.id)])])}
                      className="text-brand-accent hover:underline"
                    >
                      Select shown
                    </button>
                  )}
                  {audience === "users" && filteredUsers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds([...new Set([...selectedUserIds, ...filteredUsers.map((u) => u.id)])])}
                      className="text-brand-accent hover:underline"
                    >
                      Select shown
                    </button>
                  )}
                  {targetCount > 0 && (
                    <button
                      type="button"
                      onClick={() => (audience === "businesses" ? setSelectedBusinessIds([]) : setSelectedUserIds([]))}
                      className="text-on-surface-muted hover:text-on-surface"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-muted" aria-hidden />
                <input
                  type="search"
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                  placeholder={audience === "businesses" ? "Search store or owner…" : "Search name, email, or store…"}
                  className="w-full rounded-xl bg-surface py-2 pl-9 pr-3 text-xs text-on-surface placeholder:text-on-surface-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
                />
              </div>

              <div className="max-h-48 overflow-y-auto flex flex-col gap-1 pr-0.5">
                {audience === "businesses" ? (
                  filteredBusinesses.length === 0 ? (
                    <p className="py-4 text-center text-xs text-on-surface-muted">No matching stores found.</p>
                  ) : (
                    filteredBusinesses.map((b) => {
                      const selected = selectedBusinessIds.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => toggleBusiness(b.id)}
                          aria-pressed={selected}
                          className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                            selected
                              ? "bg-brand-container/70 text-on-brand-container"
                              : "hover:bg-surface-container-high text-on-surface"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold">{b.name}</p>
                            <p className="truncate text-[11px] opacity-75">
                              {b.owner_name}{b.owner_email ? ` · ${b.owner_email}` : ""}
                            </p>
                          </div>
                          <span
                            className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
                              selected ? "bg-brand-accent text-brand-accent-contrast" : "bg-surface-container-highest"
                            }`}
                          >
                            {selected && <Check size={12} aria-hidden />}
                          </span>
                        </button>
                      );
                    })
                  )
                ) : filteredUsers.length === 0 ? (
                  <p className="py-4 text-center text-xs text-on-surface-muted">No matching users found.</p>
                ) : (
                  filteredUsers.map((u) => {
                    const selected = selectedUserIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleUser(u.id)}
                        aria-pressed={selected}
                        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                          selected
                            ? "bg-brand-container/70 text-on-brand-container"
                            : "hover:bg-surface-container-high text-on-surface"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{u.full_name}</p>
                          <p className="truncate text-[11px] opacity-75">
                            {u.business_name ?? "No store"} · {u.account_type === "BUSINESS_OWNER" ? "Owner" : "Staff"}
                          </p>
                        </div>
                        <span
                          className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
                            selected ? "bg-brand-accent text-brand-accent-contrast" : "bg-surface-container-highest"
                          }`}
                        >
                          {selected && <Check size={12} aria-hidden />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Template drafts strip */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-on-surface-muted">Quick templates</span>
              <button
                type="button"
                onClick={() => setDraftModalOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-accent hover:underline"
              >
                <BookmarkPlus size={13} aria-hidden />
                <span>Save draft</span>
              </button>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {STARTER_BROADCAST_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="inline-flex min-h-8 shrink-0 items-center rounded-full bg-surface-container-high px-3 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-highest"
                >
                  {tpl.label}
                </button>
              ))}
              {customDrafts.map((tpl) => (
                <span
                  key={tpl.id}
                  className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-secondary-container/70 pl-3 pr-1.5 text-xs font-medium text-on-secondary-container"
                >
                  <button type="button" onClick={() => applyTemplate(tpl)}>
                    {tpl.label}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${tpl.label} draft`}
                    onClick={() => deleteCustomDraft(tpl.id)}
                    className="flex size-5 items-center justify-center rounded-full hover:bg-black/10"
                  >
                    <X size={11} aria-hidden />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Title */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="broadcast-title" className="text-xs font-semibold text-on-surface-muted">
              Title (optional)
            </label>
            <input
              ref={titleRef}
              id="broadcast-title"
              type="text"
              value={title}
              onFocus={() => setActiveField("title")}
              onChange={(e) => setTitle(e.target.value.slice(0, 120))}
              placeholder="Example: Quick update for {{businessName}}"
              className="w-full rounded-xl bg-surface px-3.5 py-2.5 text-sm text-on-surface placeholder:text-on-surface-muted/65 focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
            />
          </div>

          {/* Message + Personalize chips */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="broadcast-content" className="text-xs font-semibold text-on-surface-muted">
                Message
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {BROADCAST_VARIABLES.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => insertVariable(item.token)}
                    className="inline-flex min-h-7 items-center rounded-full bg-brand-container/65 px-2.5 text-[11px] font-semibold text-on-brand-container transition-colors hover:bg-brand-container"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              ref={contentRef}
              id="broadcast-content"
              value={content}
              onFocus={() => setActiveField("content")}
              onChange={(e) => setContent(e.target.value.slice(0, 1000))}
              rows={4}
              placeholder="Hi {{firstName}}, write a clear update for {{businessName}}…"
              className="w-full resize-none rounded-xl bg-surface p-3.5 text-sm text-on-surface placeholder:text-on-surface-muted/65 transition-shadow focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
            />
            <div className="flex items-center justify-between text-[length:var(--font-size-caption)] text-on-surface-muted">
              <span>Variables fill in automatically for each vendor.</span>
              <span className={`tabular-nums ${content.length >= 960 ? "font-semibold text-danger" : ""}`}>
                {content.length} / 1000
              </span>
            </div>
          </div>

          {/* Priority + optional link */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-on-surface-muted">Priority</span>
              <div className="inline-flex w-fit items-center gap-1 rounded-full bg-surface-container p-1" role="group" aria-label="Message priority">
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
                      ? "bg-danger-container text-on-danger-container"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  <AlertTriangle size={14} aria-hidden />
                  <span>Urgent</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="broadcast-link" className="inline-flex items-center gap-1 text-xs font-semibold text-on-surface-muted">
                <Link2 size={12} aria-hidden />
                <span>Action link (optional)</span>
              </label>
              <input
                id="broadcast-link"
                type="text"
                value={actionHref}
                onChange={(e) => setActionHref(e.target.value)}
                placeholder="/reports or /settings/data"
                className="w-full rounded-xl bg-surface px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-muted/65 focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
              />
              <div className="flex flex-wrap gap-1">
                {QUICK_LINKS.map((link) => (
                  <button
                    key={link.label}
                    type="button"
                    onClick={() => setActionHref(link.value)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                      actionHref === link.value
                        ? "bg-brand-container text-on-brand-container"
                        : "bg-surface-container-high text-on-surface-muted hover:text-on-surface"
                    }`}
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            {(title.trim() || content.trim()) && (
              <button
                type="button"
                onClick={() => {
                  setTitle("");
                  setContent("");
                  setActionHref("");
                  setPriority(0);
                }}
                className="inline-flex min-h-10 items-center rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
              >
                Clear
              </button>
            )}

            <button
              type="button"
              disabled={!canSend}
              onClick={() => void handlePublish()}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand-accent px-5 text-xs font-semibold text-brand-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
            >
              <Send size={14} aria-hidden />
              <span>{sendButtonLabel}</span>
            </button>
          </div>
        </section>

        {/* Live Personalized Preview */}
        <section className="flex flex-col gap-4 rounded-2xl bg-surface-container-low p-5 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-on-surface">Live preview</h2>
            <p className="mt-0.5 text-xs text-on-surface-muted">
              Sampled as {previewRecipient.fullName} ({previewRecipient.businessName || "your store"}).
            </p>
          </div>

          {/* 1. Compact Alerts Row */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-on-surface-muted">In Alerts list</span>
            <div className="flex items-center gap-3 rounded-2xl bg-surface-container-high p-3.5">
              <span
                aria-hidden
                className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${
                  priority === 1
                    ? "bg-danger-container text-on-danger-container"
                    : audience === "users"
                      ? "bg-secondary-container text-on-secondary-container"
                      : "bg-brand-container text-on-brand-container"
                }`}
              >
                {priority === 1 ? <AlertTriangle size={18} /> : audience === "users" ? <Mail size={18} /> : <Megaphone size={18} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-on-surface">{renderedPreviewTitle}</p>
                  <span className="size-2 shrink-0 rounded-full bg-brand-accent" />
                </div>
                <p className="mt-0.5 line-clamp-2 break-words text-xs text-on-surface-muted">
                  {renderedPreviewContent}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      priority === 1
                        ? "bg-danger-container text-on-danger-container"
                        : audience === "users"
                          ? "bg-secondary-container text-on-secondary-container"
                          : "bg-brand-container text-on-brand-container"
                    }`}
                  >
                    {priority === 1 ? "Urgent" : audience === "users" ? "Direct" : "Notice"}
                  </span>
                  <span className="text-[10px] text-on-surface-muted">Just now</span>
                </div>
              </div>
              <ChevronRight size={16} className="shrink-0 text-on-surface-muted/70" aria-hidden />
            </div>
          </div>

          {/* 2. Expanded Reader Modal preview */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-on-surface-muted">When tapped to read</span>
            <div className="rounded-2xl bg-surface p-4 shadow-sm">
              <p className="text-xs font-semibold text-on-surface-muted">
                {audience === "users" ? `Direct from ${brandName}` : `${brandName} update`}
              </p>
              <p className="mt-1 text-sm font-bold text-on-surface">{renderedPreviewTitle}</p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-on-surface">
                {renderedPreviewContent}
              </p>
              {actionHref.trim() && sanitizeInternalActionHref(actionHref) && (
                <div className="mt-3 flex justify-end">
                  <span className="inline-flex min-h-8 items-center rounded-full bg-brand-accent px-3.5 text-xs font-semibold text-brand-accent-contrast">
                    Open link
                  </span>
                </div>
              )}
            </div>
          </div>

          <p className="mt-auto rounded-xl bg-surface-container px-3.5 py-2.5 text-xs text-on-surface-muted">
            Long messages stay compact in Alerts. Vendors tap to read the full text in a focused modal.
          </p>
        </section>
      </div>

      {/* Past Messages */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-on-surface">Sent history</h2>
          <span className="text-xs tabular-nums text-on-surface-muted">
            {broadcasts.length} sent
          </span>
        </div>

        {loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-[72px] w-full rounded-2xl" />
            <Skeleton className="h-[72px] w-full rounded-2xl" />
          </div>
        ) : broadcasts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl bg-surface-container-low px-6 py-12 text-center">
            <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-surface-container-high text-on-surface-muted">
              <Radio size={22} aria-hidden />
            </span>
            <p className="text-base font-semibold text-on-surface">No messages sent yet</p>
            <p className="mt-1 text-sm text-on-surface-muted">
              Send an announcement to everyone or pick specific stores and users above.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-outline-variant/35 overflow-hidden rounded-2xl bg-surface-container-low">
            {broadcasts.map((item) => {
              const isDirect = item.scope === "direct";
              const isTargeted = item.scope === "business";
              const isUrgent = item.priority === 1;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setActiveHistoryItem(item)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-container sm:px-5"
                  >
                    <span
                      aria-hidden
                      className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                        isUrgent
                          ? "bg-danger-container text-on-danger-container"
                          : isDirect
                            ? "bg-secondary-container text-on-secondary-container"
                            : "bg-surface-container-high text-on-surface-muted"
                      }`}
                    >
                      {isUrgent ? <AlertTriangle size={16} /> : isDirect ? <Mail size={16} /> : isTargeted ? <Users size={16} /> : <Radio size={16} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-on-surface">
                        {item.title?.trim() || (isDirect ? "Direct message" : isTargeted ? "Store message" : "Announcement")}
                      </p>
                      <p className="mt-0.5 line-clamp-1 break-words text-xs text-on-surface-muted">
                        {item.content}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-on-surface-muted">
                        <span className="rounded-full bg-surface-container-high px-2 py-0.5 font-semibold text-on-surface">
                          {item.target_label ?? (item.scope === "platform" ? "All stores" : item.scope)}
                        </span>
                        {isUrgent && (
                          <span className="rounded-full bg-danger-container px-2 py-0.5 font-semibold text-on-danger-container">
                            Urgent
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock size={11} aria-hidden />
                          <span>{formatRelativeTime(item.created_at)}</span>
                        </span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-on-surface-muted/70" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* History message reader modal */}
      <Modal
        isOpen={Boolean(activeHistoryItem)}
        onClose={() => setActiveHistoryItem(null)}
        title={activeHistoryItem?.title?.trim() || "Sent message"}
        backdropBlur
      >
        {activeHistoryItem && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-surface-container-high px-2.5 py-0.5 font-semibold text-on-surface">
                {activeHistoryItem.target_label ?? "All stores"}
              </span>
              {activeHistoryItem.priority === 1 && (
                <span className="rounded-full bg-danger-container px-2.5 py-0.5 font-semibold text-on-danger-container">
                  Urgent
                </span>
              )}
              <span className="text-on-surface-muted">{formatRelativeTime(activeHistoryItem.created_at)}</span>
            </div>

            <div className="rounded-2xl bg-surface-container p-4">
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-on-surface">
                {activeHistoryItem.content}
              </p>
            </div>

            {activeHistoryItem.target_names && activeHistoryItem.target_names.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-on-surface-muted">Recipients</span>
                <div className="flex flex-wrap gap-1.5">
                  {activeHistoryItem.target_names.map((name) => (
                    <span key={name} className="rounded-full bg-surface-container-high px-2.5 py-1 text-xs font-medium text-on-surface">
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setTitle(activeHistoryItem.title ?? "");
                  setContent(activeHistoryItem.content);
                  setPriority(activeHistoryItem.priority === 1 ? 1 : 0);
                  setActionHref(activeHistoryItem.action_href ?? "");
                  setActiveHistoryItem(null);
                  showToast("Copied into composer.", "success");
                }}
                className="inline-flex min-h-10 items-center rounded-full bg-brand-container px-4 text-xs font-semibold text-on-brand-container hover:brightness-95"
              >
                Reuse as draft
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Save custom template draft modal */}
      <Modal
        isOpen={draftModalOpen}
        onClose={() => setDraftModalOpen(false)}
        title="Save reusable draft"
        backdropBlur
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="draft-template-name" className="text-xs font-semibold text-on-surface-muted">
              Draft label
            </label>
            <input
              id="draft-template-name"
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value.slice(0, 32))}
              placeholder="Example: Holiday hours"
              className="w-full rounded-xl bg-surface px-3.5 py-2.5 text-sm text-on-surface placeholder:text-on-surface-muted/65 focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
            />
          </div>
          <p className="text-xs text-on-surface-muted">
            Saves this title, message, priority, and link on this device so you can personalize and reuse it anytime.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDraftModalOpen(false)}
              className="inline-flex min-h-10 items-center rounded-full bg-surface-container-high px-4 text-xs font-semibold text-on-surface"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveCustomDraft}
              className="inline-flex min-h-10 items-center rounded-full bg-brand-accent px-5 text-xs font-semibold text-brand-accent-contrast"
            >
              Save draft
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

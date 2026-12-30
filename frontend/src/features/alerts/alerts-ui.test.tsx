// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderBroadcastTemplate, sanitizeInternalActionHref } from "./broadcast-template";
import { formatRelativeTime } from "@/lib/date";
import AlertsPage from "@/app/(app)/alerts/page";

const markReadMock = vi.fn();
const markAllReadMock = vi.fn();
const retryBroadcastsMock = vi.fn();
const loadMoreMock = vi.fn();

const mockAlerts = [
  {
    id: "broadcast-1",
    type: "direct" as const,
    title: "Welcome Ada",
    description: "Line one of a very long personalized message.\n\nLine two has all the extra details the vendor should read inside the focused reader modal.",
    href: "/dashboard",
    createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    priority: 0 as const,
    badgeLabel: "Direct",
    actionLabel: "Open link",
  },
  {
    id: "broadcast-2",
    type: "broadcast" as const,
    title: "Holiday schedule",
    description: "Support hours are extended this weekend.",
    createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    priority: 0 as const,
    badgeLabel: "Notice",
  },
  {
    id: "low-stock-p1",
    type: "low_stock" as const,
    title: "Low stock",
    description: "Milk is running low.",
    href: "/products/p1",
    badgeLabel: "Stock",
    actionLabel: "View product",
  },
];

vi.mock("@/features/auth/use-current-user", () => ({
  useCurrentUser: () => ({ id: "owner-1", fullName: "Ada Obi", accountType: "BUSINESS_OWNER", businessId: "biz-1" }),
}));
vi.mock("@/features/auth/authorization", () => ({
  hasCapability: () => true,
}));
vi.mock("@/components/ui/ScreenHeader", () => ({
  ScreenHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("@/features/alerts/use-alert-center", () => ({
  useAlertCenter: () => ({
    alerts: mockAlerts,
    unreadCount: 1,
    isLoading: false,
    error: null,
    broadcastError: null,
    readIds: new Set(["low-stock-p1"]),
    markRead: markReadMock,
    markViewed: vi.fn(),
    markAllRead: markAllReadMock,
    hasMore: false,
    loadMore: loadMoreMock,
    loadingMore: false,
    retryBroadcasts: retryBroadcastsMock,
  }),
}));

describe("broadcast template and alerts inbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("renders personalization variables safely with graceful fallbacks", () => {
    expect(renderBroadcastTemplate("Hi {{firstName}} at {{businessName}}", { fullName: "Ada Obi", businessName: "Corner Market" }))
      .toBe("Hi Ada at Corner Market");
    expect(renderBroadcastTemplate("Hi {{firstName}} at {{businessName}}", {}))
      .toBe("Hi there at your store");
    expect(sanitizeInternalActionHref("//evil.example")).toBeNull();
    expect(sanitizeInternalActionHref("/reports")).toBe("/reports");
  });

  it("formats compact relative timestamps", () => {
    const now = new Date("2026-12-25T12:00:00Z");
    expect(formatRelativeTime("2026-12-25T11:59:30Z", now)).toBe("Just now");
    expect(formatRelativeTime("2026-12-25T11:45:00Z", now)).toBe("15m ago");
    expect(formatRelativeTime("2026-12-25T09:00:00Z", now)).toBe("3h ago");
    expect(formatRelativeTime("2026-12-24T10:00:00Z", now)).toBe("Yesterday");
  });

  it("switches cleanly between Alerts and Messages with scoped filters and opens full reader modal", () => {
    render(<AlertsPage />);

    // Preview row should NOT auto-mark unread alerts as read just by mounting.
    expect(markReadMock).not.toHaveBeenCalled();

    // Since only Messages has unread items (broadcast-1), Messages tab starts active.
    const alertsTab = screen.getByRole("tab", { name: /^Alerts/i });
    const messagesTab = screen.getByRole("tab", { name: /^Messages/i });
    expect(messagesTab).toHaveAttribute("aria-selected", "true");
    expect(alertsTab).toHaveAttribute("aria-selected", "false");

    // Messages tab exposes All, Unread, Direct, and Broadcasts filters.
    expect(screen.getByRole("button", { name: /^Direct/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Broadcasts/i })).toBeInTheDocument();

    // Filter to Broadcasts shows announcement only; Direct message hides.
    fireEvent.click(screen.getByRole("button", { name: /^Broadcasts/i }));
    expect(screen.getByText("Holiday schedule")).toBeInTheDocument();
    expect(screen.queryByText("Welcome Ada")).not.toBeInTheDocument();

    // Filter to Unread shows unread broadcast-1 ("Welcome Ada") and hides read announcement if readIds includes broadcast-2, or shows both unread.
    fireEvent.click(screen.getByRole("button", { name: /^Unread/i }));
    expect(screen.getByText("Welcome Ada")).toBeInTheDocument();
    expect(screen.queryByText("Low stock")).not.toBeInTheDocument();

    // Tapping opens the reader modal and marks the alert read.
    fireEvent.click(screen.getByRole("button", { name: /Welcome Ada/i }));
    expect(markReadMock).toHaveBeenCalledWith(["broadcast-1"]);

    const dialog = screen.getByRole("dialog", { name: "Welcome Ada" });
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement).toHaveClass("backdrop-blur-[4px]");
    expect(dialog).toHaveTextContent("Line two has all the extra details");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Mark all read targets unread items in the active Messages tab only.
    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));
    expect(markReadMock).toHaveBeenCalledWith(["broadcast-1", "broadcast-2"]);

    // Switching to Alerts tab shows operational alerts & resets message-only sub-filter.
    fireEvent.click(alertsTab);
    expect(alertsTab).toHaveAttribute("aria-selected", "true");
    const alertsFilterGroup = screen.getByRole("group", { name: "Filter alerts" });
    expect(within(alertsFilterGroup).getByRole("button", { name: /^Stock/i })).toBeInTheDocument();
    expect(screen.getByText("Milk is running low.")).toBeInTheDocument();
    expect(screen.queryByText("Welcome Ada")).not.toBeInTheDocument();
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it("keeps rows compact and opens the full message in a blurred modal on tap", () => {
    render(<AlertsPage />);

    // Preview row should NOT auto-mark unread alerts as read just by mounting.
    expect(markReadMock).not.toHaveBeenCalled();

    // Tapping opens the reader modal and marks the alert read.
    fireEvent.click(screen.getByRole("button", { name: /Welcome Ada/i }));
    expect(markReadMock).toHaveBeenCalledWith(["broadcast-1"]);

    const dialog = screen.getByRole("dialog", { name: "Welcome Ada" });
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement).toHaveClass("backdrop-blur-[4px]");
    expect(dialog).toHaveTextContent("Line two has all the extra details");

    // Filter to Unread shows only unread items; Mark all read calls handler.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("tab", { name: /Unread/i }));
    expect(screen.getByText("Welcome Ada")).toBeInTheDocument();
    expect(screen.queryByText("Low stock")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));
    expect(markAllReadMock).toHaveBeenCalledOnce();
  });
});

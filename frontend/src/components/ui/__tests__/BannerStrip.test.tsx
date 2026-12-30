// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { BannerStrip } from "../BannerStrip";

const state = vi.hoisted(() => ({
  online: true, pending: 0, failed: 0, required: false,
  pull: null as { lastUpdated?: string; failed: boolean } | null,
  phase: "idle" as "idle" | "uploading" | "downloading" | "syncing",
}));

vi.mock("@/lib/use-online-status", () => ({ useOnlineStatus: () => state.online }));
vi.mock("@/lib/use-pending-sync-count", () => ({
  usePendingSyncCount: () => state.pending,
  useFailedSyncCount: () => state.failed,
}));
vi.mock("@/features/auth/use-current-user", () => ({ useCurrentUserOptional: () => null }));
vi.mock("@/features/sync/sync-runtime-state", () => ({ useSyncRuntimePhase: () => state.phase }));
vi.mock("@/lib/use-sync-safety", () => ({ useSyncSafety: () => ({ required: state.required }) }));
vi.mock("dexie-react-hooks", () => ({ useLiveQuery: () => state.pull }));

describe("BannerStrip connection status", () => {
  afterEach(() => {
    cleanup();
    state.online = true;
    state.pending = 0;
    state.failed = 0;
    state.phase = "idle";
    state.pull = null;
    state.required = false;
  });

  it("shows a concise offline status", () => {
    state.online = false;

    render(<BannerStrip />);

    expect(screen.getByText("Offline · Sales stay on this device")).toBeInTheDocument();
    expect(screen.getByTestId("connection-status-dot")).toHaveClass("bg-on-surface-muted");
  });

  it("waits for confirmation before showing all saved", () => {
    render(<BannerStrip />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides the connection banner once a completed update is saved", () => {
    state.pull = { lastUpdated: "2026-11-26T12:00:00Z", failed: false };
    render(<BannerStrip />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("keeps routine saving in the header indicator", () => {
    state.phase = "uploading";
    render(<BannerStrip />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows pending uploads and gives failed changes priority, even offline", () => {
    state.pending = 2;
    const { rerender } = render(<BannerStrip />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    state.online = false;
    state.failed = 1;
    rerender(<BannerStrip />);
    expect(screen.getByText("Offline · Changes need review")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Details" })).toHaveAttribute("href", "/settings/sync-health");
  });

  it("shows a calm top inline strip for long background saves without covering page controls", () => {
    vi.useFakeTimers();
    state.phase = "uploading";
    render(<BannerStrip />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2_600);
    });

    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent("Saving in background");
    expect(notice.className).not.toContain("fixed");
    expect(notice.className).not.toContain("bottom-");
    vi.useRealTimers();
  });
});

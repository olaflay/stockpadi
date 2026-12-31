// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useCachedLiveQuery } from "../use-cached-live-query";
import {
  clearViewSnapshots,
  getViewSnapshot,
  setViewSnapshotCacheEnabledForTest,
} from "@/lib/view-snapshot-cache";

const liveState = vi.hoisted(() => ({
  result: undefined as unknown,
  lastQuerier: null as null | (() => Promise<unknown>),
}));

vi.mock("dexie-react-hooks", () => ({
  useLiveQuery: (
    querier: () => Promise<unknown>,
    _deps: unknown[],
    initial: unknown,
  ) => {
    liveState.lastQuerier = querier;
    return liveState.result === undefined ? initial : liveState.result;
  },
}));

function TestProbe({ subKey, payload }: { subKey: string; payload: { total: number } }) {
  const value = useCachedLiveQuery(
    "branch-metrics",
    subKey,
    async () => payload,
    [subKey, payload],
    "biz-1",
  );
  return <div data-testid="probe">{value ? JSON.stringify(value) : "loading"}</div>;
}

describe("useCachedLiveQuery", () => {
  afterEach(() => {
    cleanup();
    liveState.result = undefined;
    liveState.lastQuerier = null;
    clearViewSnapshots();
    setViewSnapshotCacheEnabledForTest(null);
  });

  it("never writes stale previous-key live results under a newly switched subKey", async () => {
    setViewSnapshotCacheEnabledForTest(true);

    const payloadA = { total: 100 };
    const { rerender } = render(<TestProbe subKey="branch-A" payload={payloadA} />);
    await act(async () => {
      liveState.result = await liveState.lastQuerier?.();
    });
    rerender(<TestProbe subKey="branch-A" payload={payloadA} />);
    expect(screen.getByTestId("probe")).toHaveTextContent('{"total":100}');
    expect(getViewSnapshot("branch-metrics", "biz-1", "branch-A")).toEqual({ total: 100 });

    // Switching to branch-B before its querier resolves still holds branch-A's value in `useLiveQuery`,
    // which must NOT be cached under branch-B.
    const payloadB = { total: 250 };
    rerender(<TestProbe subKey="branch-B" payload={payloadB} />);
    expect(getViewSnapshot("branch-metrics", "biz-1", "branch-B")).toBeUndefined();

    // Once branch-B's querier resolves, branch-B caches its own value cleanly.
    await act(async () => {
      liveState.result = await liveState.lastQuerier?.();
    });
    rerender(<TestProbe subKey="branch-B" payload={payloadB} />);
    expect(getViewSnapshot("branch-metrics", "biz-1", "branch-B")).toEqual({ total: 250 });
  });
});

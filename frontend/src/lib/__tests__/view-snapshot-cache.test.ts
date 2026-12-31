// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  clearViewSnapshots,
  getViewSnapshot,
  setViewSnapshot,
  setViewSnapshotCacheEnabledForTest,
  syncViewSnapshotTenant,
} from "@/lib/view-snapshot-cache";
import { clearLocalBusinessId, setLocalBusinessId } from "@/lib/local-tenant";
import { clearFastPathAuthSession } from "@/features/auth/auth-session-sync";

describe("view-snapshot-cache", () => {
  afterEach(() => {
    clearViewSnapshots();
    clearLocalBusinessId();
    setViewSnapshotCacheEnabledForTest(null);
  });

  it("is disabled by default in NODE_ENV=test so live-query unit tests stay isolated", () => {
    setViewSnapshot("dashboard", "biz-a", "default", { total: 100 });
    expect(getViewSnapshot("dashboard", "biz-a", "default")).toBeUndefined();
  });

  it("stores and retrieves snapshots scoped by businessId, scope, and subKey when enabled", () => {
    setViewSnapshotCacheEnabledForTest(true);

    setViewSnapshot("dashboard", "biz-a", "branch:all", { total: 500 });
    setViewSnapshot("dashboard", "biz-a", "branch:b2", { total: 120 });
    setViewSnapshot("products", "biz-a", "all", [{ id: "p1" }]);
    setViewSnapshot("dashboard", undefined, "branch:all", { total: 999 });

    expect(getViewSnapshot("dashboard", "biz-a", "branch:all")).toEqual({ total: 500 });
    expect(getViewSnapshot("dashboard", "biz-a", "branch:b2")).toEqual({ total: 120 });
    expect(getViewSnapshot("products", "biz-a", "all")).toEqual([{ id: "p1" }]);
    expect(getViewSnapshot("dashboard", undefined, "branch:all")).toBeUndefined();
  });

  it("clears prior tenant snapshots on tenant switch, clearLocalBusinessId, and logout", async () => {
    setViewSnapshotCacheEnabledForTest(true);

    await setLocalBusinessId("biz-a");
    setViewSnapshot("dashboard", "biz-a", "metrics", { revenue: 4200 });
    expect(getViewSnapshot("dashboard", "biz-a", "metrics")).toEqual({ revenue: 4200 });

    syncViewSnapshotTenant("biz-b");
    expect(getViewSnapshot("dashboard", "biz-b", "metrics")).toBeUndefined();
    syncViewSnapshotTenant("biz-a");
    expect(getViewSnapshot("dashboard", "biz-a", "metrics")).toBeUndefined();

    setViewSnapshot("dashboard", "biz-a", "metrics", { revenue: 4200 });
    await setLocalBusinessId("biz-b");
    expect(getViewSnapshot("dashboard", "biz-b", "metrics")).toBeUndefined();

    setViewSnapshot("dashboard", "biz-b", "metrics", { revenue: 8800 });
    clearLocalBusinessId();
    expect(getViewSnapshot("dashboard", "biz-b", "metrics")).toBeUndefined();

    await setLocalBusinessId("biz-b");
    setViewSnapshot("dashboard", "biz-b", "metrics", { revenue: 8800 });
    clearFastPathAuthSession();
    expect(getViewSnapshot("dashboard", "biz-b", "metrics")).toBeUndefined();
  });

  it("evicts the least-recently-used entry beyond MAX_SNAPSHOT_ENTRIES (24)", () => {
    setViewSnapshotCacheEnabledForTest(true);
    syncViewSnapshotTenant("biz-lru");

    for (let i = 0; i < 24; i += 1) {
      setViewSnapshot("list", "biz-lru", `k-${i}`, i);
    }

    // Touch k-0 so k-1 becomes the least recently used entry.
    expect(getViewSnapshot("list", "biz-lru", "k-0")).toBe(0);

    // Adding the 25th key must evict k-1, keeping k-0 and k-24.
    setViewSnapshot("list", "biz-lru", "k-24", 24);
    expect(getViewSnapshot("list", "biz-lru", "k-1")).toBeUndefined();
    expect(getViewSnapshot("list", "biz-lru", "k-0")).toBe(0);
    expect(getViewSnapshot("list", "biz-lru", "k-24")).toBe(24);
  });
});

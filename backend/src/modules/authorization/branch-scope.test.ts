import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { AccountContext } from "../accounts/account-context.js";

const mockState = vi.hoisted(() => ({
  context: {
    userId: "worker-1",
    accountType: "WORKER",
    businessId: "biz-1",
    businessStatus: "verified",
    membershipStatus: "active",
    branchIds: ["branch-b"],
    permissions: ["MANAGE_EXPENSES", "RECEIVE_STOCK"],
  } as AccountContext,
}));

vi.mock("../accounts/account-context.js", () => ({
  resolveAccountContext: vi.fn(async () => mockState.context),
}));

vi.mock("../../shared/supabase/client.js", () => ({
  supabaseAdmin: vi.fn(() => ({})),
}));

import { listExpenses } from "../expenses/expense.service.js";
import { listPurchases } from "../purchases/purchase.service.js";

const actor = { id: "worker-1" } as User;

function scopedQueryDb(rows: Record<string, unknown>[]) {
  const filters: Array<{ op: string; col: string; val: unknown }> = [];
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn((col: string, val: unknown) => {
      filters.push({ op: "eq", col, val });
      return chain;
    }),
    in: vi.fn((col: string, val: unknown) => {
      filters.push({ op: "in", col, val });
      return chain;
    }),
    order: vi.fn(() => chain),
    limit: vi.fn(async () => ({ data: rows, error: null })),
  };
  return {
    filters,
    db: { from: vi.fn(() => chain) } as unknown as SupabaseClient,
  };
}

describe("multi-tenant branch & access scoping on expenses and purchases", () => {
  it("scopes listExpenses to worker's assigned branches", async () => {
    mockState.context = {
      userId: "worker-1",
      accountType: "WORKER",
      businessId: "biz-1",
      businessStatus: "verified",
      membershipStatus: "active",
      branchIds: ["branch-b"],
      permissions: ["MANAGE_EXPENSES"],
    };
    const { db, filters } = scopedQueryDb([{ id: "exp-1", branch_id: "branch-b" }]);
    const result = await listExpenses(db, actor);
    expect(result.expenses).toHaveLength(1);
    expect(filters).toContainEqual({ op: "eq", col: "business_id", val: "biz-1" });
    expect(filters).toContainEqual({ op: "in", col: "branch_id", val: ["branch-b"] });
  });

  it("returns empty expenses without querying when worker has no assigned branches", async () => {
    mockState.context = {
      userId: "worker-1",
      accountType: "WORKER",
      businessId: "biz-1",
      businessStatus: "verified",
      membershipStatus: "active",
      branchIds: [],
      permissions: ["MANAGE_EXPENSES"],
    };
    const { db } = scopedQueryDb([]);
    const result = await listExpenses(db, actor);
    expect(result.expenses).toEqual([]);
  });

  it("scopes listPurchases to worker's assigned branches while allowing owner full business scope", async () => {
    mockState.context = {
      userId: "worker-1",
      accountType: "WORKER",
      businessId: "biz-1",
      businessStatus: "verified",
      membershipStatus: "active",
      branchIds: ["branch-b"],
      permissions: ["RECEIVE_STOCK"],
    };
    const workerQuery = scopedQueryDb([]);
    await listPurchases(workerQuery.db, actor);
    expect(workerQuery.filters).toContainEqual({ op: "in", col: "branch_id", val: ["branch-b"] });

    mockState.context = {
      userId: "owner-1",
      accountType: "BUSINESS_OWNER",
      businessId: "biz-1",
      businessStatus: "verified",
      membershipStatus: "active",
      branchIds: [],
      permissions: [],
    };
    const ownerQuery = scopedQueryDb([]);
    await listPurchases(ownerQuery.db, actor);
    expect(ownerQuery.filters.some((f) => f.op === "in" && f.col === "branch_id")).toBe(false);
  });
});

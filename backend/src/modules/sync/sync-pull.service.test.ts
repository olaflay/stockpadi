import type { SupabaseClient, User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pullSession } from "./sync-pull.service.js";

const mocks = vi.hoisted(() => ({
  resolveAccountContext: vi.fn(),
  supabaseAdmin: vi.fn(),
}));

vi.mock("../accounts/account-context.js", () => ({
  resolveAccountContext: mocks.resolveAccountContext,
}));
vi.mock("../../shared/supabase/client.js", () => ({
  supabaseAdmin: mocks.supabaseAdmin,
}));

describe("pullSession mutable record keysets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveAccountContext.mockResolvedValue({
      userId: "owner-id",
      accountType: "BUSINESS_OWNER",
      businessId: "business-id",
      businessStatus: "active",
      membershipStatus: "active",
      branchIds: [],
      permissions: [],
    });
  });

  it("uses updated_at for category, sale, and expense continuation queries", async () => {
    const previousWatermark = "2000-01-01T00:00:00.000Z";
    const updatedAt = new Date(Date.now() - 1_000).toISOString();
    const priorCursor = Buffer.from(JSON.stringify({
      version: 2,
      lowerWatermark: previousWatermark,
      upperWatermark: previousWatermark,
      positions: {},
      deferred: [],
      complete: true,
    })).toString("base64url");
    const queryCalls: Array<{ table: string; gt: string[]; lte: string[]; order: string[] }> = [];
    const rows: Record<string, unknown[]> = {
      categories: [{ id: "category-id", name: "Updated", created_at: previousWatermark, updated_at: updatedAt }],
      sales: [{
        id: "sale-id",
        client_id: "sale-client-id",
        branch_id: "branch-id",
        customer_id: null,
        subtotal: 10,
        discount: 0,
        total: 10,
        created_at_local: previousWatermark,
        created_at: previousWatermark,
        updated_at: updatedAt,
        created_by_user_id: null,
        voided_at: updatedAt,
      }],
      expenses: [{
        id: "expense-id",
        branch_id: null,
        category: "Transport",
        amount: 10,
        note: null,
        created_at: previousWatermark,
        created_by_user_id: "owner-id",
        reversed_at: updatedAt,
        reversed_by_user_id: "owner-id",
        reversal_reason: "Correction",
      }],
    };
    const db = {
      from(table: string) {
        const calls = { table, gt: [] as string[], lte: [] as string[], order: [] as string[] };
        queryCalls.push(calls);
        const builder = {
          select() { return builder; },
          eq() { return builder; },
          in() { return builder; },
          gt(column: string) { calls.gt.push(column); return builder; },
          lte(column: string) { calls.lte.push(column); return builder; },
          order(column: string) { calls.order.push(column); return builder; },
          limit() { return builder; },
          or() { return builder; },
          then<TResult1 = { data: unknown[]; error: null }, TResult2 = never>(
            onfulfilled?: ((value: { data: unknown[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
            onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
          ) {
            return Promise.resolve({ data: rows[table] ?? [], error: null }).then(onfulfilled, onrejected);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;
    mocks.supabaseAdmin.mockReturnValue(db);

    const result = await pullSession(db, { id: "owner-id" } as User, priorCursor, db);

    for (const entity of ["categories", "sales", "expenses"]) {
      const query = queryCalls.find((call) => call.table === entity);
      expect(query?.gt).toContain("updated_at");
      expect(query?.lte).toContain("updated_at");
      expect(query?.order).toContain("updated_at");
      expect(result.entities.find((item) => item.entity === entity)?.records).toHaveLength(1);
    }
    const purchasesQuery = queryCalls.find((call) => call.table === "purchases");
    expect(purchasesQuery?.gt).toContain("created_at");
    expect(purchasesQuery?.lte).toContain("created_at");
  });
});

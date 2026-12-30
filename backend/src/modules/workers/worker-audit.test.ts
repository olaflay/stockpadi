import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountContext } from "../accounts/account-context.js";
import { parseAuditExportRequest, parseAuditQueryParams } from "./worker.schema.js";
import { exportStaffAudit, getStaffAudit } from "./worker.service.js";

function makeContext(overrides: Partial<AccountContext> = {}): AccountContext {
  return {
    userId: "owner-1",
    businessId: "biz-1",
    businessStatus: "verified",
    accountType: "BUSINESS_OWNER",
    membershipStatus: "active",
    branchIds: [],
    permissions: [],
    ...overrides,
  };
}

function makeAuditMockDb(rows: Array<Record<string, unknown>>, users: Array<{ id: string; full_name: string | null }>) {
  const insertedAudits: Array<Record<string, unknown>> = [];
  const auditFilters: Array<{ column: string; value: unknown; op: string }> = [];
  const userFilters: Array<{ column: string; value: unknown; op: string }> = [];

  const auditChain = {
    select: () => auditChain,
    eq: (column: string, value: unknown) => {
      auditFilters.push({ op: "eq", column, value });
      return auditChain;
    },
    gte: (column: string, value: unknown) => {
      auditFilters.push({ op: "gte", column, value });
      return auditChain;
    },
    lte: (column: string, value: unknown) => {
      auditFilters.push({ op: "lte", column, value });
      return auditChain;
    },
    order: () => auditChain,
    limit: async (value: number) => ({
      data: rows.slice(0, value),
      error: null,
    }),
  };

  const userChain = {
    select: () => userChain,
    eq: (column: string, value: unknown) => {
      userFilters.push({ op: "eq", column, value });
      return userChain;
    },
    in: async () => ({
      data: users,
      error: null,
    }),
  };

  const client = {
    from: vi.fn((table: string) => {
      if (table === "audit_logs") {
        return {
          ...auditChain,
          insert: async (payload: Record<string, unknown>) => {
            insertedAudits.push(payload);
            return { error: null };
          },
        };
      }
      if (table === "users") return userChain;
      throw new Error(`Unexpected table: ${table}`);
    }),
  } as unknown as SupabaseClient;

  return { client, insertedAudits, auditFilters, userFilters };
}

describe("authenticated full audit-trail export & authorization", () => {
  it("rejects workers on both audit view and export with 403 FORBIDDEN", async () => {
    const workerContext = makeContext({
      userId: "worker-1",
      accountType: "WORKER",
      permissions: ["MANAGE_BRANCH_WORKERS"],
    });
    const { client } = makeAuditMockDb([], []);

    await expect(getStaffAudit(workerContext, client)).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    await expect(
      exportStaffAudit(workerContext, { format: "xlsx", limit: 5000 }, client, client),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("scopes reads and actor lookups to businessId, resolves actor_name, and audits exports", async () => {
    const ownerContext = makeContext();
    const { client: readDb, auditFilters, userFilters } = makeAuditMockDb(
      [
        {
          id: "audit-1",
          action: "void_sale",
          entity_type: "sales",
          entity_id: "sale-1",
          actor_user_id: "owner-1",
          after_state: { reason: "mistake" },
          created_at: "2026-12-30T10:00:00.000Z",
        },
        {
          id: "audit-2",
          action: "staff_created",
          entity_type: "users",
          entity_id: "worker-1",
          actor_user_id: "unknown-legacy-user",
          after_state: { accountType: "WORKER" },
          created_at: "2026-12-29T09:00:00.000Z",
        },
      ],
      [{ id: "owner-1", full_name: "Ada Okafor" }],
    );
    const { client: auditDb, insertedAudits } = makeAuditMockDb([], []);

    const result = await exportStaffAudit(
      ownerContext,
      { format: "xlsx", action: "void_sale", limit: 5000 },
      readDb,
      auditDb,
    );

    expect(result.format).toBe("xlsx");
    expect(result.count).toBe(2);
    expect(result.logs[0]).toMatchObject({ id: "audit-1", actor_name: "Ada Okafor" });
    expect(result.logs[1]).toMatchObject({ id: "audit-2", actor_name: null });
    expect(auditFilters).toContainEqual({ op: "eq", column: "business_id", value: "biz-1" });
    expect(auditFilters).toContainEqual({ op: "eq", column: "action", value: "void_sale" });
    expect(userFilters).toContainEqual({ op: "eq", column: "business_id", value: "biz-1" });
    expect(insertedAudits).toEqual([
      {
        business_id: "biz-1",
        actor_user_id: "owner-1",
        action: "audit_trail_exported",
        entity_type: "audit_logs",
        entity_id: "biz-1",
        before_state: null,
        after_state: {
          format: "xlsx",
          rowCount: 2,
          from: null,
          to: null,
          action: "void_sale",
        },
      },
    ]);
  });

  it("validates query filters and export request bounds", () => {
    expect(parseAuditQueryParams(new URLSearchParams("from=2026-12-01&to=2026-12-30&limit=500"))).toEqual({
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-30T00:00:00.000Z",
      limit: 500,
    });
    expect(() => parseAuditQueryParams(new URLSearchParams("from=2026-12-30&to=2026-12-01"))).toThrow(
      /from date must precede to date/,
    );
    expect(() => parseAuditQueryParams(new URLSearchParams("limit=9999"))).toThrow(/between 1 and 5000/);
    expect(parseAuditExportRequest({ format: "csv", action: "refund_sale" })).toEqual({
      format: "csv",
      action: "refund_sale",
      limit: 5000,
    });
    expect(() => parseAuditExportRequest({ format: "pdf" })).toThrow(/format must be xlsx or csv/);
  });
});

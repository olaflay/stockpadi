import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleBroadcastList } from "./broadcast.controller.js";
import { renderBroadcastTemplate, sanitizeInternalActionHref } from "./broadcast-template.js";
import { publishAdminBroadcast } from "./broadcast.service.js";
import { authenticateRequest } from "../../middleware/authenticate.js";
import { resolveAccountContext } from "../accounts/account-context.js";
import { supabaseAdmin, supabaseForAccessToken } from "../../shared/supabase/client.js";

vi.mock("../../middleware/authenticate.js", () => ({ authenticateRequest: vi.fn() }));
vi.mock("../accounts/account-context.js", () => ({ resolveAccountContext: vi.fn() }));
vi.mock("../../shared/supabase/client.js", () => ({ supabaseAdmin: vi.fn(), supabaseForAccessToken: vi.fn() }));

const id = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000099";
const postgresTimestamp = "2026-11-28T09:02:03.124456+00:00";

const query = { select: vi.fn(), eq: vi.fn(), lte: vi.fn(), or: vi.fn(), order: vi.fn(), limit: vi.fn(), then: vi.fn() };
const from = vi.fn(() => query);

const adminUsersQuery = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
const adminBusinessQuery = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
const adminFrom = vi.fn((table: string) => (table === "users" ? adminUsersQuery : adminBusinessQuery));
const admin = { from: adminFrom };

beforeEach(() => {
  vi.clearAllMocks();
  for (const method of [query.select, query.eq, query.lte, query.or, query.order, query.limit]) method.mockReturnValue(query);
  query.then.mockImplementation((resolve) => resolve({
    data: [{
      id,
      scope: "direct",
      title: "Hello {{firstName}}",
      content: "Store update for {{businessName}}, {{name}}.",
      priority: 1,
      sender_scope: "platform",
      action_href: "/reports",
      created_at: postgresTimestamp,
    }],
  }));
  adminUsersQuery.select.mockReturnValue(adminUsersQuery);
  adminUsersQuery.eq.mockReturnValue(adminUsersQuery);
  adminUsersQuery.maybeSingle.mockResolvedValue({ data: { full_name: "Ada Obi" } });
  adminBusinessQuery.select.mockReturnValue(adminBusinessQuery);
  adminBusinessQuery.eq.mockReturnValue(adminBusinessQuery);
  adminBusinessQuery.maybeSingle.mockResolvedValue({ data: { name: "Corner Market" } });

  vi.mocked(authenticateRequest).mockResolvedValue({ accessToken: "fixture", user: { id: userId } } as never);
  vi.mocked(resolveAccountContext).mockResolvedValue({ businessId: id } as never);
  vi.mocked(supabaseAdmin).mockReturnValue(admin as never);
  vi.mocked(supabaseForAccessToken).mockReturnValue({ from } as never);
});

describe("broadcasts controller and personalization", () => {
  it("reads the feed under RLS including direct messages and personalizes placeholders for the viewer only", async () => {
    const cursor = new URLSearchParams({ before: postgresTimestamp, beforeId: id });
    const response = await handleBroadcastList(new Request("http://localhost/api/broadcasts?" + cursor));
    expect(resolveAccountContext).toHaveBeenCalledWith(admin, { id: userId });
    expect(supabaseForAccessToken).toHaveBeenCalledWith("fixture");
    expect(from).toHaveBeenCalledExactlyOnceWith("broadcasts");
    expect(query.or).toHaveBeenCalledWith(expect.stringContaining(`business_id.eq.${id}`));
    expect(query.or).toHaveBeenCalledWith(expect.stringContaining(`recipient_user_id.eq.${userId}`));
    expect(query.or).toHaveBeenCalledWith(expect.stringContaining(`created_at.lt.${postgresTimestamp}`));
    expect(response).toMatchObject({
      viewerId: userId,
      broadcasts: [{
        id,
        scope: "direct",
        title: "Hello Ada",
        content: "Store update for Corner Market, Ada Obi.",
        priority: 1,
        action_href: "/reports",
      }],
    });
  });

  it("excludes platform broadcasts created before the viewer account existed", async () => {
    adminUsersQuery.maybeSingle.mockResolvedValueOnce({
      data: { full_name: "Ada Obi", created_at: "2026-12-30T10:00:00.000Z" },
    });
    await handleBroadcastList(new Request("http://localhost/api/broadcasts"));
    expect(query.or).toHaveBeenCalledWith(
      expect.stringContaining("and(scope.eq.platform,or(created_at.gte.2026-12-30T10:00:00.000Z,start_at.gte.2026-12-30T10:00:00.000Z))"),
    );
  });

  it("falls back gracefully when recipient fields are empty", () => {
    expect(renderBroadcastTemplate("Hi {{firstName}} at {{businessName}} ({{name}})", {})).toBe(
      "Hi there at your store (there)",
    );
    expect(renderBroadcastTemplate("Hello {{ first_name }} from {{ store_name }}", { fullName: "  Tunde  Bakare ", businessName: "  Tunde Mart  " })).toBe(
      "Hello Tunde from Tunde Mart",
    );
  });

  it("rejects unsafe external or protocol-relative action links", () => {
    expect(sanitizeInternalActionHref("/settings/data")).toBe("/settings/data");
    expect(sanitizeInternalActionHref("//evil.example")).toBeNull();
    expect(sanitizeInternalActionHref("https://evil.example")).toBeNull();
    expect(sanitizeInternalActionHref("javascript:alert(1)")).toBeNull();
  });

  it("blocks non-admin actors and rejects empty targeted audiences", async () => {
    vi.mocked(resolveAccountContext).mockResolvedValueOnce({ accountType: "BUSINESS_OWNER" } as never);
    await expect(publishAdminBroadcast({} as never, { id: "owner" } as never, {
      content: "Hello",
      audience: "all",
    })).rejects.toMatchObject({ status: 403 });

    vi.mocked(resolveAccountContext).mockResolvedValueOnce({ accountType: "ADMIN" } as never);
    await expect(publishAdminBroadcast({} as never, { id: "admin" } as never, {
      content: "Hello",
      audience: "businesses",
      targetBusinessIds: [],
    })).rejects.toMatchObject({ status: 400 });
  });

  it("creates one scoped row per selected business when sending targeted messages", async () => {
    const bizA = "11111111-1111-4111-8111-111111111111";
    const bizB = "22222222-2222-4222-8222-222222222222";
    const insertMock = vi.fn((_rows: Array<Record<string, unknown>>) => ({
      select: vi.fn().mockResolvedValue({ data: [{ id: "row-1" }, { id: "row-2" }], error: null }),
    }));
    const dbMock = {
      from: vi.fn((table: string) => {
        if (table === "business_profile") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({ data: [{ id: bizA }, { id: bizB }], error: null }),
            })),
          };
        }
        return { insert: insertMock };
      }),
    };
    vi.mocked(resolveAccountContext).mockResolvedValueOnce({ accountType: "ADMIN" } as never);
    const result = await publishAdminBroadcast(dbMock as never, { id: "admin-1" } as never, {
      title: "Hi {{firstName}}",
      content: "Update for {{businessName}}",
      priority: 1,
      audience: "businesses",
      targetBusinessIds: [bizA, bizB, bizA],
      actionHref: "/dashboard",
    });

    expect(result.audience).toBe("businesses");
    expect(result.targetCount).toBe(2);
    expect(result.batchId).toBeTruthy();
    expect(insertMock).toHaveBeenCalledOnce();
    const insertedRows = insertMock.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(insertedRows).toHaveLength(2);
    expect(insertedRows[0]).toMatchObject({
      scope: "business",
      sender_scope: "platform",
      business_id: bizA,
      recipient_user_id: null,
      priority: 1,
      title: "Hi {{firstName}}",
      action_href: "/dashboard",
    });
    expect(insertedRows[1]).toMatchObject({
      scope: "business",
      sender_scope: "platform",
      business_id: bizB,
    });
  });

  it("creates direct user rows scoped to recipient_user_id", async () => {
    const targetUser = "33333333-3333-4333-8333-333333333333";
    const insertMock = vi.fn((_rows: Array<Record<string, unknown>>) => ({
      select: vi.fn().mockResolvedValue({ data: [{ id: "row-direct" }], error: null }),
    }));
    const dbMock = {
      from: vi.fn((table: string) => {
        if (table === "users") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({ data: [{ id: targetUser, business_id: id }], error: null }),
            })),
          };
        }
        return { insert: insertMock };
      }),
    };
    vi.mocked(resolveAccountContext).mockResolvedValueOnce({ accountType: "ADMIN" } as never);
    const result = await publishAdminBroadcast(dbMock as never, { id: "admin-1" } as never, {
      title: "Personal check-in",
      content: "Hi {{firstName}}, checking in.",
      audience: "users",
      targetUserIds: [targetUser],
    });

    expect(result.targetCount).toBe(1);
    expect(result.batchId).toBeNull();
    const insertedRows = insertMock.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(insertedRows[0]).toMatchObject({
      scope: "direct",
      recipient_user_id: targetUser,
      business_id: id,
      sender_scope: "platform",
    });
  });
});

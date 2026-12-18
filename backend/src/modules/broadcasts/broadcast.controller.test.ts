import { beforeEach, expect, it, vi } from "vitest";
import { handleBroadcastList } from "./broadcast.controller.js";
import { authenticateRequest } from "../../middleware/authenticate.js";
import { resolveAccountContext } from "../accounts/account-context.js";
import { supabaseAdmin, supabaseForAccessToken } from "../../shared/supabase/client.js";

vi.mock("../../middleware/authenticate.js", () => ({ authenticateRequest: vi.fn() }));
vi.mock("../accounts/account-context.js", () => ({ resolveAccountContext: vi.fn() }));
vi.mock("../../shared/supabase/client.js", () => ({ supabaseAdmin: vi.fn(), supabaseForAccessToken: vi.fn() }));

const id = "00000000-0000-4000-8000-000000000001";
const postgresTimestamp = "2026-11-28T09:02:03.124456+00:00";
const admin = {};
const query = { select: vi.fn(), eq: vi.fn(), lte: vi.fn(), or: vi.fn(), order: vi.fn(), limit: vi.fn(), then: vi.fn() };
const from = vi.fn(() => query);
beforeEach(() => {
  vi.clearAllMocks();
  for (const method of [query.select, query.eq, query.lte, query.or, query.order, query.limit]) method.mockReturnValue(query);
  query.then.mockImplementation((resolve) => resolve({ data: [{ id, content: "Store message", created_at: postgresTimestamp }] }));
  vi.mocked(authenticateRequest).mockResolvedValue({ accessToken: "fixture", user: { id: "owner" } } as never);
  vi.mocked(resolveAccountContext).mockResolvedValue({ businessId: id } as never);
  vi.mocked(supabaseAdmin).mockReturnValue(admin as never);
  vi.mocked(supabaseForAccessToken).mockReturnValue({ from } as never);
});

it("resolves the restricted account context with service credentials but reads the feed under RLS", async () => {
  const cursor = new URLSearchParams({ before: postgresTimestamp, beforeId: id });
  const response = await handleBroadcastList(new Request("http://localhost/api/broadcasts?" + cursor));
  expect(resolveAccountContext).toHaveBeenCalledWith(admin, { id: "owner" });
  expect(supabaseForAccessToken).toHaveBeenCalledWith("fixture");
  expect(from).toHaveBeenCalledExactlyOnceWith("broadcasts");
  expect(query.or).toHaveBeenCalledWith(expect.stringContaining("business_id.eq." + id));
  expect(query.or).toHaveBeenCalledWith(expect.stringContaining("created_at.lt." + postgresTimestamp));
  expect(response).toMatchObject({ viewerId: "owner", broadcasts: [{ id, content: "Store message" }] });
});

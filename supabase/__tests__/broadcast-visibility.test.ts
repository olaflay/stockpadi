
import { afterAll, beforeAll, expect, it } from "vitest";
import { bootDatabase } from "./_harness.js";

let boot: Awaited<ReturnType<typeof bootDatabase>>;

beforeAll(async () => {
  boot = await bootDatabase();
});

afterAll(async () => {
  await boot?.pg.close();
});

it("keeps authenticated announcement feeds within a business and hides pre-signup platform broadcasts from new accounts", async () => {
  const { pg, tenant } = boot;

  // Backdate the existing account so a 2-day-old broadcast predates the new owner only.
  await pg.query("update public.users set created_at = now() - interval '3 days' where id = $1", [tenant.ownerId]);

  // Platform broadcast sent BEFORE the second store/owner exists.
  await pg.query(
    "insert into public.broadcasts (scope, business_id, content, created_at, start_at, created_by) values " +
    "('platform', null, 'Historical announcement', now() - interval '2 days', now() - interval '2 days', $1)",
    [tenant.ownerId],
  );

  const owner = (await pg.query<{ id: string }>("insert into auth.users default values returning id")).rows[0].id;
  const business = (await pg.query<{ id: string }>(
    "select public.provision_business_owner($1, 'Second owner', 'Second business', 'general_retail') as id", [owner],
  )).rows[0].id;
  await pg.query("update public.business_profile set status = 'verified' where id = $1", [business]);

  // Worker in the second business must NOT see the owner's direct welcome message.
  const worker = (await pg.query<{ id: string }>("insert into auth.users default values returning id")).rows[0].id;
  await pg.query(
    "insert into public.users (id, business_id, full_name, role, account_type, is_active) values ($1, $2, 'Store Cashier', 'cashier', 'WORKER', true)",
    [worker, business],
  );
  await pg.query(
    "insert into public.business_memberships (user_id, business_id, account_type, status) values ($1, $2, 'WORKER', 'active')",
    [worker, business],
  );

  // Post-signup platform broadcast + store messages + owner-only direct welcome message.
  await pg.query(
    "insert into public.broadcasts (scope, business_id, recipient_user_id, content, system_key, created_by) values " +
    "('platform', null, null, 'Everyone', null, $1), " +
    "('business', $2, null, 'First only', null, $1), " +
    "('business', $3, null, 'Second only', null, $4), " +
    "('direct', $3, $4, 'Welcome Second owner', $5, $1)",
    [tenant.ownerId, tenant.businessId, business, owner, `owner_welcome:${business}:${owner}`],
  );

  // Unique partial index protects idempotent automated welcome message delivery.
  await expect(
    pg.query(
      "insert into public.broadcasts (scope, business_id, recipient_user_id, content, system_key, created_by) values " +
      "('direct', $1, $2, 'Duplicate welcome', $3, $4)",
      [business, owner, `owner_welcome:${business}:${owner}`, tenant.ownerId],
    ),
  ).rejects.toThrow(/duplicate key|unique constraint/i);

  for (const [id, expected] of [
    [tenant.ownerId, ["Everyone", "First only", "Historical announcement"]],
    [owner, ["Everyone", "Second only", "Welcome Second owner"]],
    [worker, ["Everyone", "Second only"]],
  ] as const) {
    await pg.exec("set role authenticated");
    await pg.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: id, role: "authenticated" })]);
    const rows = (await pg.query<{ content: string }>("select content from public.broadcasts order by content")).rows;
    expect(rows.map((row) => row.content)).toEqual(expected);
    await expect(pg.query("select public.resolve_account_context($1, false)", [id])).rejects.toThrow(/permission denied/);
    await pg.exec("reset role");
  }
});

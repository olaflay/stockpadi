
import { afterAll, beforeAll, expect, it } from "vitest";
import { bootDatabase } from "./_harness.js";

let boot: Awaited<ReturnType<typeof bootDatabase>>;

beforeAll(async () => {
  boot = await bootDatabase();
});

afterAll(async () => {
  await boot?.pg.close();
});

it("keeps authenticated announcement feeds within a business", async () => {
  const { pg, tenant } = boot;
  const owner = (await pg.query<{ id: string }>("insert into auth.users default values returning id")).rows[0].id;
  const business = (await pg.query<{ id: string }>(
    "select public.provision_business_owner($1, 'Second owner', 'Second business', 'general_retail') as id", [owner],
  )).rows[0].id;
  await pg.query("update public.business_profile set status = 'verified' where id = $1", [business]);
  await pg.query(
    "insert into public.broadcasts (scope, business_id, content, created_by) values " +
    "('platform', null, 'Everyone', $1), ('business', $2, 'First only', $1), ('business', $3, 'Second only', $4)",
    [tenant.ownerId, tenant.businessId, business, owner],
  );

  for (const [id, own, other] of [[tenant.ownerId, "First only", "Second only"], [owner, "Second only", "First only"]]) {
    await pg.exec("set role authenticated");
    await pg.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: id, role: "authenticated" })]);
    const rows = (await pg.query<{ content: string }>("select content from public.broadcasts order by content")).rows;
    expect(rows.map((row) => row.content)).toEqual(["Everyone", own]);
    expect(rows.some((row) => row.content === other)).toBe(false);
    await expect(pg.query("select public.resolve_account_context($1, false)", [id])).rejects.toThrow(/permission denied/);
    await pg.exec("reset role");
  }
});

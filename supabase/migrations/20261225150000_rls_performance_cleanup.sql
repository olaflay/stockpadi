-- Wrap auth.uid() inside (select auth.uid()) across all remaining RLS policies
-- flagged by Supabase auth_rls_initplan so Postgres evaluates identity once
-- per query instead of once per scanned row. Exact authorization logic preserved.

drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_insert on public.audit_logs for insert to authenticated
  with check ((business_id = auth_business_id()) and (actor_user_id = (select auth.uid())));

drop policy if exists business_memberships_select on public.business_memberships;
create policy business_memberships_select on public.business_memberships for select to authenticated
  using (
    ((user_id = (select auth.uid())) and (auth_account_type() is not null))
    or ((business_id = auth_business_id()) and (auth_account_type() = 'BUSINESS_OWNER'::text))
    or is_platform_admin()
  );

drop policy if exists devices_select on public.devices;
create policy devices_select on public.devices for select to authenticated
  using (
    (business_id = auth_business_id())
    and ((user_id = (select auth.uid())) or (auth_role() = any (array['owner'::app_role, 'admin'::app_role])))
  );

-- Split devices_write from FOR ALL to INSERT/UPDATE/DELETE so SELECT does not evaluate twice.
drop policy if exists devices_write on public.devices;
create policy devices_insert on public.devices for insert to authenticated
  with check (
    (business_id = auth_business_id())
    and ((user_id = (select auth.uid())) or (auth_role() = any (array['owner'::app_role, 'admin'::app_role])))
  );
create policy devices_update on public.devices for update to authenticated
  using (
    (business_id = auth_business_id())
    and ((user_id = (select auth.uid())) or (auth_role() = any (array['owner'::app_role, 'admin'::app_role])))
  )
  with check (
    (business_id = auth_business_id())
    and ((user_id = (select auth.uid())) or (auth_role() = any (array['owner'::app_role, 'admin'::app_role])))
  );
create policy devices_delete on public.devices for delete to authenticated
  using (
    (business_id = auth_business_id())
    and ((user_id = (select auth.uid())) or (auth_role() = any (array['owner'::app_role, 'admin'::app_role])))
  );

drop policy if exists authoritative_tenant_select on public.reconciliation_records;
create policy authoritative_tenant_select on public.reconciliation_records for select to authenticated
  using (
    (auth_account_type() = 'ADMIN'::text)
    or (
      (business_id = auth_business_id())
      and (
        (auth_account_type() = 'BUSINESS_OWNER'::text)
        or (actor_user_id = (select auth.uid()))
        or (auth_worker_has_capability('VIEW_BRANCH_RECONCILIATION'::text) and (branch_id in (select auth_branch_ids() as auth_branch_ids)))
      )
    )
  );

drop policy if exists reconciliation_insert on public.reconciliation_records;
create policy reconciliation_insert on public.reconciliation_records for insert to authenticated
  with check (
    (business_id = auth_business_id())
    and (actor_user_id = (select auth.uid()))
    and (exists (select 1 from public.branches b where (b.id = reconciliation_records.branch_id) and (b.business_id = reconciliation_records.business_id)))
    and (
      (auth_account_type() = 'BUSINESS_OWNER'::text)
      or ((auth_account_type() = 'WORKER'::text) and auth_worker_has_capability('SUBMIT_RECONCILIATION'::text) and (branch_id in (select auth_branch_ids() as auth_branch_ids)))
    )
  );

drop policy if exists sale_items_insert on public.sale_items;
create policy sale_items_insert on public.sale_items for insert to authenticated
  with check (exists (select 1 from public.sales where (sales.id = sale_items.sale_id) and (sales.created_by_user_id = (select auth.uid()))));

drop policy if exists sale_payments_insert on public.sale_payments;
create policy sale_payments_insert on public.sale_payments for insert to authenticated
  with check (exists (select 1 from public.sales where (sales.id = sale_payments.sale_id) and (sales.created_by_user_id = (select auth.uid()))));

drop policy if exists authoritative_tenant_select on public.sales;
create policy authoritative_tenant_select on public.sales for select to authenticated
  using (
    ((auth_account_type() = any (array['ADMIN'::text, 'BUSINESS_OWNER'::text])) and auth_can_access_business(business_id))
    or (
      (auth_account_type() = 'WORKER'::text)
      and (business_id = auth_business_id())
      and (branch_id in (select auth_branch_ids() as auth_branch_ids))
      and auth_worker_has_capability('VIEW_RECEIPTS'::text)
      and (((created_by_user_id = (select auth.uid())) and auth_worker_has_capability('VIEW_OWN_SALES'::text)) or auth_worker_has_capability('VIEW_BRANCH_SALES'::text))
    )
  );

drop policy if exists stock_count_submissions_select on public.stock_count_submissions;
create policy stock_count_submissions_select on public.stock_count_submissions for select to authenticated
  using (
    (auth_account_type() = 'ADMIN'::text)
    or (
      (business_id = auth_business_id())
      and (
        (auth_account_type() = 'BUSINESS_OWNER'::text)
        or (created_by_user_id = (select auth.uid()))
        or ((branch_id in (select auth_branch_ids() as auth_branch_ids)) and auth_worker_has_capability('VIEW_BRANCH_STOCK'::text))
      )
    )
  );

drop policy if exists user_branches_select on public.user_branches;
create policy user_branches_select on public.user_branches for select to authenticated
  using (
    (business_id = auth_business_id())
    and ((user_id = (select auth.uid())) or (auth_role() = any (array['owner'::app_role, 'manager'::app_role, 'accountant'::app_role, 'admin'::app_role])))
  );

drop policy if exists users_select on public.users;
create policy users_select on public.users for select to authenticated
  using (
    (business_id = auth_business_id())
    and ((id = (select auth.uid())) or (auth_role() = any (array['owner'::app_role, 'manager'::app_role, 'accountant'::app_role, 'admin'::app_role])))
  );

drop policy if exists worker_permissions_select on public.worker_permissions;
create policy worker_permissions_select on public.worker_permissions for select to authenticated
  using (
    ((user_id = (select auth.uid())) and (business_id = auth_business_id()))
    or ((business_id = auth_business_id()) and (auth_account_type() = 'BUSINESS_OWNER'::text))
    or is_platform_admin()
  );

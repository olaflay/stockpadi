-- Targeted and personalized admin messages/broadcasts.
-- Supports global platform announcements, store-targeted admin messages,
-- and direct user messages with strict RLS isolation.
alter table public.broadcasts
  drop constraint if exists broadcasts_scope_business_check,
  drop constraint if exists broadcasts_scope_check;

alter table public.broadcasts
  add column if not exists title text,
  add column if not exists recipient_user_id uuid references auth.users(id) on delete cascade,
  add column if not exists sender_scope text not null default 'platform',
  add column if not exists batch_id uuid,
  add column if not exists action_href text;

alter table public.broadcasts
  drop constraint if exists broadcasts_sender_scope_check,
  drop constraint if exists broadcasts_scope_target_check,
  drop constraint if exists broadcasts_action_href_check;

alter table public.broadcasts
  add constraint broadcasts_sender_scope_check check (sender_scope in ('platform', 'business')),
  add constraint broadcasts_scope_check check (scope in ('platform', 'business', 'direct')),
  add constraint broadcasts_scope_target_check check (
    (scope = 'platform' and business_id is null and recipient_user_id is null)
    or (scope = 'business' and business_id is not null and recipient_user_id is null)
    or (scope = 'direct' and recipient_user_id is not null)
  ),
  add constraint broadcasts_action_href_check check (
    action_href is null
    or (action_href like '/%' and action_href not like '//%')
  );

-- Existing business-scoped rows created before sender_scope existed belong to businesses.
update public.broadcasts
  set sender_scope = 'business'
  where scope = 'business' and sender_scope = 'platform';

create index if not exists broadcasts_recipient_created_idx
  on public.broadcasts (recipient_user_id, created_at desc)
  where recipient_user_id is not null;

create index if not exists broadcasts_business_created_idx
  on public.broadcasts (business_id, created_at desc)
  where business_id is not null;

create index if not exists broadcasts_batch_id_idx
  on public.broadcasts (batch_id)
  where batch_id is not null;

drop policy if exists broadcasts_active_select on public.broadcasts;
create policy broadcasts_active_select on public.broadcasts for select to authenticated using (
  status = 'published'
  and start_at <= now()
  and (end_at is null or end_at > now())
  and (
    scope = 'platform'
    or (scope = 'business' and business_id = auth_business_id())
    or (scope = 'direct' and recipient_user_id = auth.uid())
  )
);

drop policy if exists broadcasts_platform_manage on public.broadcasts;
create policy broadcasts_platform_manage on public.broadcasts for all to authenticated
  using (is_platform_admin())
  with check (is_platform_admin() and sender_scope = 'platform');

drop policy if exists broadcasts_owner_manage on public.broadcasts;
create policy broadcasts_owner_manage on public.broadcasts for all to authenticated
  using (scope = 'business' and sender_scope = 'business' and business_id = auth_business_id() and auth_role() = 'owner')
  with check (scope = 'business' and sender_scope = 'business' and business_id = auth_business_id() and auth_role() = 'owner');

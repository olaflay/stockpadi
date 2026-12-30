-- Prevent new accounts from seeing historical platform-wide broadcasts published
-- before their account existed, and support idempotent automated welcome
-- messages delivered directly to newly approved business owners.

alter table public.broadcasts
  add column if not exists system_key text;

create unique index if not exists broadcasts_system_key_uidx
  on public.broadcasts (system_key)
  where system_key is not null;

drop policy if exists broadcasts_active_select on public.broadcasts;
create policy broadcasts_active_select on public.broadcasts for select to authenticated using (
  status = 'published'
  and start_at <= now()
  and (end_at is null or end_at > now())
  and (
    (
      scope = 'platform'
      and exists (
        select 1
        from public.users u
        where u.id = (select auth.uid())
          and greatest(broadcasts.created_at, broadcasts.start_at) >= u.created_at
      )
    )
    or (scope = 'business' and business_id = auth_business_id())
    or (scope = 'direct' and recipient_user_id = (select auth.uid()))
  )
);

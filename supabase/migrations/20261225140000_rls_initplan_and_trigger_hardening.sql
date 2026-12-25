-- Harden SECURITY DEFINER trigger execution privileges and avoid per-row
-- auth.uid() re-evaluation inside broadcasts_active_select.
revoke execute on function public.stock_movements_bump_rollup() from public, anon, authenticated;

drop policy if exists broadcasts_active_select on public.broadcasts;
create policy broadcasts_active_select on public.broadcasts for select to authenticated using (
  status = 'published'
  and start_at <= now()
  and (end_at is null or end_at > now())
  and (
    scope = 'platform'
    or (scope = 'business' and business_id = auth_business_id())
    or (scope = 'direct' and recipient_user_id = (select auth.uid()))
  )
);

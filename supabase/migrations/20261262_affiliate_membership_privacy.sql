-- Affiliate community membership is not public (PRD 5 and 6.7: owners show the community
-- member count as a number only).
--
-- Before: affiliate_members_select was qual = true for anon and authenticated, so anyone
-- could list every membership row with the member's public profile columns.
--
-- After:
--   * A viewer sees their own membership rows. Affiliate staff (the owner, admins and the
--     community's moderators, via private.is_affiliate_staff) see their community's rows.
--   * Public counts come from public.affiliate_member_counts(), which returns counts only.

drop policy if exists affiliate_members_select on public.affiliate_community_members;

-- Authenticated only. anon has no EXECUTE on private.is_affiliate_staff, so a policy that
-- reaches it would raise for anonymous readers rather than return false. Without a
-- policy for anon, anonymous readers see no membership rows.
create policy affiliate_members_select on public.affiliate_community_members
  for select
  to authenticated
  using (
    ((select auth.uid()) = user_id)
    or (select private.is_affiliate_staff(affiliate_community_members.affiliate_id))
  );

create or replace function public.affiliate_member_counts(p_affiliate_ids uuid[] default null)
returns table (affiliate_id uuid, member_count bigint)
language sql
stable
security definer
set search_path to ''
as $$
  select m.affiliate_id, count(*)::bigint as member_count
  from public.affiliate_community_members m
  where p_affiliate_ids is null or m.affiliate_id = any (p_affiliate_ids)
  group by m.affiliate_id;
$$;

revoke all on function public.affiliate_member_counts(uuid[]) from public;
grant execute on function public.affiliate_member_counts(uuid[]) to anon, authenticated, service_role;

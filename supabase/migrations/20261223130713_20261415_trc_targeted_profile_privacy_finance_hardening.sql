-- Targeted security hardening for profile privacy, cashout aggregates, and sponsored giveaways.
-- Public profile columns remain queryable; privacy-controlled and internal columns do not.
-- Public giveaway views remain SECURITY DEFINER as intentional, filtered public projections.

begin;

-- 1. Full profile data is available to a member only for their own account.
create or replace function public.trc_get_my_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  return (
    select to_jsonb(p)
    from public.profiles p
    where p.id = v_user_id
  );
end;
$function$;

revoke all on function public.trc_get_my_profile() from public, anon;
grant execute on function public.trc_get_my_profile() to authenticated;


comment on function public.trc_get_my_profile() is
  'Returns the caller''s own full profile row only; use trc_get_player_profile_card for other members.';

-- Public directory surface: filter undiscoverable members and reuse the same privacy projection
-- as the single-member profile card. This avoids raw reads of privacy_settings or hidden location.
create or replace function public.trc_list_directory_profiles()
returns setof jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select
    public.trc_get_player_profile_card(p.id)
    || jsonb_build_object('is_destiny_helper', coalesce(p.is_destiny_helper, false))
  from public.profiles p
  where p.id = (select auth.uid())
     or coalesce(p.privacy_settings ->> 'discoverable', 'true') <> 'false'
  order by p.role asc, p.created_at asc;
$function$;

revoke all on function public.trc_list_directory_profiles() from public;
grant execute on function public.trc_list_directory_profiles() to anon, authenticated;

comment on function public.trc_list_directory_profiles() is
  'Returns discoverable members through the privacy-filtered profile card; always includes the caller.';

-- Member management roster is private to clan admins and is not a general profile-card endpoint.
create or replace function public.trc_admin_list_profiles()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not coalesce((select private.is_admin()), false) then
    raise exception 'Clan administrator access required'
      using errcode = '42501';
  end if;

  return query
    select to_jsonb(p)
    from public.profiles p
    order by p.created_at asc;
end;
$function$;

revoke all on function public.trc_admin_list_profiles() from public, anon;
grant execute on function public.trc_admin_list_profiles() to authenticated;

comment on function public.trc_admin_list_profiles() is
  'Returns full member profiles only to Mumcy Imisi or chief moderators for the admin console.';

-- 2. Replace broad authenticated profile reads with an explicit public-safe column allowlist.
-- Column-level grants preserve public directories and relationships without exposing birthdays,
-- age display, privacy flags, residence/origin, member progression internals, or moderation data.
revoke select on table public.profiles from public, anon, authenticated;
revoke select (
  age_display,
  education_level,
  profession,
  privacy_settings
) on table public.profiles from anon, authenticated;

grant select (
  id,
  username,
  display_name,
  avatar_url,
  cover_url,
  role,
  is_verified,
  is_subscriber,
  tiktok_handle,
  tiktok_bio,
  bio,
  city,
  country,
  business_name,
  business_category,
  business_description,
  business_products,
  social_links,
  badges,
  created_at,
  updated_at,
  top_gifter_rank,
  gifter_level,
  gifter_coins_manual,
  is_destiny_helper,
  destiny_helper_coins,
  destiny_helper_blessings_count,
  interests,
  player_level,
  gifter_tier,
  follower_count,
  following_count,
  hide_from_leaderboards
) on table public.profiles to anon, authenticated;

-- 3. INSERT-time protection complements the existing UPDATE-time privileged-field guard.
-- Auth signup triggers execute without a request JWT and therefore also receive the member role.
create or replace function private.guard_profile_role_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(current_setting('trc.trusted_rpc', true), '') = '1'
     or (select auth.role()) = 'service_role' then
    return new;
  end if;

  if not coalesce((select private.is_platform_owner()), false) then
    new.role := 'member';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_profile_role_on_insert() from public, anon, authenticated;

drop trigger if exists guard_profile_role_before_insert on public.profiles;
create trigger guard_profile_role_before_insert
before insert on public.profiles
for each row
execute function private.guard_profile_role_on_insert();

comment on function private.guard_profile_role_on_insert() is
  'Forces direct client-created profile rows to the member role; trusted service and platform-owner operations retain their authority.';

-- 4. Cashout desk totals are finance/admin-only, not an anonymous marketing statistic.
create or replace function public.get_cashout_desk_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not coalesce((select private.is_admin()), false) then
    raise exception 'Finance administrator access required'
      using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'completed_payouts',
      (select count(*) from public.coin_cashout_requests where status = 'paid'),
      'total_coins_converted',
      coalesce((select sum(coins_amount) from public.coin_cashout_requests where status = 'paid'), 0)
    )
  );
end;
$function$;

revoke all on function public.get_cashout_desk_stats() from public, anon, authenticated, service_role;
grant execute on function public.get_cashout_desk_stats() to authenticated;

-- 5. Owner/admin giveaway views become SECURITY INVOKER and are constrained by base-table RLS.
-- The base tables are not granted to anon. Public consumers continue through the filtered
-- SECURITY DEFINER views trc_sponsored_giveaway_public and trc_sponsored_giveaway_public_winners.
drop policy if exists trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways;
create policy trc_sponsored_giveaways_public_read
  on public.trc_sponsored_giveaways
  for select to anon
  using (status = any (array['open'::text, 'paused'::text, 'drawing'::text, 'completed'::text]));

drop policy if exists trc_sponsored_winners_public_read on public.trc_sponsored_giveaway_winners;
create policy trc_sponsored_winners_public_read
  on public.trc_sponsored_giveaway_winners
  for select to anon
  using (true);

drop policy if exists trc_sponsored_winners_owner_admin_read on public.trc_sponsored_giveaway_winners;
create policy trc_sponsored_winners_owner_admin_read
  on public.trc_sponsored_giveaway_winners
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1
      from public.trc_sponsored_giveaways g
      where g.id = giveaway_id
        and g.sponsor_user_id = (select auth.uid())
    )
  );

revoke select on table
  public.trc_sponsored_giveaways,
  public.trc_sponsored_giveaway_winners
from public, anon;

grant select on table
  public.trc_sponsored_giveaways,
  public.trc_sponsored_giveaway_winners
to authenticated;

alter view public.trc_sponsored_giveaway_owner
  set (security_invoker = true);
alter view public.trc_sponsored_giveaway_admin_winners
  set (security_invoker = true);

revoke all on table
  public.trc_sponsored_giveaway_owner,
  public.trc_sponsored_giveaway_admin_winners
from public, anon;
grant select on table
  public.trc_sponsored_giveaway_owner,
  public.trc_sponsored_giveaway_admin_winners
to authenticated;

comment on view public.trc_sponsored_giveaway_public is
  'Intentional SECURITY DEFINER public projection; returns only public giveaway fields and masks anonymous sponsors.';
comment on view public.trc_sponsored_giveaway_public_winners is
  'Intentional SECURITY DEFINER public projection; exposes paid winner results only.';
comment on view public.trc_giveaway_gifter_leaderboard is
  'Intentional SECURITY DEFINER aggregate projection; respects member leaderboard privacy.';

commit;


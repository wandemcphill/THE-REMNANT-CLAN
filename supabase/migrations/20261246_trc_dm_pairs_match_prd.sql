-- Align private 1-on-1 DM permissions with the authoritative PRD (PRD.md v2.0):
--   Section 5 (Roles): Community Members and Subscribers have "No DMs".
--   Section 6.9 (Messaging): "Regular registered Community Members cannot DM anyone."
--   Section 6.9: "Private 1-on-1 Direct Messaging is strictly restricted to
--     Mumcy Imisi <-> Chief Moderators, Moderators, Gifters, Partners/Sponsors,
--     and Affiliate Owners."
--
-- The previous function (20261130_affiliate_autonomy_communities_dm_diaspora.sql)
-- also allowed:
--   * Tier 2: Affiliate Owners <-> Chief Moderators / Moderators (no Mumcy Imisi in the pair).
--   * Tier 3: affiliate community members <-> affiliate owner / affiliate moderators.
-- Both are outside the PRD and are removed here.
--
-- Unchanged: the affiliate anti-poaching rule (affiliates never DM gifters or
-- partners, which is implied by the strict list), the signature, the grants
-- (create or replace keeps the ACL), and the existing RLS policies and triggers,
-- which call this function.
--
-- Existing dm_threads rows are not deleted. RLS select policies on dm_threads and
-- dm_messages do not call this function, so history stays readable by its participants.
-- New inserts and new messages are checked against the PRD rule.

create or replace function private.can_dm_pair(
  p_user_a uuid,
  p_user_b uuid,
  p_affiliate_id uuid default null::uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role_a public.clan_role;
  v_role_b public.clan_role;
begin
  if p_user_a is null or p_user_b is null or p_user_a = p_user_b then
    return false;
  end if;

  select role into v_role_a from public.profiles where id = p_user_a;
  select role into v_role_b from public.profiles where id = p_user_b;

  if v_role_a is null or v_role_b is null then
    return false;
  end if;

  -- Mumcy Imisi <-> leadership, gifters, partners, affiliate owners (PRD 6.9).
  if v_role_a = 'mumcy_imisi' then
    return v_role_b in ('chief_moderator', 'moderator', 'gifter', 'partner', 'affiliate');
  end if;

  if v_role_b = 'mumcy_imisi' then
    return v_role_a in ('chief_moderator', 'moderator', 'gifter', 'partner', 'affiliate');
  end if;

  -- Every other pair, including community members and subscribers, has no DMs.
  return false;
end;
$$;

revoke execute on function private.can_dm_pair(uuid, uuid, uuid) from public, anon;
grant execute on function private.can_dm_pair(uuid, uuid, uuid) to authenticated;

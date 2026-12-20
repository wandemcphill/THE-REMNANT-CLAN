-- Serialise concurrent claims for one invitee. The invitee row is locked before
-- checking referred_by, and the referrer is rewarded only if the conditional
-- one-time assignment actually updates that row.
create or replace function public.claim_referral_code(p_referrer_username text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean text;
  v_existing_ref uuid;
  v_referrer_id uuid;
  v_referrer_username text;
  v_referrer_display text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_clean := lower(trim(both '@' from coalesce(p_referrer_username, '')));
  if v_clean = '' then
    return jsonb_build_object('applied', false, 'reason', 'empty_code');
  end if;

  select p.referred_by into v_existing_ref
  from public.profiles p
  where p.id = v_uid
  for update;

  if v_existing_ref is not null then
    return jsonb_build_object('applied', false, 'reason', 'already_referred');
  end if;

  select p.id, p.username, p.display_name
    into v_referrer_id, v_referrer_username, v_referrer_display
  from public.profiles p
  where lower(p.username) = v_clean
  limit 1;

  if v_referrer_id is null then
    return jsonb_build_object('applied', false, 'reason', 'referrer_not_found');
  end if;

  if v_referrer_id = v_uid then
    return jsonb_build_object('applied', false, 'reason', 'self_referral');
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  update public.profiles
  set referred_by = v_referrer_id,
      loyalty_points = loyalty_points + 25
  where id = v_uid
    and referred_by is null;

  -- Do not credit the referrer unless this invocation won the one-time claim.
  if not found then
    return jsonb_build_object('applied', false, 'reason', 'already_referred');
  end if;

  update public.profiles
  set referrals_count = referrals_count + 1,
      loyalty_points = loyalty_points + 50,
      raffle_tickets = raffle_tickets + 1
  where id = v_referrer_id;

  return jsonb_build_object(
    'applied', true,
    'referrer_username', v_referrer_username,
    'referrer_display_name', v_referrer_display,
    'invitee_bonus_points', 25,
    'referrer_bonus_points', 50
  );
end;
$$;

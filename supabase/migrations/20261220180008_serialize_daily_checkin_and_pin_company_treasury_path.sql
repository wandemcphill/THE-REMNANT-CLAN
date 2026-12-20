-- Serialize daily check-ins per profile. The row lock ensures a second
-- concurrent claim sees the first transaction's current_date update and
-- returns already_claimed instead of awarding another 20 points.
create or replace function public.claim_daily_checkin()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_last date;
  v_streak integer;
  v_pts integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select p.last_checkin_date, p.daily_streak, p.loyalty_points
    into v_last, v_streak, v_pts
  from public.profiles p
  where p.id = v_uid
  for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  if v_last = current_date then
    return jsonb_build_object(
      'already_claimed', true,
      'streak', v_streak,
      'loyalty_points', v_pts
    );
  end if;

  if v_last = current_date - 1 then
    v_streak := coalesce(v_streak, 0) + 1;
  else
    v_streak := 1;
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  update public.profiles
  set last_checkin_date = current_date,
      daily_streak = v_streak,
      loyalty_points = loyalty_points + 20,
      raffle_tickets = raffle_tickets + (case when v_streak % 5 = 0 then 1 else 0 end)
  where id = v_uid
  returning loyalty_points into v_pts;

  return jsonb_build_object(
    'already_claimed', false,
    'streak', v_streak,
    'loyalty_points', v_pts
  );
end;
$$;

-- This owner-only funding RPC already has an in-function authorization guard.
-- All relation/function references are qualified; pin an empty path to remove
-- object-shadowing risk for the SECURITY DEFINER execution context.
alter function public.trc_company_treasury_admin_fund(jsonb)
  set search_path = '';

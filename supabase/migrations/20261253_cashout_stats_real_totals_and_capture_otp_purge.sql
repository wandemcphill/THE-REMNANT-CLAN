-- 1. get_cashout_desk_stats: show real totals only.
--
-- The live function added fixed offsets to the real figures (+148 completed payouts and +640000 coins
-- converted) and the /cashout page shows the result to every visitor, including logged-out ones, as
-- "payouts completed" and "coins converted". The offsets are not documented in the PRD, the repo, or any
-- migration. Owner decision (2026-12-09): show the real totals only.
--
-- The function had no migration in the repo. This migration defines it, with the same name, return shape,
-- and grants (anon and authenticated keep EXECUTE, as today).
--
-- 2. trc_comm_purge_otp_requests: captured unchanged. It existed in the live database with no migration.
-- The body and grants are the live ones; this part changes no behaviour.

create or replace function public.get_cashout_desk_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'completed_payouts', (select count(*) from public.coin_cashout_requests where status = 'paid'),
    'total_coins_converted', coalesce((select sum(coins_amount) from public.coin_cashout_requests where status = 'paid'), 0)
  );
$function$;

revoke all on function public.get_cashout_desk_stats() from public;
grant execute on function public.get_cashout_desk_stats() to anon, authenticated;

create or replace function public.trc_comm_purge_otp_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer;
begin
  if not private.trc_comm_worker_authorised()
     and (select auth.role()) is distinct from 'service_role' then
    raise exception 'not authorised';
  end if;
  delete from public.trc_comm_phone_otp_requests
  where created_at < now() - interval '24 hours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

-- Match the live grants explicitly, so a fresh database rebuild does not inherit PUBLIC execute.
revoke all on function public.trc_comm_purge_otp_requests() from public, anon, authenticated;
grant execute on function public.trc_comm_purge_otp_requests() to service_role;

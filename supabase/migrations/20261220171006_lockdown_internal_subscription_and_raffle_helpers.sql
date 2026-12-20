-- Subscription expiration is a scheduled maintenance task. The active pg_cron
-- job runs as postgres; only trusted service_role retains API EXECUTE access.
revoke execute on function public.sweep_expired_coin_subscriptions()
  from public, anon, authenticated;
grant execute on function public.sweep_expired_coin_subscriptions()
  to service_role;

-- Recomputing lead sponsors is an internal operation invoked by the
-- permission-checked raffle sponsorship RPC, not a direct public RPC.
revoke execute on function public.trc_raffle_recompute_lead_sponsors(uuid)
  from public, anon, authenticated;
grant execute on function public.trc_raffle_recompute_lead_sponsors(uuid)
  to service_role;
alter function public.trc_raffle_recompute_lead_sponsors(uuid)
  set search_path = '';

-- These account-initialisation helpers use schema-qualified object names.
-- Pin their search_path to an empty value to prevent object-shadowing risks.
alter function public.trc_coin_ensure_member_classifications(uuid)
  set search_path = '';
alter function public.trc_coin_ensure_company_accounts(uuid)
  set search_path = '';

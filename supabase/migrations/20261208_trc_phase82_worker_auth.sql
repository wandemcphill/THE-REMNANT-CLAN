-- Phase 8.2 Gate A: correct worker authorisation for SECURITY DEFINER RPCs.
-- Do not trust current_user inside definer callers (it is the function owner).
-- Trusted paths: service_role JWT, platform owner JWT (helper only), session_user postgres/supabase_admin (pg_cron).

create or replace function private.trc_finance_worker_authorized()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(auth.role(), '') = 'service_role'
    or private.is_platform_owner()
    or session_user in ('postgres', 'supabase_admin');
$$;

revoke all on function private.trc_finance_worker_authorized() from public;
revoke all on function private.trc_finance_worker_authorized() from anon;
revoke all on function private.trc_finance_worker_authorized() from authenticated;
grant execute on function private.trc_finance_worker_authorized() to postgres, service_role;

-- Harden call sites: treat NULL as deny, and ensure every worker RPC uses the helper.
do $$
declare
  r record;
  def text;
  updated text;
begin
  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'trc_raffle_publish_seed_commit',
        'trc_raffle_generate_weekly_instances',
        'trc_raffle_freeze_draw',
        'trc_raffle_settle_draw',
        'trc_raffle_cancel_refund_draw',
        'trc_raffle_process_due_draws',
        'trc_p2p_expire_order',
        'trc_p2p_expire_due_orders'
      )
  loop
    def := pg_get_functiondef(r.oid);

    -- Replace legacy auth.role predicates if still present
    updated := replace(
      def,
      $old$if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'owner or service role required';
  end if;$old$,
      $new$if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;$new$
    );
    updated := replace(
      updated,
      $old$if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'expire requires owner or service role';
  end if;$old$,
      $new$if private.trc_finance_worker_authorized() is not true then
    raise exception 'expire requires owner or service role';
  end if;$new$
    );

    -- Normalize existing helper checks to null-safe form
    updated := replace(
      updated,
      $old$if not private.trc_finance_worker_authorized() then$old$,
      $new$if private.trc_finance_worker_authorized() is not true then$new$
    );

    if updated is distinct from def then
      execute updated;
    end if;

    -- Require helper presence after rewrite
    if position('trc_finance_worker_authorized' in pg_get_functiondef(r.oid)) = 0 then
      raise exception 'Phase 8.2 Gate A: % still missing worker auth helper', r.proname;
    end if;
    if position('current_user' in pg_get_functiondef(r.oid)) > 0 then
      raise exception 'Phase 8.2 Gate A: % still references current_user', r.proname;
    end if;
  end loop;

  if position('current_user' in pg_get_functiondef('private.trc_finance_worker_authorized()'::regprocedure)) > 0 then
    raise exception 'Phase 8.2 Gate A: helper still references current_user';
  end if;
  if position('session_user' in pg_get_functiondef('private.trc_finance_worker_authorized()'::regprocedure)) = 0 then
    raise exception 'Phase 8.2 Gate A: helper missing session_user trust path';
  end if;
end $$;

-- Defense in depth: ordinary authenticated clients must not EXECUTE worker RPCs.
-- Owner HTTP routes must use service_role after isPlatformOwnerRole check.
revoke all on function public.trc_raffle_publish_seed_commit(uuid) from public, anon, authenticated;
revoke all on function public.trc_raffle_freeze_draw(uuid) from public, anon, authenticated;
revoke all on function public.trc_raffle_settle_draw(uuid) from public, anon, authenticated;
revoke all on function public.trc_raffle_cancel_refund_draw(uuid) from public, anon, authenticated;
revoke all on function public.trc_raffle_generate_weekly_instances(date, integer) from public, anon, authenticated;
revoke all on function public.trc_raffle_process_due_draws(integer) from public, anon, authenticated;
revoke all on function public.trc_p2p_expire_order(uuid) from public, anon, authenticated;
revoke all on function public.trc_p2p_expire_due_orders(integer) from public, anon, authenticated;

grant execute on function public.trc_raffle_publish_seed_commit(uuid) to service_role;
grant execute on function public.trc_raffle_freeze_draw(uuid) to service_role;
grant execute on function public.trc_raffle_settle_draw(uuid) to service_role;
grant execute on function public.trc_raffle_cancel_refund_draw(uuid) to service_role;
grant execute on function public.trc_raffle_generate_weekly_instances(date, integer) to service_role;
grant execute on function public.trc_raffle_process_due_draws(integer) to service_role;
grant execute on function public.trc_p2p_expire_order(uuid) to service_role;
grant execute on function public.trc_p2p_expire_due_orders(integer) to service_role;

insert into public.trc_coin_audit_events (event_type, entity_type, entity_id, detail)
values (
  'phase82_worker_auth_corrected',
  'private.trc_finance_worker_authorized',
  'trc',
  jsonb_build_object(
    'trust', jsonb_build_array('service_role', 'is_platform_owner', 'session_user_postgres'),
    'revoked_execute_from', 'authenticated',
    'note', 'current_user no longer used as caller proof inside SECURITY DEFINER workers'
  )
);

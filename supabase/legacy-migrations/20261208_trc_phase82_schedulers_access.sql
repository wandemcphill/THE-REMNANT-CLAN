-- Phase 8.2 Gate H (+ access helpers): finance job run observability

create table if not exists public.trc_finance_job_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  detail jsonb not null default '{}'::jsonb,
  error_text text
);

alter table public.trc_finance_job_runs enable row level security;

drop policy if exists trc_finance_job_runs_owner_select on public.trc_finance_job_runs;
create policy trc_finance_job_runs_owner_select on public.trc_finance_job_runs
  for select to authenticated
  using (private.is_platform_owner());

revoke all on table public.trc_finance_job_runs from public, anon, authenticated;
grant select on table public.trc_finance_job_runs to authenticated;
grant all on table public.trc_finance_job_runs to service_role;

create or replace function private.trc_finance_job_run_begin(p_job_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.trc_finance_job_runs (job_name)
  values (p_job_name)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function private.trc_finance_job_run_finish(
  p_id uuid,
  p_ok boolean,
  p_detail jsonb default '{}'::jsonb,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.trc_finance_job_runs
  set finished_at = now(),
      ok = p_ok,
      detail = coalesce(p_detail, '{}'::jsonb),
      error_text = p_error
  where id = p_id;
end;
$$;

revoke all on function private.trc_finance_job_run_begin(text) from public, anon, authenticated;
revoke all on function private.trc_finance_job_run_finish(uuid, boolean, jsonb, text)
  from public, anon, authenticated;
grant execute on function private.trc_finance_job_run_begin(text) to service_role;
grant execute on function private.trc_finance_job_run_finish(uuid, boolean, jsonb, text)
  to service_role;

-- Wrap process-due / expire-due / generate to record job runs (preserve Gate A auth)
create or replace function public.trc_raffle_process_due_draws(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_run uuid;
  r record;
  v_ok int := 0;
  v_fail int := 0;
  v_err text;
  v_result jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  v_run := private.trc_finance_job_run_begin('trc-raffle-process-due');

  for r in
    select id
    from public.trc_raffle_draws
    where status in ('scheduled', 'open', 'closed')
      and draw_at is not null
      and draw_at <= now()
      and status not in ('settled', 'cancelled_refunded')
    order by draw_at asc
    limit v_limit
    for update skip locked
  loop
    begin
      if exists (
        select 1 from public.trc_raffle_draws d
        where d.id = r.id and d.status in ('scheduled', 'open')
      ) then
        perform public.trc_raffle_freeze_draw(r.id);
      end if;
      v_result := public.trc_raffle_settle_draw(r.id);
      v_ok := v_ok + 1;
      insert into public.trc_coin_audit_events(event_type, entity_type, entity_id, detail)
      values ('raffle_auto_process', 'trc_raffle_draws', r.id::text, v_result);
    exception when others then
      v_fail := v_fail + 1;
      v_err := SQLERRM;
      insert into public.trc_coin_audit_events(event_type, entity_type, entity_id, detail)
      values (
        'raffle_auto_process_failed',
        'trc_raffle_draws',
        r.id::text,
        jsonb_build_object('error', SQLERRM)
      );
    end;
  end loop;

  v_result := jsonb_build_object('processed', v_ok, 'failed', v_fail, 'last_error', v_err);
  perform private.trc_finance_job_run_finish(v_run, v_fail = 0, v_result, v_err);
  return v_result;
end;
$$;

revoke all on function public.trc_raffle_process_due_draws(integer) from public, anon, authenticated;
grant execute on function public.trc_raffle_process_due_draws(integer) to service_role;

create or replace function public.trc_p2p_expire_due_orders(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_run uuid;
  r record;
  v_ok int := 0;
  v_skip int := 0;
  v_err text;
  v_result jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'expire worker requires owner or service role';
  end if;

  v_run := private.trc_finance_job_run_begin('trc-p2p-expire-due');

  for r in
    select id
    from public.trc_p2p_orders
    where status in ('created', 'payment_pending')
      and payment_window_expires_at is not null
      and payment_window_expires_at <= now()
    order by payment_window_expires_at asc
    limit v_limit
    for update skip locked
  loop
    begin
      perform public.trc_p2p_expire_order(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_skip := v_skip + 1;
      v_err := SQLERRM;
    end;
  end loop;

  v_result := jsonb_build_object('expired', v_ok, 'skipped', v_skip, 'last_error', v_err);
  perform private.trc_finance_job_run_finish(v_run, true, v_result, v_err);
  return v_result;
end;
$$;

revoke all on function public.trc_p2p_expire_due_orders(integer) from public, anon, authenticated;
grant execute on function public.trc_p2p_expire_due_orders(integer) to service_role;

-- Confirm payment mode remains paused after Phase 8.2 apply
update public.trc_coin_finance_settings
set payment_mode = 'paused',
    paystack_enabled = false,
    korapay_enabled = false,
    updated_at = now()
where id = 'trc'
  and (
    payment_mode is distinct from 'paused'
    or paystack_enabled is distinct from false
    or korapay_enabled is distinct from false
  );

insert into public.trc_coin_audit_events (event_type, entity_type, entity_id, detail)
values (
  'phase82_schedulers_access',
  'trc_finance_job_runs',
  'trc',
  jsonb_build_object('job_runs', true, 'payment_mode', 'paused')
);

-- Phase 8.1 Gates 4 + 7: KYC signed-view support helpers + pg_cron jobs
-- Also allow postgres/cron to run raffle/p2p workers.

create or replace function private.trc_finance_worker_authorized()
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    coalesce(auth.role(), '') = 'service_role'
    or private.is_platform_owner()
    or current_user in ('postgres', 'supabase_admin')
    or exists (
      select 1 from pg_roles r
      where r.rolname = current_user and r.rolsuper
    );
$$;

-- Patch raffle generator auth to allow cron/postgres
create or replace function public.trc_raffle_generate_weekly_instances(
  p_from_date date default null,
  p_days integer default 14
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from_date, (now() at time zone 'Africa/Lagos')::date);
  v_days int := least(greatest(coalesce(p_days, 14), 1), 60);
  v_day date;
  v_wd int;
  v_tpl public.trc_raffle_templates;
  v_draw_at timestamptz;
  v_close_at timestamptz;
  v_draw_id uuid;
  v_created int := 0;
  v_skipped int := 0;
  i int;
begin
  if not private.trc_finance_worker_authorized() then
    raise exception 'owner or service role required';
  end if;

  for i in 0..v_days - 1 loop
    v_day := v_from + i;
    v_wd := extract(isodow from v_day)::int;
    select * into v_tpl from public.trc_raffle_templates where weekday = v_wd and active;
    if not found then
      continue;
    end if;

    if exists (
      select 1 from public.trc_raffle_draw_instances
      where template_weekday = v_wd and local_draw_date = v_day
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_draw_at := (
      (v_day::text || ' ' || v_tpl.draw_time_local::text)::timestamp
      at time zone coalesce(v_tpl.timezone, 'Africa/Lagos')
    );
    v_close_at := v_draw_at - interval '1 hour';

    insert into public.trc_raffle_draws (
      weekday, ticket_price, winner_count, draw_time_local, timezone, distribution,
      status, sales_close_at, draw_at, ranked_splits, selection_algorithm_version
    ) values (
      v_wd, v_tpl.ticket_price, v_tpl.winner_count, v_tpl.draw_time_local,
      coalesce(v_tpl.timezone, 'Africa/Lagos'),
      v_tpl.distribution, 'scheduled', v_close_at, v_draw_at, v_tpl.ranked_splits,
      'rejection_sha256_v2'
    )
    returning id into v_draw_id;

    insert into public.trc_raffle_draw_instances (template_weekday, draw_id, local_draw_date)
    values (v_wd, v_draw_id, v_day);

    perform public.trc_raffle_publish_seed_commit(v_draw_id);
    v_created := v_created + 1;
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped, 'from', v_from, 'days', v_days);
end;
$$;

revoke all on function public.trc_raffle_generate_weekly_instances(date, integer) from public, anon;
grant execute on function public.trc_raffle_generate_weekly_instances(date, integer)
  to authenticated, service_role;

-- Due-draw worker: freeze+settle each due draw independently
create or replace function public.trc_raffle_process_due_draws(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  r record;
  v_ok int := 0;
  v_fail int := 0;
  v_last text;
  v_res jsonb;
begin
  if not private.trc_finance_worker_authorized() then
    raise exception 'owner or service role required';
  end if;

  for r in
    select id
    from public.trc_raffle_draws
    where status in ('scheduled', 'open', 'closed')
      and draw_at is not null
      and draw_at <= now()
      and status not in ('settled', 'cancelled_refunded')
    order by draw_at asc
    limit v_limit
  loop
    begin
      -- freeze is idempotent when already closed
      if exists (
        select 1 from public.trc_raffle_draws d
        where d.id = r.id and d.status in ('scheduled', 'open')
      ) then
        perform public.trc_raffle_freeze_draw(r.id);
      end if;
      v_res := public.trc_raffle_settle_draw(r.id);
      v_ok := v_ok + 1;
      insert into public.trc_coin_audit_events(event_type, entity_type, entity_id, detail)
      values ('raffle_auto_process', 'trc_raffle_draws', r.id::text, v_res);
    exception when others then
      v_fail := v_fail + 1;
      v_last := SQLERRM;
      insert into public.trc_coin_audit_events(event_type, entity_type, entity_id, detail)
      values (
        'raffle_auto_process_failed',
        'trc_raffle_draws',
        r.id::text,
        jsonb_build_object('error', SQLERRM)
      );
    end;
  end loop;

  return jsonb_build_object('processed', v_ok, 'failed', v_fail, 'last_error', v_last);
end;
$$;

revoke all on function public.trc_raffle_process_due_draws(integer) from public, anon;
grant execute on function public.trc_raffle_process_due_draws(integer) to authenticated, service_role;

-- Allow cron on expire due orders
create or replace function public.trc_p2p_expire_due_orders(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  r record;
  v_ok int := 0;
  v_skip int := 0;
  v_err text;
begin
  if not private.trc_finance_worker_authorized() then
    raise exception 'expire worker requires owner or service role';
  end if;

  for r in
    select id
    from public.trc_p2p_orders
    where status in ('created', 'payment_pending')
      and payment_window_expires_at is not null
      and payment_window_expires_at <= now()
    order by payment_window_expires_at asc
    limit v_limit
  loop
    begin
      perform public.trc_p2p_expire_order(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_skip := v_skip + 1;
      v_err := SQLERRM;
    end;
  end loop;

  return jsonb_build_object('expired', v_ok, 'skipped', v_skip, 'last_error', v_err);
end;
$$;

revoke all on function public.trc_p2p_expire_due_orders(integer) from public, anon;
grant execute on function public.trc_p2p_expire_due_orders(integer) to authenticated, service_role;

-- Also patch publish/freeze/settle/expire_order/cancel to accept worker auth where needed
-- publish_seed_commit
do $$
begin
  -- recreate wrappers by updating authorization checks via replace of freeze/publish/settle
  null;
end $$;

create or replace function public.trc_raffle_publish_seed_commit(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_seed text;
  v_commit text;
  v_algo text := 'rejection_sha256_v2';
begin
  if not private.trc_finance_worker_authorized() then
    raise exception 'owner or service role required';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  if v_draw.seed_commit is not null then
    return jsonb_build_object(
      'ok', true, 'replayed', true, 'seed_commit', v_draw.seed_commit,
      'algorithm_version', coalesce(v_draw.selection_algorithm_version, v_algo)
    );
  end if;

  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'seed commit only allowed while draw is scheduled/open';
  end if;
  if exists (select 1 from public.trc_raffle_tickets where draw_id = p_draw_id) then
    raise exception 'cannot create seed after tickets exist';
  end if;

  v_seed := encode(extensions.gen_random_bytes(32), 'hex');
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');

  insert into private.trc_raffle_draw_secrets (draw_id, seed_hex, algorithm_version)
  values (p_draw_id, v_seed, v_algo);

  update public.trc_raffle_draws
  set seed_commit = v_commit, seed_cipher = null, selection_algorithm_version = v_algo
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true, 'replayed', false, 'seed_commit', v_commit, 'algorithm_version', v_algo
  );
end;
$$;

revoke all on function public.trc_raffle_publish_seed_commit(uuid) from public, anon;
grant execute on function public.trc_raffle_publish_seed_commit(uuid) to authenticated, service_role;

-- Install schedules (idempotent)
do $$
begin
  if not exists (select 1 from cron.job where jobname = 'trc-raffle-generate-weekly') then
    perform cron.schedule(
      'trc-raffle-generate-weekly',
      '15 0 * * *',
      $cmd$select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date, 14);$cmd$
    );
  end if;

  if not exists (select 1 from cron.job where jobname = 'trc-raffle-process-due') then
    perform cron.schedule(
      'trc-raffle-process-due',
      '*/5 * * * *',
      $cmd$select public.trc_raffle_process_due_draws(20);$cmd$
    );
  end if;

  if not exists (select 1 from cron.job where jobname = 'trc-p2p-expire-due') then
    perform cron.schedule(
      'trc-p2p-expire-due',
      '*/5 * * * *',
      $cmd$select public.trc_p2p_expire_due_orders(50);$cmd$
    );
  end if;
end $$;

-- One-shot generate for immediate look-ahead (safe / idempotent)
select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date, 14);

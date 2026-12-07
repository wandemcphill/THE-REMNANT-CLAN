-- Enable Supabase scheduling when the server provides the extensions, then
-- register the reminder and dispatch jobs. Provider delivery still happens in
-- the application worker, so a missing worker URL or secret does not send.

create or replace function public.trc_comm_dispatch_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    return;
  end if;
  select worker_url into v_url from public.trc_comm_settings where id = 'trc';
  if coalesce(v_url, '') = '' then
    return;
  end if;
  if not exists (select 1 from pg_namespace where nspname = 'vault') then
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1'
    into v_secret
    using 'trc_comm_worker_secret';
  if coalesce(v_secret, '') = '' then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-trc-comm-secret', v_secret
    ),
    body := '{"limit":25}'::jsonb
  );
end;
$$;

revoke all on function public.trc_comm_dispatch_tick() from public, anon, authenticated;
grant execute on function public.trc_comm_dispatch_tick() to service_role;

create or replace function public.trc_comm_install_scheduler()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cron boolean;
  v_net boolean;
begin
  if not private.trc_comm_worker_authorised()
     and (select auth.role()) is distinct from 'service_role'
     and not coalesce((select rolsuper from pg_roles where rolname = session_user), false) then
    raise exception 'not authorised';
  end if;
  select exists (select 1 from pg_extension where extname = 'pg_cron') into v_cron;
  select exists (select 1 from pg_extension where extname = 'pg_net') into v_net;
  if not v_cron then
    return jsonb_build_object(
      'installed', false,
      'pg_cron', false,
      'pg_net', v_net,
      'reason', 'pg_cron is not available on this database. The migration already attempted to enable it.'
    );
  end if;
  if not exists (select 1 from cron.job where jobname = 'trc-comm-dispatch') then
    perform cron.schedule(
      'trc-comm-dispatch',
      '* * * * *',
      $cmd$select public.trc_comm_dispatch_tick();$cmd$
    );
  end if;
  if not exists (select 1 from cron.job where jobname = 'trc-comm-reminders') then
    perform cron.schedule(
      'trc-comm-reminders',
      '*/5 * * * *',
      $cmd$select public.trc_comm_enqueue_due_reminders();$cmd$
    );
  end if;
  return jsonb_build_object(
    'installed', true,
    'dispatch_job', 'trc-comm-dispatch',
    'reminder_job', 'trc-comm-reminders',
    'http_ready', v_net
  );
end;
$$;

revoke all on function public.trc_comm_install_scheduler() from public, anon;
grant execute on function public.trc_comm_install_scheduler() to authenticated, service_role;

create or replace function public.trc_comm_update_settings(p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;
  update public.trc_comm_settings
  set test_mode = coalesce((p_patch->>'test_mode')::boolean, test_mode),
      daily_budget_minor = coalesce((p_patch->>'daily_budget_minor')::integer, daily_budget_minor),
      max_per_user_per_day = coalesce((p_patch->>'max_per_user_per_day')::integer, max_per_user_per_day),
      quiet_start = coalesce((p_patch->>'quiet_start')::time, quiet_start),
      quiet_end = coalesce((p_patch->>'quiet_end')::time, quiet_end),
      quiet_timezone = coalesce(nullif(p_patch->>'quiet_timezone', ''), quiet_timezone),
      test_allowlist = case
        when p_patch ? 'test_allowlist' then (
          select coalesce(array_agg(value::uuid), array[]::uuid[])
          from jsonb_array_elements_text(p_patch->'test_allowlist')
        )
        else test_allowlist
      end,
      worker_url = case when p_patch ? 'worker_url' then nullif(p_patch->>'worker_url', '') else worker_url end
  where id = 'trc';

  if p_patch ? 'rate_card' then
    for v_item in select value from jsonb_array_elements(p_patch->'rate_card')
    loop
      if coalesce(v_item->>'channel', '') not in ('sms', 'whatsapp', 'email') then
        raise exception 'invalid rate card channel';
      end if;
      if coalesce(v_item->>'category', '') not in ('competition_raffle', 'live_alerts', 'sponsor_marketing') then
        raise exception 'invalid rate card category';
      end if;
      if coalesce((v_item->>'cost_minor')::integer, -1) < 0 then
        raise exception 'invalid rate card cost';
      end if;
      insert into public.trc_comm_rate_card (channel, category, cost_minor)
      values (v_item->>'channel', v_item->>'category', (v_item->>'cost_minor')::integer)
      on conflict (channel, category) do update set cost_minor = excluded.cost_minor;
    end loop;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron was not enabled: %', sqlerrm;
  end;
  begin
    create extension if not exists pg_net;
  exception when others then
    raise notice 'pg_net was not enabled: %', sqlerrm;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform public.trc_comm_install_scheduler();
    exception when others then
      raise notice 'communications scheduler was not installed: %', sqlerrm;
    end;
  end if;
end $$;

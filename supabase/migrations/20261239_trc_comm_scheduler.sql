-- Schedule the dispatcher and reminder jobs only when Supabase scheduling
-- extensions are already installed. This migration does not enable them and
-- does not send messages by itself.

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
  select exists (select 1 from pg_extension where extname = 'pg_cron') into v_cron;
  select exists (select 1 from pg_extension where extname = 'pg_net') into v_net;
  if not v_cron then
    return jsonb_build_object(
      'installed', false,
      'reason', 'pg_cron is not installed. Enable it in the Supabase dashboard, set trc_comm_settings.worker_url, store vault secret trc_comm_worker_secret, then run public.trc_comm_install_scheduler().'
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

revoke all on function public.trc_comm_install_scheduler() from public, anon, authenticated;
grant execute on function public.trc_comm_install_scheduler() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform public.trc_comm_install_scheduler();
  end if;
end $$;

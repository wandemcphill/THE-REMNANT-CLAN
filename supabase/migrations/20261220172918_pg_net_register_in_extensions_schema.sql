-- Supabase's pg_net extension is non-relocatable. If it is registered in
-- public, re-create it under extensions (the extension's HTTP API remains in
-- the net schema). Preserve the TRC communications cron job around the swap.
-- On clean CI databases without pg_net, or projects already correctly placed,
-- this migration is a no-op.
do $$
declare
  v_extension_schema text;
  v_job_schedule text;
  v_job_command text;
  v_had_dispatch boolean := false;
  v_queue_count bigint := 0;
  v_response_count bigint := 0;
begin
  select e.extnamespace::regnamespace::text
    into v_extension_schema
  from pg_extension e
  where e.extname = 'pg_net';

  if v_extension_schema is null or v_extension_schema = 'extensions' then
    return;
  end if;

  -- Do not discard in-flight HTTP requests or retained responses.
  if to_regclass('net.http_request_queue') is not null then
    execute 'select count(*) from net.http_request_queue' into v_queue_count;
  end if;
  if to_regclass('net._http_response') is not null then
    execute 'select count(*) from net._http_response' into v_response_count;
  end if;
  if v_queue_count > 0 or v_response_count > 0 then
    raise exception 'pg_net contains % queued requests and % stored responses; drain/preserve them before relocating',
      v_queue_count, v_response_count;
  end if;

  -- Pause only the dispatcher job that directly calls the pg_net-backed worker.
  if to_regclass('cron.job') is not null then
    execute $q$
      select schedule, command
      from cron.job
      where jobname = 'trc-comm-dispatch'
      order by jobid desc
      limit 1
    $q$ into v_job_schedule, v_job_command;

    v_had_dispatch := v_job_schedule is not null;
    if v_had_dispatch then
      execute 'select cron.unschedule(''trc-comm-dispatch'')';
    end if;
  end if;

  execute 'drop extension pg_net';
  execute 'drop schema if exists net';
  execute 'create schema if not exists extensions';
  execute 'create extension pg_net with schema extensions';

  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise exception 'pg_net was recreated but net.http_post is missing';
  end if;

  if v_had_dispatch then
    execute 'select cron.schedule($1, $2, $3)'
      using 'trc-comm-dispatch', v_job_schedule, v_job_command;
  end if;
end;
$$;

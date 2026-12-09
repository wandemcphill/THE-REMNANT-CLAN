-- Let the pg_cron comms reminder job (runs as session_user postgres, no JWT)
-- pass the comms worker gate.
--
-- Live symptom: trc-comm-reminders (every 5 min) failed 288/288 runs in 24h with
-- "not authorised" raised from trc_comm_enqueue_due_reminders, because
-- private.trc_comm_worker_authorised() only accepted service_role, staff/admin,
-- platform/chief moderators, or a superuser session. The postgres role used by
-- pg_cron is not a superuser on Supabase, so no reminders were enqueued.
--
-- Fix: when there is no authenticated user, accept session_user = 'postgres'
-- (the pg_cron execution role). PostgREST connects as 'authenticator', so app
-- users and anon never reach this branch with session_user = 'postgres'.
-- Body is the live definition with exactly one added branch.

create or replace function private.trc_comm_worker_authorised()
returns boolean
language plpgsql
stable
set search_path to ''
as $function$
declare
  v_super boolean;
begin
  if (select auth.role()) = 'service_role' then
    return true;
  end if;
  if coalesce((select private.is_staff()), false) or coalesce((select private.is_admin()), false) then
    return true;
  end if;
  if exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role in ('mumcy_imisi', 'chief_moderator')
  ) then
    return true;
  end if;
  if (select auth.uid()) is null then
    -- pg_cron jobs run as the postgres role (not a superuser on Supabase).
    if session_user = 'postgres' then
      return true;
    end if;
    select rolsuper into v_super from pg_roles where rolname = session_user;
    return coalesce(v_super, false);
  end if;
  return false;
end;
$function$;

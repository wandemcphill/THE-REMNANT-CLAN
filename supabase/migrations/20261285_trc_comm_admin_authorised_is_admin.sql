-- Communications admin RPCs must match the Communications Hub UI gate
-- (`isClanAdmin` = Mumcy Imisi or Chief Moderator).
--
-- Before this change, private.trc_comm_authorised() aliased
-- private.trc_comm_worker_authorised(), which also returns true for ordinary
-- moderators (private.is_staff()). That meant a moderator could call
-- trc_comm_fanout / trc_comm_update_settings / cancel / retry via PostgREST even
-- though /admin/communications is hidden from them — including budget and
-- paid-channel fan-out controls.
--
-- Worker/cron paths keep using private.trc_comm_worker_authorised() (service_role,
-- staff for operational workers, postgres session for pg_cron). Trigger-driven
-- fanout still skips the human gate via pg_trigger_depth() > 0.

create or replace function private.trc_comm_authorised()
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    (select auth.role()) = 'service_role'
    or coalesce((select private.is_admin()), false);
$$;

revoke all on function private.trc_comm_authorised() from public, anon, authenticated;
grant execute on function private.trc_comm_authorised() to authenticated, service_role;

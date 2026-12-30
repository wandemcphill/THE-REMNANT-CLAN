-- Tighten anonymous writes so visitor sessions cannot forge successful registrations or logins.
alter table public.trc_auth_funnel_events
  drop constraint if exists trc_auth_funnel_events_flow_event_check;

alter table public.trc_auth_funnel_events
  add constraint trc_auth_funnel_events_flow_event_check
  check (
    (flow = 'site' and event_name = 'page_view')
    or (
      flow = 'signup'
      and event_name in (
        'page_view','form_started','attempted','failed',
        'succeeded','pending_verification','email_confirmed'
      )
    )
    or (
      flow = 'login'
      and event_name in ('page_view','form_started','attempted','failed','succeeded')
    )
  );

revoke insert on table public.trc_auth_funnel_events from public, anon, authenticated;
grant insert (
  session_id, flow, event_name, identifier_kind, error_code, user_id
) on table public.trc_auth_funnel_events to anon, authenticated;

drop policy if exists trc_auth_funnel_events_insert on public.trc_auth_funnel_events;
create policy trc_auth_funnel_events_insert
  on public.trc_auth_funnel_events
  for insert
  to anon, authenticated
  with check (
    (
      event_name in ('succeeded', 'email_confirmed')
      and user_id is not null
      and user_id = (select auth.uid())
    )
    or (
      event_name not in ('succeeded', 'email_confirmed')
      and user_id is null
    )
  );

create unique index if not exists trc_auth_funnel_site_once_per_day_idx
  on public.trc_auth_funnel_events (
    session_id,
    ((created_at at time zone 'Africa/Lagos')::date)
  )
  where flow = 'site' and event_name = 'page_view';

create unique index if not exists trc_auth_funnel_signup_success_once_idx
  on public.trc_auth_funnel_events (user_id)
  where flow = 'signup' and event_name = 'succeeded' and user_id is not null;

create unique index if not exists trc_auth_funnel_email_confirm_once_idx
  on public.trc_auth_funnel_events (user_id)
  where flow = 'signup' and event_name = 'email_confirmed' and user_id is not null;

create unique index if not exists trc_auth_funnel_login_success_per_session_idx
  on public.trc_auth_funnel_events (user_id, session_id)
  where flow = 'login' and event_name = 'succeeded' and user_id is not null;

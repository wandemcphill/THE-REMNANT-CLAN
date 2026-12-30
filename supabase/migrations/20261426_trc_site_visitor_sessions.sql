-- Extend the privacy-safe authentication funnel with site-wide visitor sessions.
-- Site events intentionally store no path, URL, IP address, user agent, or identity.
alter table public.trc_auth_funnel_events
  drop constraint if exists trc_auth_funnel_events_flow_check;

alter table public.trc_auth_funnel_events
  add constraint trc_auth_funnel_events_flow_check
  check (flow in ('site', 'signup', 'login'));

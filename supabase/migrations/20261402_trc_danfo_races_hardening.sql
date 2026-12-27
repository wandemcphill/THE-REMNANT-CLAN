-- Phase 2 Security Hardening for TRC Danfo Races
-- Locks down direct authenticated writes so ALL race state transitions, ownership,
-- start times, progress validation, disconnect guards & final rankings are strictly
-- server-authoritative via authenticated API routes using service_role.
-- Also adds optional live world position columns for read-only 3D spectator tracking.
-- Additive & reversible; zero changes to trc_coin wallets or career tables.

alter table public.trc_danfo_race_participants
  add column if not exists pos_x double precision,
  add column if not exists pos_y double precision,
  add column if not exists pos_z double precision,
  add column if not exists heading double precision;

-- Drop all direct authenticated write policies
drop policy if exists trc_danfo_races_insert_host on public.trc_danfo_races;
drop policy if exists trc_danfo_races_update_participant_or_host on public.trc_danfo_races;
drop policy if exists trc_danfo_races_delete_host on public.trc_danfo_races;

drop policy if exists trc_danfo_race_participants_insert on public.trc_danfo_race_participants;
drop policy if exists trc_danfo_race_participants_update on public.trc_danfo_race_participants;
drop policy if exists trc_danfo_race_participants_delete on public.trc_danfo_race_participants;

-- Enforce read-only SELECT for authenticated users; ALL mutations go through server service_role
revoke all on public.trc_danfo_races from public, anon, authenticated;
revoke all on public.trc_danfo_race_participants from public, anon, authenticated;

grant select on public.trc_danfo_races to authenticated;
grant select on public.trc_danfo_race_participants to authenticated;

grant all on public.trc_danfo_races to service_role;
grant all on public.trc_danfo_race_participants to service_role;

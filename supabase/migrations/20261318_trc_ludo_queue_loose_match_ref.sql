-- TRC Ludo 3D: queue tickets reference their match id informationally only.
-- The matchmaker claims a bucket atomically with a pre-generated match id and creates the match row
-- immediately afterwards, so the claim must not require that row to exist yet. Dropping the FK removes
-- the need for placeholder match rows; a ticket pointing at a never-created match is repaired by the app.
--
-- Rollback: alter table public.trc_ludo_queue_tickets
--   add constraint trc_ludo_queue_tickets_match_id_fkey foreign key (match_id)
--   references public.trc_ludo_matches(id) on delete set null;  -- only valid while no orphan ids exist
--   drop function if exists public.trc_ludo_bump_tournament_stats(uuid, boolean);

alter table public.trc_ludo_queue_tickets drop constraint if exists trc_ludo_queue_tickets_match_id_fkey;

-- Tournament participation counters (the match-level counters already live in trc_ludo_bump_stats).
create or replace function public.trc_ludo_bump_tournament_stats(p_user uuid, p_won boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  insert into public.trc_ludo_player_stats as s (user_id, tournaments_played, tournaments_won)
  values (p_user, 1, case when p_won then 1 else 0 end)
  on conflict (user_id) do update set
    tournaments_played = s.tournaments_played + 1,
    tournaments_won = s.tournaments_won + case when p_won then 1 else 0 end,
    updated_at = now();
end;
$$;
revoke all on function public.trc_ludo_bump_tournament_stats(uuid, boolean) from public, anon, authenticated;
grant execute on function public.trc_ludo_bump_tournament_stats(uuid, boolean) to service_role;

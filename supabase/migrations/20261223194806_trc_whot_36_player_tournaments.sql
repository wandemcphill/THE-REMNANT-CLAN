-- Raise WHOT tournament capacity to 36 while preserving existing tournament data.
alter table public.trc_whot_tournaments
  drop constraint if exists trc_whot_tournaments_size_check,
  drop constraint if exists trc_whot_tournaments_min_players_check,
  drop constraint if exists trc_whot_tournaments_check;
alter table public.trc_whot_tournaments
  add constraint trc_whot_tournaments_size_check check (size between 4 and 36),
  add constraint trc_whot_tournaments_min_players_check check (min_players between 4 and 36),
  add constraint trc_whot_tournaments_min_le_size_check check (min_players <= size);

alter table public.trc_whot_tournament_entries
  drop constraint if exists trc_whot_tournament_entries_slot_check;
alter table public.trc_whot_tournament_entries
  add constraint trc_whot_tournament_entries_slot_check check (slot between 1 and 36);


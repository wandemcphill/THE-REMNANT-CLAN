-- Configurable Ludo tournament heats and verified multi-qualifier advancement.
-- Additive only: existing tournaments retain the previous four-player / winner-only defaults.

alter table public.trc_ludo_tournaments
  add column if not exists progression_version smallint not null default 0,
  add column if not exists table_size smallint not null default 4,
  add column if not exists qualifiers_per_table smallint not null default 1,
  add column if not exists final_table_size smallint not null default 2;

alter table public.trc_ludo_tournaments
  drop constraint if exists trc_ludo_tournaments_progression_version_check,
  add constraint trc_ludo_tournaments_progression_version_check check (progression_version in (0, 1));

alter table public.trc_ludo_tournaments
  drop constraint if exists trc_ludo_tournaments_table_size_check,
  drop constraint if exists trc_ludo_tournaments_qualifiers_per_table_check,
  drop constraint if exists trc_ludo_tournaments_final_table_size_check,
  drop constraint if exists trc_ludo_tournaments_qualifier_lt_table_size_check;

-- Keep the historic final sizes so tournaments already in registration/live state
-- continue to use their existing bracket shape after this release.
update public.trc_ludo_tournaments
set final_table_size = case
  when size = 16 then 4
  when size = 36 then 3
  else 2
end;
alter table public.trc_ludo_tournaments
  add constraint trc_ludo_tournaments_table_size_check
    check (table_size between 2 and 4),
  add constraint trc_ludo_tournaments_qualifiers_per_table_check
    check (qualifiers_per_table >= 1),
  add constraint trc_ludo_tournaments_final_table_size_check
    check (final_table_size between 2 and 4),
  add constraint trc_ludo_tournaments_qualifier_lt_table_size_check
    check (qualifiers_per_table < table_size);

alter table public.trc_ludo_tournament_tables
  add column if not exists qualifier_user_ids uuid[] not null default '{}';

-- Preserve completed heats from tournaments created before qualifier lists existed.
update public.trc_ludo_tournament_tables
set qualifier_user_ids = array[winner_user_id]
where winner_user_id is not null
  and cardinality(qualifier_user_ids) = 0;
-- A size-one row represents an automatic bye after an odd-numbered advancement round.
alter table public.trc_ludo_tournament_tables
  drop constraint if exists trc_ludo_tournament_tables_seats_expected_check;

alter table public.trc_ludo_tournament_tables
  add constraint trc_ludo_tournament_tables_seats_expected_check
    check (seats_expected between 1 and 4);

-- Preserve the invariant that a table cannot record more qualifiers than it has entrants.
alter table public.trc_ludo_tournament_tables
  drop constraint if exists trc_ludo_tournament_tables_qualifier_count_check,
  drop constraint if exists trc_ludo_tournament_tables_qualifier_membership_check;

alter table public.trc_ludo_tournament_tables
  add constraint trc_ludo_tournament_tables_qualifier_count_check
    check (cardinality(qualifier_user_ids) <= cardinality(player_ids)),
  add constraint trc_ludo_tournament_tables_qualifier_membership_check
    check (qualifier_user_ids <@ player_ids);

-- The original entry-slot check capped brackets at 32; the existing 36-player
-- rollout expanded tournament size but also needs the registration slot range.
alter table public.trc_ludo_tournament_entries
  drop constraint if exists trc_ludo_tournament_entries_slot_check;

alter table public.trc_ludo_tournament_entries
  add constraint trc_ludo_tournament_entries_slot_check
    check (slot between 1 and 36);


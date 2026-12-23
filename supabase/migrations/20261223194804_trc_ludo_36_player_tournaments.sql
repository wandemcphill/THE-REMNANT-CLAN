-- Add 36-player Ludo tournaments without editing an already-released migration.
alter table public.trc_ludo_settings
  alter column tournament_fee_trc set default '{"8": 50, "16": 90, "32": 160, "36": 0}'::jsonb,
  alter column tournament_sizes set default '{8,16,32,36}';

update public.trc_ludo_settings
set tournament_sizes = array(select distinct unnest(tournament_sizes || array[36]) order by 1),
    tournament_fee_trc = tournament_fee_trc || '{"36": 0}'::jsonb
where id = 1;

alter table public.trc_ludo_tournaments
  drop constraint if exists trc_ludo_tournaments_size_check;
alter table public.trc_ludo_tournaments
  add constraint trc_ludo_tournaments_size_check check (size in (8, 16, 32, 36));


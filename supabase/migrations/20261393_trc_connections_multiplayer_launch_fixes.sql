-- Connections Chat Play must accept the current activity catalogue rather than the legacy Arena-only set.
-- Native room routes are stored separately because arena_match_id is an FK to trc_arena_matches.
alter table public.trc_challenges
  drop constraint if exists trc_challenges_game_type_check;

alter table public.trc_challenges
  add constraint trc_challenges_game_type_check
  check (
    game_type in (
      'chase', 'quiz_arena', 'box_battle', 'penalty_clash', 'dice_race',
      'drop_zone', 'roll_and_drop', 'quiz_game_show', 'quiz_show', 'scrabble',
      'checkers', 'whot', 'ludo', 'property_tycoon', 'boxing'
    )
    or game_type like 'trc_quiz_arena:%'
    or game_type like 'quiz_pack:%'
  );

alter table public.trc_challenges
  add column if not exists activity_redirect_to text;

alter table public.trc_challenges
  drop constraint if exists trc_challenges_activity_redirect_internal_chk;

alter table public.trc_challenges
  add constraint trc_challenges_activity_redirect_internal_chk
  check (
    activity_redirect_to is null
    or (left(activity_redirect_to, 1) = '/' and left(activity_redirect_to, 2) <> '//')
  );
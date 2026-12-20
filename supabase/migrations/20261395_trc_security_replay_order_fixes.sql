-- Re-apply production security and Connections compatibility changes after
-- the historical feature migrations have created their target objects.
-- The timestamped production migrations are intentionally replay-safe when
-- run before these objects exist; this tail migration makes a clean replay
-- converge to the same final schema and privilege state as production.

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

-- These functions are now guaranteed to exist because all of their owning
-- feature migrations precede this file. Keep triggers operational; remove only
-- unnecessary direct RPC grants from their trigger handlers.
revoke execute on function public.connections_on_block()
  from public, anon, authenticated;
revoke execute on function public.enforce_cashout_amounts()
  from public, anon, authenticated;
revoke execute on function public.trc_ajo_settings_audit_fn()
  from public, anon, authenticated;
revoke execute on function public.trc_ludo_settings_audit_fn()
  from public, anon, authenticated;
revoke execute on function public.trc_whot_settings_audit_fn()
  from public, anon, authenticated;

-- All three JAPA guard functions are created by the JAPA authority migrations.
alter function public.japa_characters_protect_authoritative_keys()
  set search_path = '';
alter function public.japa_players_age_guard()
  set search_path = '';
alter function public.japa_players_sanction_guard()
  set search_path = '';

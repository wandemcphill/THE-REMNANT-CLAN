-- Replay-safe production reapplication. On the live project all targets exist,
-- so this enforces the final state; on a clean chronological replay this early
-- timestamped copy safely skips objects that are created by later feature migrations.
do $$
begin
  if to_regclass('public.trc_challenges') is not null then
    execute 'alter table public.trc_challenges drop constraint if exists trc_challenges_game_type_check';
    execute $ddl$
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
      )
    $ddl$;
    execute 'alter table public.trc_challenges add column if not exists activity_redirect_to text';
    execute 'alter table public.trc_challenges drop constraint if exists trc_challenges_activity_redirect_internal_chk';
    execute $ddl$
      alter table public.trc_challenges
      add constraint trc_challenges_activity_redirect_internal_chk
      check (
        activity_redirect_to is null
        or (left(activity_redirect_to, 1) = '/' and left(activity_redirect_to, 2) <> '//')
      )
    $ddl$;
  end if;

  if to_regprocedure('public.connections_on_block()') is not null then
    execute 'revoke execute on function public.connections_on_block() from public, anon, authenticated';
  end if;
  if to_regprocedure('public.enforce_cashout_amounts()') is not null then
    execute 'revoke execute on function public.enforce_cashout_amounts() from public, anon, authenticated';
  end if;
  if to_regprocedure('public.trc_ajo_settings_audit_fn()') is not null then
    execute 'revoke execute on function public.trc_ajo_settings_audit_fn() from public, anon, authenticated';
  end if;
  if to_regprocedure('public.trc_ludo_settings_audit_fn()') is not null then
    execute 'revoke execute on function public.trc_ludo_settings_audit_fn() from public, anon, authenticated';
  end if;
  if to_regprocedure('public.trc_whot_settings_audit_fn()') is not null then
    execute 'revoke execute on function public.trc_whot_settings_audit_fn() from public, anon, authenticated';
  end if;

  if to_regprocedure('public.japa_characters_protect_authoritative_keys()') is not null then
    execute 'alter function public.japa_characters_protect_authoritative_keys() set search_path = ''''';
  end if;
  if to_regprocedure('public.japa_players_age_guard()') is not null then
    execute 'alter function public.japa_players_age_guard() set search_path = ''''';
  end if;
  if to_regprocedure('public.japa_players_sanction_guard()') is not null then
    execute 'alter function public.japa_players_sanction_guard() set search_path = ''''';
  end if;
end;
$$;

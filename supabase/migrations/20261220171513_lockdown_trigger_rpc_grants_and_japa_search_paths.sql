-- These production security changes predate some of their target
-- functions in the historical migration order. The final 20261395 migration
-- reapplies all of them after the base schema has been created.
do $$
begin
  if to_regprocedure('public.connections_on_block()') is not null then
    revoke execute on function public.connections_on_block()
      from public, anon, authenticated;
  end if;
  if to_regprocedure('public.enforce_cashout_amounts()') is not null then
    revoke execute on function public.enforce_cashout_amounts()
      from public, anon, authenticated;
  end if;
  if to_regprocedure('public.trc_ajo_settings_audit_fn()') is not null then
    revoke execute on function public.trc_ajo_settings_audit_fn()
      from public, anon, authenticated;
  end if;
  if to_regprocedure('public.japa_characters_protect_authoritative_keys()') is not null then
    alter function public.japa_characters_protect_authoritative_keys()
      set search_path = '';
  end if;
  if to_regprocedure('public.japa_players_age_guard()') is not null then
    alter function public.japa_players_age_guard()
      set search_path = '';
  end if;
  if to_regprocedure('public.japa_players_sanction_guard()') is not null then
    alter function public.japa_players_sanction_guard()
      set search_path = '';
  end if;
end;
$$;

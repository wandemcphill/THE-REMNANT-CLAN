-- These production security changes precede the historical Ludo and
-- WHOT migrations in a clean replay. The final 20261395 migration reapplies
-- the grants after both trigger functions exist.
do $$
begin
  if to_regprocedure('public.trc_ludo_settings_audit_fn()') is not null then
    revoke execute on function public.trc_ludo_settings_audit_fn()
      from public, anon, authenticated;
  end if;
  if to_regprocedure('public.trc_whot_settings_audit_fn()') is not null then
    revoke execute on function public.trc_whot_settings_audit_fn()
      from public, anon, authenticated;
  end if;
end;
$$;

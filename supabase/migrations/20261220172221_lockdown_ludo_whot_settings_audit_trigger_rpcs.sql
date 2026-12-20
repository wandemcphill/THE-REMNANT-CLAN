-- These SECURITY DEFINER routines are trigger handlers, not user RPCs.
-- Keep their triggers attached while removing unnecessary API EXECUTE grants.
revoke execute on function public.trc_ludo_settings_audit_fn()
  from public, anon, authenticated;
revoke execute on function public.trc_whot_settings_audit_fn()
  from public, anon, authenticated;

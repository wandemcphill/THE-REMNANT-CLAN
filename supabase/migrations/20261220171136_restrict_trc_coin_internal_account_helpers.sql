-- Account initialisation helpers are internal implementation details.
-- Every database caller is a SECURITY DEFINER parent routine, which runs
-- as the function owner and retains execution after these client-role revokes.
revoke execute on function public.trc_coin_ensure_member_classifications(uuid)
  from public, anon, authenticated;
grant execute on function public.trc_coin_ensure_member_classifications(uuid)
  to service_role;

revoke execute on function public.trc_coin_ensure_company_accounts(uuid)
  from public, anon, authenticated;
grant execute on function public.trc_coin_ensure_company_accounts(uuid)
  to service_role;

revoke execute on function public.trc_coin_ensure_user_accounts(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.trc_coin_ensure_user_accounts(uuid, boolean)
  to service_role;

-- Finding F1 (docs/security/FINANCE_ADMIN_REVIEW_2026-12-09.md):
-- public.sweep_expired_coin_subscriptions() is SECURITY DEFINER and was
-- executable by anon. Anonymous callers can trigger a global subscription
-- sweep, which is a state change that belongs to the scheduler.
--
-- Safety checks (2026-12-09):
--   * Scheduled sweep runs via pg_cron as the owner (20261130 and 20261201),
--     so revoking client execute does not affect it.
--   * src/app/dashboard/page.tsx calls the sweep only after
--     supabase.auth.getUser() succeeds and redirects anonymous visitors to
--     /auth before reaching the call. No anon caller remains.
--   * authenticated execute is kept so the existing dashboard call still works.

revoke execute on function public.sweep_expired_coin_subscriptions() from anon;
revoke execute on function public.sweep_expired_coin_subscriptions() from public;
grant execute on function public.sweep_expired_coin_subscriptions() to authenticated, service_role;

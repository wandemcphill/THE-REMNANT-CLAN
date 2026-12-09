-- Least-privilege hardening for finance ledger and RPC-owned tables.
--
-- Why: anon/authenticated held INSERT/UPDATE/DELETE/TRUNCATE on many finance
-- tables. RLS is the only barrier for row writes, and TRUNCATE bypasses RLS.
--
-- Safety checks performed before writing this migration (2026-12-09):
--   * src/ contains no direct client insert/update/upsert/delete against any
--     table revoked below. Client writes that remain (coin_listings,
--     coin_listing_contacts, coin_trade_pings, coin_cashout_requests,
--     coin_subscription_settings, cashout_settings, trc_share_events,
--     trc_notifications, profiles, etc.) are NOT touched here.
--   * Every function on the live database that writes these tables is
--     SECURITY DEFINER (runs as the table owner), so revoking client grants
--     does not affect them. No SECURITY INVOKER writer exists.
--   * The coin ledger keeps its append-only triggers (no_update / no_delete).
--   * SELECT is not changed. RLS on read paths is unchanged.

-- 1. TRUNCATE bypasses RLS. No application path uses it. PostgREST does not expose it.
revoke truncate on all tables in schema public from anon, authenticated;

-- Future tables created by the migration role should not inherit TRUNCATE.
alter default privileges in schema public revoke truncate on tables from anon, authenticated;

-- 2. Ledger, settlement, raffle, and trader tables: remove direct write grants.
--    Writes go through SECURITY DEFINER RPCs and service_role only.
revoke insert, update, delete on table
  public.trc_coin_entries,
  public.trc_coin_transactions,
  public.trc_coin_accounts,
  public.trc_coin_balance_projections,
  public.trc_coin_opening_inventory,
  public.trc_company_treasury_events,
  public.trc_coin_audit_events,
  public.trc_coin_treasury_pending_approvals,
  public.trc_p2p_orders,
  public.trc_p2p_disputes,
  public.trc_p2p_ratings,
  public.trc_raffle_draws,
  public.trc_raffle_purchases,
  public.trc_raffle_results,
  public.trc_raffle_sponsor_permissions,
  public.trc_raffle_sponsorships,
  public.trc_raffle_tickets,
  public.trc_raffle_ticket_snapshots,
  public.trc_raffle_draw_instances,
  public.trc_trader_offers,
  public.trc_trader_offer_rate_audit,
  public.trc_promotional_campaign_receipts,
  public.trc_daily_promotional_claims,
  public.trc_gifts,
  public.trc_gift_programmes,
  public.coin_trader_payments,
  public.coin_trader_subscriptions
  from anon, authenticated;

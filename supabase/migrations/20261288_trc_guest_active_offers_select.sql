-- FUND-02: guests must be able to browse active P2P offers on /marketplace/buy.
-- Prior policy was authenticated-only, so anon SSR returned an empty book while
-- the UI still said "Browse freely".
--
-- AUTH-01 (auth.users → profiles trigger) is intentionally NOT in this migration:
-- attaching it breaks disposable harness makeUser() bootstrap (profile insert
-- fires mandatory platform-follow before mumcy_imisi exists). Tracked as residual.

grant select on table public.trc_trader_offers to anon, authenticated;

drop policy if exists trc_offers_select on public.trc_trader_offers;
create policy trc_offers_select on public.trc_trader_offers
  for select to anon, authenticated
  using (
    status = 'active'
    or (auth.uid() is not null and trader_user_id = auth.uid())
    or private.is_platform_owner()
  );

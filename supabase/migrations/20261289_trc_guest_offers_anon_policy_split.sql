-- FUND-02 follow-up: 20261288 granted anon SELECT but kept a single policy whose
-- USING clause OR'd private.is_platform_owner(). Anon cannot EXECUTE that helper,
-- so SET ROLE anon SELECT failed with "permission denied for function is_platform_owner"
-- even for active rows. Split policies so guests never evaluate owner helpers.

drop policy if exists trc_offers_select on public.trc_trader_offers;
drop policy if exists trc_offers_select_anon on public.trc_trader_offers;
drop policy if exists trc_offers_select_authenticated on public.trc_trader_offers;

create policy trc_offers_select_anon on public.trc_trader_offers
  for select to anon
  using (status = 'active');

create policy trc_offers_select_authenticated on public.trc_trader_offers
  for select to authenticated
  using (
    status = 'active'
    or trader_user_id = (select auth.uid())
    or (select private.is_platform_owner())
  );

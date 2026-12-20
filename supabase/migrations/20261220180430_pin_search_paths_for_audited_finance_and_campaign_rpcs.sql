-- These audited SECURITY DEFINER RPCs schema-qualify their application
-- relations and helpers. An empty search_path removes public-schema shadowing
-- without changing their existing authorization logic or API signatures.
alter function public.trc_ad_inquiry_set_status(uuid, text)
  set search_path = '';
alter function public.trc_ad_revenue_settlement_draft(jsonb)
  set search_path = '';
alter function public.trc_raffle_freeze_fee(uuid)
  set search_path = '';
alter function public.trc_claim_daily_promotional()
  set search_path = '';
alter function public.trc_coin_convert_prize_to_ordinary(numeric, text)
  set search_path = '';
alter function public.trc_coin_wallet_summary(uuid)
  set search_path = '';
alter function public.trc_company_treasury_balance(uuid)
  set search_path = '';
alter function public.trc_daily_claim_status()
  set search_path = '';
alter function public.trc_campaign_public_view(uuid)
  set search_path = '';
alter function public.trc_campaign_list_submissions(uuid, text)
  set search_path = '';
alter function public.trc_campaign_review_submission(jsonb)
  set search_path = '';
alter function public.trc_box_feature_entry(uuid, text, uuid)
  set search_path = '';
alter function public.trc_box_set_entry_status(uuid, text)
  set search_path = '';
alter function public.trc_box_submit_entry(uuid, jsonb)
  set search_path = '';

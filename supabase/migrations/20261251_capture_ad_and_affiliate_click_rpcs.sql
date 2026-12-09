-- Capture two RPCs that already exist in the live database but had no migration in this repo.
--
-- Found during the PRD acceptance audit (docs/design/PRD_ACCEPTANCE_AUDIT_2026-12-09.md). The app
-- calls both (src/components/ads/DynamicAdStage.tsx, SponsoredBannerCard.tsx,
-- src/components/affiliates/AffiliateDetailClient.tsx). A fresh database built from this repo would
-- be missing them, so ad impression and click tracking and affiliate click tracking would fail silently.
--
-- The bodies below are the live definitions, copied unchanged. This migration changes no behaviour.
--
-- Known issue, not fixed here: both functions are SECURITY DEFINER, executable by anon, and have no
-- per-target rate limit. Anonymous callers can inflate their counters without limit. Whether and how to
-- cap them is an owner decision (see the audit doc). Changing the bodies belongs in a later migration.

create or replace function public.track_ad_interaction(p_campaign_id uuid, p_event_type text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_event_type = 'click' then
    update public.ad_campaigns set clicks_count = clicks_count + 1 where id = p_campaign_id;
  elsif p_event_type = 'impression' then
    update public.ad_campaigns set impressions_count = impressions_count + 1 where id = p_campaign_id;
  end if;
end;
$function$;

create or replace function public.track_affiliate_click(p_affiliate_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.affiliate_communities set tiktok_clicks = tiktok_clicks + 1 where id = p_affiliate_id;
end;
$function$;

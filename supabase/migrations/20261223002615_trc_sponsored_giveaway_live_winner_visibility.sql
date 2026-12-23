-- Previously-paid sponsored giveaway winners must remain visible while a
-- campaign is open or drawing. The public winner view continues to expose only
-- paid winners and does not reveal pending verification or private ledger data.
create or replace view public.trc_sponsored_giveaway_public_winners as
select
  w.id,
  w.giveaway_id,
  w.winner_trc_id,
  w.winner_number,
  w.prize_amount,
  w.selected_at,
  w.payout_status,
  w.winner_username,
  w.winner_display_name,
  g.slug as giveaway_slug,
  g.title as giveaway_title,
  case
    when g.is_anonymous then 'Anonymous Sponsor'::text
    else g.sponsor_name
  end as sponsor_display_name
from public.trc_sponsored_giveaway_winners w
join public.trc_sponsored_giveaways g on g.id = w.giveaway_id
where w.payout_status = 'paid'
  and g.status in ('open', 'drawing', 'completed');

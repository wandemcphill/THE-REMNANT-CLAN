-- Public and sponsor-facing giveaway views display unspent prize value and
-- remaining winner slots. The base table retains the original values used by
-- the scheduled draw worker, cancellation/refund logic, and ledger accounting.
create or replace view public.trc_sponsored_giveaway_public as
select
  g.id,
  g.slug,
  g.title,
  g.description,
  case when g.is_anonymous then 'Anonymous Sponsor'::text else g.sponsor_name end as sponsor_name,
  case when g.is_anonymous then null::text else g.sponsor_image_url end as sponsor_image_url,
  greatest(
    g.prize_pool - coalesce((
      select sum(w.prize_amount)
      from public.trc_sponsored_giveaway_winners w
      where w.giveaway_id = g.id
    ), 0),
    0
  )::numeric(24,4) as prize_pool,
  greatest(
    g.winner_count - coalesce((
      select count(*)::integer
      from public.trc_sponsored_giveaway_winners w
      where w.giveaway_id = g.id
    ), 0),
    0
  )::smallint as winner_count,
  g.prize_per_winner,
  g.status,
  g.draw_at,
  g.entries_count,
  g.created_at,
  g.sponsor_url,
  g.sponsor_message,
  g.is_anonymous,
  g.follow_required,
  g.draw_started_at,
  g.draw_completed_at,
  g.draw_refunded_amount,
  g.draw_result_note
from public.trc_sponsored_giveaways g
where g.status = any (array['open'::text,'paused'::text,'drawing'::text,'completed'::text]);

create or replace view public.trc_sponsored_giveaway_owner as
select
  g.id,
  g.slug,
  g.title,
  g.description,
  g.sponsor_name,
  g.sponsor_user_id,
  g.sponsor_image_url,
  greatest(
    g.prize_pool - coalesce((
      select sum(w.prize_amount)
      from public.trc_sponsored_giveaway_winners w
      where w.giveaway_id = g.id
    ), 0),
    0
  )::numeric(24,4) as prize_pool,
  greatest(
    g.winner_count - coalesce((
      select count(*)::integer
      from public.trc_sponsored_giveaway_winners w
      where w.giveaway_id = g.id
    ), 0),
    0
  )::smallint as winner_count,
  g.prize_per_winner,
  g.funding_source,
  g.funding_reference,
  g.funding_transaction_id,
  g.status,
  g.draw_at,
  g.created_by,
  g.created_at,
  g.updated_at,
  g.entries_count,
  g.sponsor_url,
  g.sponsor_message,
  g.is_anonymous,
  g.follow_required
from public.trc_sponsored_giveaways g
where g.sponsor_user_id = auth.uid() or (select private.is_admin());
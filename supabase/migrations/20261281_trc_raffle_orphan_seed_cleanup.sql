-- Idempotent cleanup for incomplete raffle draws (the 20261205 weekday seed shape:
-- status scheduled/open with null draw_at and/or sales_close_at).
-- 20261207 already cancelled ticket-less orphans once; this migration re-asserts
-- that cleanup for any drifted rows and locks the invariant going forward.
-- Numbered 20261281 because 20261280 is reserved by the wallet ledger integrity PR.
-- Does not touch draws that have tickets or purchases.

update public.trc_raffle_draws d
set status = 'cancelled_refunded'
where (d.sales_close_at is null or d.draw_at is null)
  and d.status in ('scheduled', 'open')
  and not exists (select 1 from public.trc_raffle_tickets t where t.draw_id = d.id)
  and not exists (
    select 1
    from public.trc_raffle_purchases p
    where p.draw_id = d.id
  );

-- Refuse new incomplete open/scheduled rows (generator always sets both timestamps).
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trc_raffle_draws_schedule_required_when_active'
  ) then
    alter table public.trc_raffle_draws
      add constraint trc_raffle_draws_schedule_required_when_active
      check (
        status not in ('scheduled', 'open')
        or (draw_at is not null and sales_close_at is not null)
      );
  end if;
end
$$;

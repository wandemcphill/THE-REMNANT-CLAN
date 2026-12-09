-- Fix: winners could not read (or redeem) their assigned recharge PIN.
--
-- Cause: migration 20261202 created `recharge_pins_restrict_write` as
-- RESTRICTIVE FOR ALL. In Postgres, FOR ALL includes SELECT, so the write
-- rule (staff/host only) was AND-ed with the SELECT policies and blocked
-- winners even though `recharge_pins_restrict_select` and the permissive
-- select policies correctly allow `winner_user_id = auth.uid()`.
--
-- Fix: drop the FOR ALL write restrictor and replace it with insert/update/
-- delete policies. UPDATE also allows the assigned winner so they can mark
-- redemption (`is_redeemed`) without staff intervention.

drop policy if exists recharge_pins_restrict_write on public.recharge_pins;

drop policy if exists recharge_pins_restrict_insert on public.recharge_pins;
create policy recharge_pins_restrict_insert
  on public.recharge_pins
  as restrictive
  for insert
  to authenticated
  with check (
    (select private.is_staff())
    or exists (
      select 1
      from public.giveaways g
      where g.id = giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

drop policy if exists recharge_pins_restrict_update on public.recharge_pins;
create policy recharge_pins_restrict_update
  on public.recharge_pins
  as restrictive
  for update
  to authenticated
  using (
    (select private.is_staff())
    or winner_user_id = (select auth.uid())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  )
  with check (
    (select private.is_staff())
    or winner_user_id = (select auth.uid())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

drop policy if exists recharge_pins_restrict_delete on public.recharge_pins;
create policy recharge_pins_restrict_delete
  on public.recharge_pins
  as restrictive
  for delete
  to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

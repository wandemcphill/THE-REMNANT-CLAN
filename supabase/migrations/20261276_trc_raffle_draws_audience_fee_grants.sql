-- Restore authenticated read of the raffle draw columns that the member raffle page and the admin finance
-- desk select. 20261207 granted column-level SELECT to authenticated, but audience_scope (20261265),
-- platform_fee_bps and fee_frozen_at were added later with no grant. Any select that names one of them fails
-- with "permission denied for table trc_raffle_draws" for every signed-in user.
--
-- Only the three missing columns are granted here. Seed and internal fields are not changed by this migration.
-- The table is owned by supabase_admin; a grant issued by a non-owner role is skipped with a warning, so the
-- verification block below fails the migration if the grant did not take effect.

grant select (audience_scope, platform_fee_bps, fee_frozen_at) on table public.trc_raffle_draws to authenticated;

do $$
declare
  c text;
begin
  foreach c in array array['audience_scope', 'platform_fee_bps', 'fee_frozen_at'] loop
    if not has_column_privilege('authenticated', 'public.trc_raffle_draws', c, 'SELECT') then
      raise exception 'raffle draw column grant did not apply to authenticated: %', c;
    end if;
  end loop;
end
$$;

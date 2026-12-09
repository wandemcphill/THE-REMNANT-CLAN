-- Attach objects that production has but no migration creates.
--
-- Migrations 20261130 and 20261202 define private.guard_profile_privileged_fields() and
-- private.enforce_dm_thread_roles(), but nothing attaches them as triggers. Production has
-- both triggers (found by a catalog comparison on 2026-12-09). A database built from the
-- migrations alone would run without the profile privileged-field guard and the DM role
-- check. Production also has one check constraint that no migration creates.
--
-- On production every block below is a no-op: each one checks first and only creates the
-- object when it is missing.

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'guard_profiles_before_update'
      and tgrelid = 'public.profiles'::regclass
      and not tgisinternal
  ) then
    create trigger guard_profiles_before_update
      before update on public.profiles
      for each row execute function private.guard_profile_privileged_fields();
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_enforce_dm_roles'
      and tgrelid = 'public.dm_threads'::regclass
      and not tgisinternal
  ) then
    create trigger trg_enforce_dm_roles
      before insert or update on public.dm_threads
      for each row execute function private.enforce_dm_thread_roles();
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'trc_campaign_review_events_type_chk'
      and conrelid = 'public.trc_campaign_review_events'::regclass
  ) then
    alter table public.trc_campaign_review_events
      add constraint trc_campaign_review_events_type_chk
      check (event_type = any (array['approve'::text, 'reject'::text, 'resubmit'::text, 'note'::text]));
  end if;
end $$;

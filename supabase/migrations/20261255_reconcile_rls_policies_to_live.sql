-- Reconcile public.coin_trade_pings and public.post_media RLS policies with the live database.
--
-- Background: 20261201_pgcron_affiliate_sync_and_rls_hardening.sql created two restrictive policies
-- (coin_trade_pings_insert_require_subscription, post_media_insert_require_post_rights) and rewrote
-- post_media_insert. Live never had the two restrictive policies: the same gates are enforced there by
-- coin_trade_pings_insert / coin_trade_pings_insert_own (subscription check) and by post_media_insert /
-- post_media_insert_controlled (can_post() and author-or-admin). A fresh database built from the
-- migrations therefore enforced a different set of rules than production.
--
-- This migration makes the migrated policy set match live:
--   * drops the two repo-only restrictive policies (no-op on live, where they do not exist);
--   * restates post_media_insert to the live expression (no-op on live);
--   * creates post_media_insert_controlled, which exists live but was never in a migration (guarded; no-op on live).
-- It does not change any grant, RLS enable flag or function body.
--
-- It also makes giveaway_entries_giveaway_id_user_id_key a UNIQUE constraint, as it is on live.
-- 20261241 creates it as a plain unique index; promoting that index keeps the same enforcement and name.
-- This is a no-op on live.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.giveaway_entries'::regclass
      and conname = 'giveaway_entries_giveaway_id_user_id_key'
  ) then
    alter table public.giveaway_entries
      add constraint giveaway_entries_giveaway_id_user_id_key
      unique using index giveaway_entries_giveaway_id_user_id_key;
  end if;
end $$;

drop policy if exists coin_trade_pings_insert_require_subscription on public.coin_trade_pings;
drop policy if exists post_media_insert_require_post_rights on public.post_media;

do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'post_media' and policyname = 'post_media_insert'
  ) then
    alter policy post_media_insert on public.post_media
      with check (
        (select private.can_post())
        and exists (
          select 1
          from public.posts p
          where p.id = post_media.post_id
            and (
              p.author_id = (select auth.uid())
              or (select private.is_admin())
            )
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'post_media' and policyname = 'post_media_insert_controlled'
  ) then
    create policy post_media_insert_controlled on public.post_media
      as permissive for insert to authenticated
      with check (
        (select private.can_post())
        and exists (
          select 1
          from public.posts p
          where p.id = post_media.post_id
            and (
              p.author_id = (select auth.uid())
              or (select private.is_admin())
            )
        )
      );
  end if;
end $$;

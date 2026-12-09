-- Reconcile public.post_media and public.coin_trade_pings insert policies with the most restrictive combination
-- of the repo (20261201) and live.
--
-- Findings:
--   * Live has no coin_trade_pings_insert_require_subscription or post_media_insert_require_post_rights. The
--     subscription gate is enforced on live by coin_trade_pings_insert / coin_trade_pings_insert_own, so the
--     repo-only restrictive policy is redundant and is dropped.
--   * Live post_media_insert and post_media_insert_controlled are both permissive with the expression
--     "can_post() AND (author OR admin)". Because permissive policies are OR-ed, that is the effective rule on live,
--     and it lets an author with global can_post() attach media to an affiliate post after losing affiliate staff
--     status. The repo's 20261201 rule required private.is_affiliate_staff() for affiliate posts. Live has no such check.
--
-- The combined rule used here is the intersection of both (it never allows anything either side forbids):
--   can_post() AND (admin OR (author AND (no affiliate OR is_affiliate_staff(affiliate))))
-- Effect on live: only authors who are no longer affiliate staff lose the ability to attach media to affiliate
-- posts. Admins and affiliate staff keep the same behaviour as today (both still require can_post()).
--
-- Also: giveaway_entries_giveaway_id_user_id_key is promoted from a unique index to a UNIQUE constraint with the same
-- name, which matches live. Grants, RLS enable flags and function bodies are unchanged.

drop policy if exists coin_trade_pings_insert_require_subscription on public.coin_trade_pings;
drop policy if exists post_media_insert_require_post_rights on public.post_media;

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
              (select private.is_admin())
              or (
                p.author_id = (select auth.uid())
                and (
                  p.affiliate_id is null
                  or (select private.is_affiliate_staff(p.affiliate_id))
                )
              )
            )
        )
      );
  end if;

  -- Live has this permissive policy with no migration defining it. Create it when missing (fresh databases),
  -- and tighten it to the same expression when present (live).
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
              (select private.is_admin())
              or (
                p.author_id = (select auth.uid())
                and (
                  p.affiliate_id is null
                  or (select private.is_affiliate_staff(p.affiliate_id))
                )
              )
            )
        )
      );
  else
    alter policy post_media_insert_controlled on public.post_media
      with check (
        (select private.can_post())
        and exists (
          select 1
          from public.posts p
          where p.id = post_media.post_id
            and (
              (select private.is_admin())
              or (
                p.author_id = (select auth.uid())
                and (
                  p.affiliate_id is null
                  or (select private.is_affiliate_staff(p.affiliate_id))
                )
              )
            )
        )
      );
  end if;
end $$;

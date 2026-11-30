-- =============================================================================
-- 20261201: 24/7 pg_cron Coin Subscription Sweep, Affiliate TikTok Sync RPC &
--           Supabase Security / Performance Advisor Hardening
-- =============================================================================

-- 1. Enable pg_cron for 24/7 automated ₦3,000/month coin subscription expiry & auto-unlisting
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'trc-sweep-expired-coin-subscriptions'
  ) THEN
    PERFORM cron.schedule(
      'trc-sweep-expired-coin-subscriptions',
      '*/15 * * * *',
      $cmd$SELECT public.sweep_expired_coin_subscriptions();$cmd$
    );
  END IF;
END;
$$;

-- 2. Affiliate TikTok Auto-Sync RPC (allows SSR auto-sync even for unauthenticated visitors)
CREATE OR REPLACE FUNCTION public.apply_synced_affiliate_tiktok(
  p_affiliate_id uuid,
  p_followers bigint,
  p_likes bigint,
  p_avatar_url text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_affiliate_id IS NULL OR COALESCE(p_followers, -1) < 0 OR COALESCE(p_likes, -1) < 0 THEN
    RETURN;
  END IF;

  UPDATE public.affiliate_communities
  SET
    tiktok_followers = p_followers,
    tiktok_likes = p_likes,
    tiktok_synced_at = timezone('utc', now()),
    avatar_url = COALESCE(avatar_url, NULLIF(btrim(p_avatar_url), ''))
  WHERE id = p_affiliate_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_synced_affiliate_tiktok(uuid, bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_synced_affiliate_tiktok(uuid, bigint, bigint, text) TO anon, authenticated, service_role;

-- 3. Close leftover permissive INSERT policies without DROP and without deleting rows.
--    ALTER replaces a named policy's check. A RESTRICTIVE policy is AND-ed with every
--    permissive policy, so an older "user id only" policy cannot bypass the new check.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'coin_trade_pings'
      AND policyname = 'coin_trade_pings_insert_own'
  ) THEN
    ALTER POLICY coin_trade_pings_insert_own
      ON public.coin_trade_pings
      WITH CHECK (
        ((SELECT auth.uid()) = initiator_id)
        AND (SELECT private.has_active_coin_subscription((SELECT auth.uid())))
      );
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'coin_trade_pings'
      AND policyname = 'coin_trade_pings_insert_own'
  ) THEN
    CREATE POLICY coin_trade_pings_insert_own
      ON public.coin_trade_pings
      FOR INSERT
      TO authenticated
      WITH CHECK (
        ((SELECT auth.uid()) = initiator_id)
        AND (SELECT private.has_active_coin_subscription((SELECT auth.uid())))
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'coin_trade_pings'
      AND policyname = 'coin_trade_pings_insert_require_subscription'
  ) THEN
    CREATE POLICY coin_trade_pings_insert_require_subscription
      ON public.coin_trade_pings
      AS RESTRICTIVE
      FOR INSERT
      TO authenticated
      WITH CHECK (
        ((SELECT auth.uid()) = initiator_id)
        AND (SELECT private.has_active_coin_subscription((SELECT auth.uid())))
      );
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'post_media'
      AND policyname = 'post_media_insert'
  ) THEN
    ALTER POLICY post_media_insert
      ON public.post_media
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM public.posts p
          WHERE p.id = post_media.post_id
            AND (
              (SELECT private.is_admin())
              OR (
                p.author_id = (SELECT auth.uid())
                AND (
                  (p.affiliate_id IS NULL AND (SELECT private.can_post()))
                  OR (
                    p.affiliate_id IS NOT NULL
                    AND (SELECT private.is_affiliate_staff(p.affiliate_id))
                  )
                )
              )
            )
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'post_media'
      AND policyname = 'post_media_insert_require_post_rights'
  ) THEN
    CREATE POLICY post_media_insert_require_post_rights
      ON public.post_media
      AS RESTRICTIVE
      FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM public.posts p
          WHERE p.id = post_id
            AND (
              (SELECT private.is_admin())
              OR (
                p.author_id = (SELECT auth.uid())
                AND (
                  (p.affiliate_id IS NULL AND (SELECT private.can_post()))
                  OR (
                    p.affiliate_id IS NOT NULL
                    AND (SELECT private.is_affiliate_staff(p.affiliate_id))
                  )
                )
              )
            )
        )
      );
  END IF;
END $$;

-- 4. Explicit owner/admin SELECT policy on live_alert_subscribers
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'live_alert_subscribers'
      AND policyname = 'live_alert_subscribers_select_own'
  ) THEN
    CREATE POLICY live_alert_subscribers_select_own
      ON public.live_alert_subscribers
      FOR SELECT
      TO authenticated
      USING ((SELECT auth.uid()) = user_id OR (SELECT private.is_admin()));
  END IF;
END;
$$;

-- 5. Covering indexes for foreign keys flagged by performance advisors
CREATE INDEX IF NOT EXISTS idx_affiliate_moderators_added_by
  ON public.affiliate_moderators(added_by);
CREATE INDEX IF NOT EXISTS idx_coin_trader_payments_reviewed_by
  ON public.coin_trader_payments(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_live_interactive_sessions_created_by
  ON public.live_interactive_sessions(created_by);

-- 6. Revoke anon EXECUTE on authenticated-only and internal functions.
--    Skip any signature that is not installed so this file can still apply.
DO $$
DECLARE
  spec text;
  specs text[] := ARRAY[
    'public.admin_review_coin_subscription(uuid, text)',
    'public.approve_affiliate_verification(uuid)',
    'public.approve_verification_request(uuid)',
    'public.complete_clan_mission(uuid, text)',
    'public.draw_giveaway_winners(uuid)',
    'public.enter_clan_giveaway(uuid)',
    'public.submit_coin_trader_subscription(text, text)',
    'public.claim_daily_checkin()',
    'public.claim_referral_code(text)',
    'public.crown_stage_giveaway_winner(uuid, uuid)',
    'public.save_audience_preferences(text, text, text, text, boolean, boolean, boolean)',
    'public.submit_quiz_answer(uuid, smallint)'
  ];
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;

  FOREACH spec IN ARRAY specs LOOP
    IF to_regprocedure(spec) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', spec);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', spec);
  END LOOP;
END $$;

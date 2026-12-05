-- Phase 1 acceptance checks for TRC Coin ledger.
-- Run only against Supabase project jjpuqygbteoqeutgvuab.
-- These statements are documentation + manual QA; wrap in a transaction and ROLLBACK.

begin;

-- 4. Direct client-style inserts must be denied for authenticated (no insert policy).
-- Expect failure when executed as authenticated role:
-- insert into public.trc_coin_accounts(code, account_kind) values ('hack', 'user');

-- 6. Duplicate idempotency does not double-credit (service_role):
select private.trc_coin_ensure_system_accounts();

select public.trc_coin_post_transaction(jsonb_build_object(
  'idempotency_key', 'phase1-test-transfer-1',
  'reference', 'PHASE1-TEST-1',
  'reason', 'treasury_transfer',
  'source_tag', 'test',
  'postings', jsonb_build_array(
    jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', 0)
  )
));
-- Expect: exception (zero amount / unbalanced) — adjust only after opening inventory in a controlled test DB.

-- 8. Unbalanced transaction rejected:
-- select public.trc_coin_post_transaction(... single posting ...) → exception

-- 9. Update/delete of posted entries blocked by triggers.

-- 10. select public.trc_coin_reconcile_supply();

rollback;

/** Read-only reconciliation probe for live concurrency harness artifacts. */
import pg from "pg";

const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes("jjpuqygbteoqeutgvuab")) throw new Error("bad TRC_DATABASE_URL");

const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  const pay = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );

  const earliest = await c.query(`
    select id, username, display_name, role, created_at
    from public.profiles
    where role is distinct from 'mumcy_imisi'
    order by created_at asc nulls last
    limit 3
  `);

  const gifts = await c.query(`
    select id, reference, idempotency_key, sender_user_id, beneficiary_profile_id,
           gross_amount, platform_fee_amount, beneficiary_amount, host_amount,
           ledger_transaction_id, created_at, public_anonymous
    from public.trc_gifts
    where idempotency_key like 'gift-concurrency-%'
       or reference like '%gift-concurrency-%'
    order by created_at desc
    limit 20
  `);

  const probeTxns = await c.query(`
    select id, reference, idempotency_key, reason, status, actor_user_id, created_at
    from public.trc_coin_transactions
    where reason in (
      'concurrency_probe_fund',
      'promotional_allocation_fund_probe',
      'daily_promotional_claim',
      'trc_gift'
    )
    or reference like 'probe-%'
    or idempotency_key like 'probe-%'
    or idempotency_key like 'gift:gift-concurrency-%'
    or reference like '%gift-concurrency-%'
    order by created_at desc
    limit 50
  `);

  const knownGift = await c.query(
    `select id, reference, idempotency_key, sender_user_id, beneficiary_profile_id,
            gross_amount, platform_fee_amount, beneficiary_amount, host_amount,
            ledger_transaction_id, created_at
     from public.trc_gifts where id = 'e7d3ceda-cd6c-4ad0-8168-4b193ed76780'`
  );
  const knownClaim = await c.query(
    `select id, user_id, claim_day, amount, ledger_transaction_id, created_at
     from public.trc_daily_promotional_claims
     where id = 'd1fa7684-7275-4c8f-8728-da6919a0355b'`
  );
  const knownTxn = await c.query(
    `select id, reference, idempotency_key, reason, status, actor_user_id, created_at
     from public.trc_coin_transactions
     where id = '6caa0539-bafb-44bd-a45c-95ccb39451ee'`
  );

  const senderId = "a843e306-bea4-496e-a587-7679594829e9";
  const actorTxns = await c.query(
    `select id, reference, idempotency_key, reason, status, actor_user_id, created_at
     from public.trc_coin_transactions
     where actor_user_id = $1
       and created_at > now() - interval '3 days'
     order by created_at desc
     limit 40`,
    [senderId]
  );

  const entries = await c.query(
    `select e.id, e.transaction_id, e.account_id, a.code, a.account_kind, e.amount, e.reason, t.reference, t.created_at
     from public.trc_coin_entries e
     join public.trc_coin_accounts a on a.id = e.account_id
     join public.trc_coin_transactions t on t.id = e.transaction_id
     where t.reason in ('concurrency_probe_fund','promotional_allocation_fund_probe','daily_promotional_claim','trc_gift')
        or t.reference like '%gift-concurrency-%'
        or t.idempotency_key like 'probe-%'
        or t.idempotency_key like 'gift:gift-concurrency-%'
     order by t.created_at desc, e.amount
     limit 80`
  );

  const claimsForEarliest = await c.query(
    `select id, user_id, claim_day, amount, ledger_transaction_id, created_at
     from public.trc_daily_promotional_claims
     where user_id = any($1::uuid[])
     order by created_at desc`,
    [earliest.rows.map((r) => r.id)]
  );

  const balances = await c.query(
    `select a.owner_user_id, p.username, a.account_kind, a.code, coalesce(bp.balance,0) as balance
     from public.trc_coin_accounts a
     left join public.trc_coin_balance_projections bp on bp.account_id = a.id
     left join public.profiles p on p.id = a.owner_user_id
     where a.owner_user_id = any($1::uuid[])
        or a.code in ('platform:trc_coin:promotional_allocation','platform:trc_coin:treasury','platform:trc_coin:fee','platform:trc_coin:opening_contra')
     order by a.owner_user_id nulls first, a.account_kind`,
    [earliest.rows.map((r) => r.id)]
  );

  console.log(
    JSON.stringify(
      {
        payment: pay.rows[0],
        earliest_members: earliest.rows,
        known_gift: knownGift.rows[0] || null,
        known_claim: knownClaim.rows[0] || null,
        known_gift_txn: knownTxn.rows[0] || null,
        concurrency_gifts: gifts.rows,
        probe_transactions: probeTxns.rows,
        actor_recent_txns: actorTxns.rows,
        claims_for_earliest_members: claimsForEarliest.rows,
        related_entries: entries.rows,
        related_balances: balances.rows,
      },
      null,
      2
    )
  );
} finally {
  await c.end();
}

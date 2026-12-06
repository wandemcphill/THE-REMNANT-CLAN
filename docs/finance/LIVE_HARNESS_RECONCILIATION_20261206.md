# Live harness reconciliation — 2026-12-06

**Project:** `jjpuqygbteoqeutgvuab`  
**payment_mode:** `paused` (verified)  
**paystack_enabled / korapay_enabled:** `false`  
**Source:** read-only probe of ledger after `scripts/finance/live-concurrency-vote-gift-claim.mjs` ran against production

## 1. Confirmation

The live concurrency script **did execute against production**. Artifacts match the harness output from PR #10 merge window (~02:08–02:09 UTC on 2026-12-06).

## 2. Profiles selected by the harness

Ordered `profiles` where `role <> mumcy_imisi` by `created_at` (exact query used by the script):

| Role | Username | Display name | Profile ID |
|---|---|---|---|
| chief_moderator | `chiefmod_ade` | Chief Adewale | `a843e306-bea4-496e-a587-7679594829e9` |
| chief_moderator | `chiefmod_blessing` | Blessing Okafor | `94f1e06e-3f96-41c4-9408-e71c6a7e52f2` |
| moderator | `mod_tunde` | Tunde Bakare | `6e34d175-6f6d-4b27-841c-6c0b04640c97` |

These are **seeded staff accounts**, not random public members — still real production wallet rows.

- **voterA / sender / claimer:** `chiefmod_ade`
- **voterB / second contestant:** `chiefmod_blessing` (vote event cleaned up)
- **gift beneficiary:** `mod_tunde`

## 3. Claim-history deletion

The script issues:

```sql
delete from trc_daily_promotional_claims where user_id = voterA and claim_day = lagos_today;
delete from trc_coin_transactions where idempotency_key = 'daily-promo:' || voterA || ':' || lagos_day;
```

**Finding:** Only one claim row exists for `chiefmod_ade` after the run (`d1fa7684-…` for Lagos day 2026-12-06).  
If a prior same-day claim existed, its claim row and matching transaction header were removed by the harness before re-claim. **No additional deletion will be performed.** Ledger entries for the surviving claim remain.

Surviving claim:

| Field | Value |
|---|---|
| claim_id | `d1fa7684-7275-4c8f-8728-da6919a0355b` |
| user_id | `a843e306-bea4-496e-a587-7679594829e9` (`chiefmod_ade`) |
| amount | 5 Promotional TRC |
| ledger_transaction_id | `aa1ac40c-8d40-4c4b-a6f4-4bc2d8dcd7d4` |
| reference | `daily-promo:a843e306-…:2026-12-06` |

## 4. Probe / gift transactions retained

| When (UTC) | Txn ID | Reference | Reason | Effect |
|---|---|---|---|---|
| 02:08:45 | `f29d95e5-…` | `probe-promo-fund-353475c0-…` | promotional_allocation_fund_probe | opening_contra −10 → promo_alloc +10 |
| 02:08:47 | `6cac00a3-…` | `probe-ordinary-7d2ffdd1-…` | concurrency_probe_fund | treasury −20 → chiefmod_ade ordinary +20 |
| 02:09:37 | `114f2062-…` | `probe-promo-fund-7203cabb-…` | promotional_allocation_fund_probe | opening_contra −10 → promo_alloc +10 |
| 02:09:39 | `aa1ac40c-…` | `daily-promo:…:2026-12-06` | daily_promotional_claim | promo_alloc −5 → chiefmod_ade promo +5 |
| 02:09:40 | `86e120c6-…` | `probe-ordinary-b0087e83-…` | concurrency_probe_fund | treasury −20 → chiefmod_ade ordinary +20 |
| 02:09:42 | `6caa0539-…` | `gift:…:gift-concurrency-7546a59c-…` | trc_gift | ordinary −10; fee +3; mod_tunde withdrawable +7 |

Gift row: `e7d3ceda-cd6c-4ad0-8168-4b193ed76780` (gross 10, fee 3, beneficiary 7).

## 5. Net wallet impact (current projections)

| Account | Balance after harness |
|---|---:|
| `chiefmod_ade` Ordinary | **30** (= +20 +20 −10 gift) |
| `chiefmod_ade` Promotional | **5** |
| `mod_tunde` Withdrawable Prize | **7** |
| Platform fee | **3** |
| Promotional allocation | **15** (= +10 +10 −5) |
| Treasury | **99960** (opening was 100000; −40 probe funding) |
| Opening contra | **−100020** (−20 probe promo funds on top of opening) |

Box Game temporary vote event/applications/votes were cleaned up by the script. Financial rows were **intentionally retained**.

## 6. Migration / docs reconciliation

| Statement | Reality |
|---|---|
| Phase reports said migrations “still need apply” | **Stale.** All `20261209_*` migrations (incl. finance_rpc guard) were applied live before/at merge. |
| “Live concurrency passed” | **True** for the final harness run (12/12), against production. |
| payment_mode | **paused**; providers disabled |

## 7. Correction policy (no silent rewrite)

**Do not** delete ledger rows or claim history again.

Owner-approved compensating postings (only if requested):

1. Reverse gift: mod_tunde withdrawable −7, fee −3, chiefmod_ade ordinary +10 (new balanced txn, reason `harness_compensation_gift_reverse`).
2. Reverse claim: chiefmod_ade promo −5, promo_alloc +5.
3. Reverse probe ordinary funds: chiefmod_ade ordinary −40, treasury +40.
4. Reverse unused promo alloc funding: promo_alloc −15, opening_contra +15 (or leave alloc funded for real campaigns).

Until owner authorises those compensations, mark balances as **harness-contaminated** for the three staff accounts above.

## 8. Immediate engineering controls

1. Disable / hard-fail the live harness unless `TRC_ALLOW_LIVE_HARNESS=1` **and** isolated test profile IDs are supplied.
2. Never select “earliest real profiles” for money tests.
3. Never `DELETE` claim rows or ledger transactions in test scripts.

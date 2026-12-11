# Wallet / ledger integrity — 2026-12-11

**Branch:** `cursor/wallet-ledger-integrity-61a9`  
**Base:** `origin/main`  
**Migration:** `supabase/migrations/20261280_trc_wallet_ledger_integrity_guards.sql` (repo only — not applied to production in this change)

## Balance map (verified)

| Bucket | Account code pattern | Funded by | Spendable for |
|---|---|---|---|
| Ordinary (entry) | `user:<uid>:trc_coin` | Wholesale/P2P buy release paths, prize→ordinary convert, treasury | Gifts, raffle ordinary leg |
| Promotional | `user:<uid>:trc_coin:promotional` | Daily claim (5 TRC), campaign rewards | Raffle promotional leg only |
| Withdrawable prize | `user:<uid>:trc_coin:withdrawable_prize` | Raffle settle, gifts received, P2P user_buys release | Trader sell / buyback-adjacent, free convert→ordinary |
| Trader / loyalty | `trader:<uid>:trc_coin` (+ escrow); `profiles.loyalty_points` | Wholesale settle; check-in/missions (points, not TRC) | Trader inventory; loyalty is non-ledger |

Daily claim RPC posts **only** to promotional and never to withdrawable prize.

## Mutation paths hardened here

1. **`trc_coin_convert_prize_to_ordinary`** — replay now loads the original debit amount from ledger entries and rejects amount mismatches (idempotency key reuse with a different amount).
2. **`trc_claim_daily_promotional`** — advisory lock per user+Lagos day; repeat calls return idempotent success (`classification=promotional`, `amount=5`) instead of racing past the pre-check.
3. **`trc_raffle_buy_tickets`** — `promotional_amount` is now a material idempotency argument (aligned with P2P order arg binding).
4. **Wallet UI** — hero label is **Ordinary available** so promotional/prize are not mistaken for the giftable balance.

## Docs note vs PR #257

Full `TRC_FEATURE_PARITY.md` / `TRC_TASK_QUEUE.md` / `TRC_ENGINEERING_LOG.md` / `TRC_AGENT_STATE.md` live on PR #257’s engineering workspace branch, not on `main`. This file is the focused addition on the wallet integrity branch to avoid fighting that PR. After #257 merges, fold this finding into those registers (suggested queue id: wallet idempotency / claim lock).

## Remaining risks (not fixed here)

- `trc_coin_post_transaction` still returns a committed replay without comparing posting payloads; RPC-level binding covers convert/claim/buy.
- Live apply of `20261280` is an owner step (no production migration in this PR).
- Disposable Postgres harnesses are CI-only on this VM (no Docker).
- Do not conflate with raffle listing (#257) or arena queue (#256).

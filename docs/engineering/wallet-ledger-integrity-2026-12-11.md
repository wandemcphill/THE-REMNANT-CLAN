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

## Docs note (post-merge)

#257 and #260 are both on `main`. Findings here are folded into `TRC_FEATURE_PARITY.md` (FP-LEDGER / FP-CLAIM) and `TRC_TASK_QUEUE.md` (TQ-11 done). Claim/raffle/P2P journey retests landed in `#272` (TQ-10 done). Keep this file as the focused change note for `20261280`.

## Remaining risks (not fixed here)

- `trc_coin_post_transaction` still returns a committed replay without comparing posting payloads; RPC-level binding covers convert/claim/buy.
- Live apply of `20261280` (with `20261279`–`86`) **verified** on live ledger (TRC-13; no new SQL). Owner should rotate DB password (credentials exposed in chat).
- Disposable Postgres harnesses are CI-only on this VM (no Docker).


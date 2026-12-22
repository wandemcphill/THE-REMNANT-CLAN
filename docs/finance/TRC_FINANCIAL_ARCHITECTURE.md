# TRC Coin Financial Architecture

**Repository:** `wandemcphill/THE-REMNANT-CLAN`  
**Branch:** `feature/trc-coin-economy`  
**Supabase project ref (verified from local env):** `jjpuqygbteoqeutgvuab`  
**Reference:** `wandemcphill/Global-Talent-Exchange` (engineering patterns only)

---

## 1. Non-negotiable rules

1. **No public or discretionary minting.** Members, traders, moderators, chief moderators, and delegated treasury operators cannot issue new coins. A separate, audited `trc_coin_admin_mint` operation is available only to the two platform-owner admin accounts (`profiles.role = mumcy_imisi`). It credits a selected member wallet or approved trader wallet through the immutable ledger, records the admin, recipient, amount, reason and idempotency key, and offsets the issuance through `platform:trc_coin:mint_contra`. The original one-time **opening inventory** remains immutable and is not rewritten by later issuance.
2. **One authoritative ledger.** Balances come from `trc_coin_entries` / projections. Never from `profiles`, `coin_listings`, client state, or admin-typed fields.
3. **Every financial operation** has a unique reference, idempotency key, balanced entries, available-balance checks, row locks, one DB transaction, and an immutable audit trail. Corrections are compensating transactions only.
4. **Paystack / Korapay** are for approved traders buying TRC Coins from the platform only.
5. **`isClanAdmin()` is not treasury authority.** Owner-only ops require `profiles.role = mumcy_imisi`. Delegated staff use `trc_coin_treasury_permissions`.

---

## 2. Database architecture

### 2.1 Core ledger tables

| Table | Purpose |
|---|---|
| `trc_coin_accounts` | Chart of accounts (treasury, user, trader, escrow, raffle, fee, reservation) |
| `trc_coin_transactions` | Transaction headers (`reference`, `idempotency_key`, status, actor, reason) |
| `trc_coin_entries` | Append-only double-entry lines (`amount` signed, `asset_unit`) |
| `trc_coin_balance_projections` | Derived balances, locked during posting |
| `trc_coin_audit_events` | Administrative / risk audit log |
| `trc_coin_opening_inventory` | Singleton record of the approved opening stock |

### 2.2 Operational tables (later phases)

| Table | Purpose |
|---|---|
| `trc_coin_finance_settings` | Wholesale rates, payment mode, provider toggles, raffle/marketplace guardrails |
| `trc_coin_treasury_permissions` | Delegated transfer / view rights with limits |
| `trc_trader_profiles` | Trader KYC application and status |
| `trc_trader_documents` | Private identity evidence metadata |
| `trc_coin_purchase_orders` | Wholesale buy orders (gateway or manual) |
| `trc_coin_payment_events` | Provider webhook / verification events |
| `trc_coin_buyback_orders` | Platform buyback from traders |
| `trc_trader_offers` | Marketplace buy/sell offers |
| `trc_p2p_orders` | Escrow P2P trades |
| `trc_p2p_disputes` | Dispute desk |
| `trc_raffle_draws` | Weekly draw configuration and snapshots |
| `trc_raffle_tickets` | Ticket purchases tied to account UUID |
| `trc_raffle_results` | Auditable draw outcomes |

### 2.3 Asset units

- `trc_coin` — the only internal wallet asset in v1.
- TikTok Coin appears only as marketplace advertisement metadata (`tiktok_coin` offer asset) and is never posted to the TRC ledger.

### 2.4 Account kinds / codes

| Kind | Code pattern | `allow_negative` |
|---|---|---|
| Platform treasury | `platform:trc_coin:treasury` | false |
| Treasury reservation | `platform:trc_coin:treasury_reservation` | false |
| Platform fee | `platform:trc_coin:fee` | false |
| Raffle pool | `platform:trc_coin:raffle_pool` | false |
| Prize payable | `platform:trc_coin:prize_payable` | false |
| Opening contra | `platform:trc_coin:opening_contra` | **true** (system only; balances opening credit) |
| Mint contra | `platform:trc_coin:mint_contra` | **true** (system only; balances separately audited admin issuance) |
| User wallet | `user:{uuid}:trc_coin` | false |
| User escrow | `user:{uuid}:trc_coin:escrow` | false |
| Trader wallet | `trader:{uuid}:trc_coin` | false |
| Trader escrow | `trader:{uuid}:trc_coin:escrow` | false |
| P2P escrow | `p2p:{orderId}:trc_coin:escrow` | false |

Opening inventory posts: treasury `+qty`, opening_contra `−qty`. Thereafter all movements are transfers between existing accounts.

### 2.5 Canonical posting RPC

`public.trc_coin_post_transaction(payload jsonb)` (SECURITY DEFINER):

1. Validate actor / caller (service role or authorised RPC wrapper).
2. Look up `idempotency_key`; if committed, return existing result.
3. Lock projection rows for involved accounts in stable UUID order (`FOR UPDATE`).
4. Reject unbalanced per-asset sums, zero amounts, inactive accounts, overdrafts.
5. Insert transaction + entries; update projections; mark committed.
6. Triggers block UPDATE/DELETE on committed transactions and all entries.

---

## 3. Wallet and ledger design

- Available = spendable wallet account balance.
- Escrow-locked = escrow account balance for that owner.
- Reserved = treasury reservation / order holds.
- Lifetime purchased / received / transferred = aggregates from entry `reason` / `source_tag`.
- Wallet UI must show an explicit unavailable/error state when ledger tables or RPCs fail — **never** sample balances.

---

## 4. Payment provider flow

```
Trader (approved)
  → create purchase order (snapshot rate, qty, fiat)
  → reserve treasury coins
  → Paystack or Korapay checkout (server init)
  → webhook verifies signature + provider verify + amount/currency
  → settle: reservation → trader wallet (balanced ledger)
```

| Provider | Amount unit | Signature |
|---|---|---|
| Paystack | kobo (`NGN * 100`) | HMAC-SHA512 of **raw body**; headers `Paystack-Signature` and legacy `x-paystack-signature` |
| Korapay | whole NGN integer | HMAC-SHA256 of canonical `JSON.stringify(payload.data)` via `x-korapay-signature` |

At wholesale ₦0.80/coin, Korapay quantities must yield whole-naira totals (multiples of 5). Never reprice by rounding.

Browser callbacks are **not** proof of payment.

---

## 5. Treasury model

- Owner (`mumcy_imisi`) controls opening stock, rates, payment mode, provider toggles, permission grants/revokes.
- Delegated staff: transfer / view balances / view history with max amount, daily limit, approval threshold, expiry.
- Wholesale sell rate initial: **₦0.80** per TRC Coin (stored as `numeric`).
- Buyback rate: separate setting; settlement is manual bank confirmation (no gateway payout for buybacks).
- High-value transfers may require second-person approval above configured threshold.

---

## 6. Trader model

Statuses: `draft`, `submitted`, `pending_review`, `approved`, `rejected`, `suspended`, `frozen`.

Only `approved` (and not suspended/frozen) traders may wholesale-buy, publish offers, P2P trade, or request buyback.

Identity documents live in a **private** storage bucket with signed URLs for reviewers only — never in public marketplace payloads.

---

## 7. Escrow lifecycle

Directions:

- **User buys from trader:** trader coins → escrow; user pays trader off-platform; trader confirms → release to user.
- **User sells to trader:** user coins → escrow; trader pays user off-platform; user confirms → release to trader.

States: `created → payment_pending → proof_submitted → released` (+ `cancelled`, `expired`, `disputed`, `admin_released`, `admin_refunded`).

Proof upload alone never releases coins. Disputes freeze ordinary release; admin resolution posts one compensating ledger transaction.

---

## 8. Manual payment model

Owner payment modes: `automatic` | `manual` | `paused`, plus per-provider switches.

Manual wholesale: order + bank instructions + evidence upload → `manual_review` → staff verifies **actual bank credit** → settle once. Setting changes do not cancel in-flight manual orders.

---

## 9. Raffle integration

Same TRC Coin ledger. Ticket purchase: user wallet → raffle pool; allocate 10% fee / 90% prize payable.

Seven weekday draws (initial ticket prices 100–10 000), Africa/Lagos, sales close T−1h, max 10 tickets/user/draw, 18+ + consent.

`winner_count` per draw, frozen after first ticket. CSPRNG with committed seed. One win per user per draw. Shortfall (eligible accounts &lt; winner_count): **cancel draw and refund all tickets**.

---

## 10. Permission structure

| Capability | Gate |
|---|---|
| Opening inventory | Owner only |
| Change wholesale/buyback rates, payment mode, providers | Owner only |
| Grant/revoke treasury permissions | Owner only |
| Transfer treasury coins | Owner or active delegated permission within limits |
| View treasury / finance dashboards | Owner or `can_view_treasury` |
| Approve traders / manual payments / disputes | Owner or explicit finance-reviewer permission |
| Ordinary clan admin (`isClanAdmin`) | Community tools only — **not** finance mint/transfer |

All privileged ops re-check permissions in SQL / server RPCs.

---

## 11. Security boundaries

- No service-role key in browser bundles.
- No secret keys in source or committed `.env`.
- RLS on all exposed finance tables; writes via SECURITY DEFINER RPCs.
- Webhooks: signature verify before parse; idempotent event handling.
- Private trader documents; public marketplace never returns bank/ID URLs.
- Legacy `/cashout` sample fallbacks must not present as live TRC Coin balances.

---

## 12. GTEX adapt vs rewrite

| Adapt directly (contracts / invariants) | Rewrite for TRC |
|---|---|
| Double-entry posting + idempotency + projection locks | Rates, fees, Fan Coin dual-token |
| Paystack / Korapay adapter contracts | Wholesale ₦0.80, Korapay whole-naira qty rules |
| Purchase-order snapshot + verify-before-credit | Trader-only purchase restriction |
| Escrow lock / release / refund pattern | TRC offer model, filters, TikTok separation |
| Treasury hold/settle/release skeleton | Owner permission system, buyback bank confirm |
| Append-only ledger | Opening inventory (no deposit_clearing mint for ops) |
| — | Weekly raffle (not GTEX jackpot) |

---

## 13. Legacy surfaces

| Legacy | Disposition |
|---|---|
| `/coins` listings + monthly pass | Replaced by `/marketplace/*` + trader verification |
| `/cashout` TikTok desk + sample stats | Frozen / closed; remove fake fallbacks; later redirect to wallet/sell |
| `profiles.raffle_tickets` / `gifter_coins_manual` | Unrelated leaderboard counters — not TRC Coin |

---

## 14. Environment secrets (server-only)

Add to deployment secret store (never commit):

- `PAYSTACK_SECRET_KEY`
- `KORAPAY_SECRET_KEY`
- `KORAPAY_WEBHOOK_SECRET` (optional; fall back to API secret)
- Existing `SUPABASE_SERVICE_ROLE_KEY`

Public: `NEXT_PUBLIC_SUPABASE_URL`, publishable key, app URL only.

---

## 15. Project-ref verification checklist

Before any remote DB operation:

1. Confirm `.env.local` / CI project URL host is `jjpuqygbteoqeutgvuab.supabase.co`.
2. Confirm migration target is THE-REMNANT-CLAN Supabase, not GTEX or another app.
3. Prefer linked Supabase CLI project or explicit `--project-ref jjpuqygbteoqeutgvuab`.

---

## 16. Phase gate

Phase 0 acceptance: this document exists; branch `feature/trc-coin-economy` created from `main`; no financial schema/UI code required before review. Subsequent phases implement schema, RPCs, providers, marketplace, escrow, raffle, and `/admin/finance` in order.

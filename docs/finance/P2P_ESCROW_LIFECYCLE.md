# P2P escrow lifecycle (Phase 8.1)

## Coin vs fiat

- Platform escrows **TRC Coin only**.
- Fiat moves directly between customer and trader.
- Proof screenshots are evidence for humans, not automatic release triggers.

## States

| Status | Auto-expire? | Notes |
|---|---|---|
| `created` / `payment_pending` | Yes, after payment window | Returns escrow to coin owner; restores offer capacity once |
| `proof_submitted` | **No** | Wait for confirm release or dispute |
| `disputed` | **No** | Owner resolves via admin desk |
| `released` / `admin_released` / `admin_refunded` / `expired` / `cancelled` | Terminal | Capacity restore only where appropriate and once |

## Capacity rules

- Order creation rejects insufficient `available_qty` / `buy_capacity` under offer lock (no clamp-to-zero).
- Payment method must appear on the offer’s allowed methods.
- Traders cannot clear `admin_paused`; owner uses `trc_trader_admin_set_offer_status`.
- Administrator-closed offers set `admin_closed` and cannot be reopened by traders.

## Phase 8.2 inventory

Spendable sell advertisement across **all fiat currencies**:

`sum(active sell available_qty for trc_coin) <= trader wallet balance`

Open-order escrow is already reflected in reduced `available_qty` (do not subtract twice). Inventory-affecting RPCs take a trader-scoped advisory transaction lock. Capacity restore is exactly once (`capacity_restored` / `private.trc_p2p_restore_capacity_once`), including admin refunds.

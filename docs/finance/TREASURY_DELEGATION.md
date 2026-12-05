# Treasury delegation and high-value approvals

## Capabilities

Owner grants rows in `trc_coin_treasury_permissions`:

- `can_transfer`, `can_view_treasury`, `can_view_history`
- `max_transaction_amount`, `daily_transfer_limit`, `approval_threshold`
- `expires_at`, `active`

Page access requires owner **or** active `can_view_treasury`. Transfer/history are separately gated in UI and RPCs.

## High-value queue

`trc_coin_request_high_value_transfer`:

1. Enforces max transaction and daily limit **including pending approvals**.
2. Below threshold → posts immediately via `trc_coin_treasury_transfer`.
3. At/above threshold → inserts `trc_coin_treasury_pending_approvals`.
4. Idempotency key is bound to requester + amount + recipient + wallet type.

Owner `trc_coin_decide_high_value_transfer` re-checks approved-trader destination and posts only once.

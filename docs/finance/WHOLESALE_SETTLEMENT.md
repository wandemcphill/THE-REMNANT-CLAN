# Wholesale settlement and recovery (Paystack / Korapay / manual)

Gateways are **approved-trader wholesale only**. `payment_mode` must stay `paused` until sandbox secrets are verified.

## Automatic path

1. `trc_coin_create_wholesale_purchase_order` reserves treasury inventory (idempotent; args must match on replay).
2. Provider checkout initialises; provider reference stored on the order.
3. Webhook/callback verifies provider status, amount, currency, provider name, and order binding server-side.
4. `trc_coin_settle_purchase_order` locks the order, rejects foreign/mismatched provider refs, credits trader wallet once.
5. Payment events are marked processed **after** settle succeeds.

## Checkout init failure (Phase 8.2)

- Provider reference is stamped only via `trc_coin_stamp_wholesale_provider_reference` (locked). Checkout is not returned unless the stamp succeeds.
- **Definitive** provider failure (HTTP 4xx / `status:false`) → release reservation.
- **Ambiguous** failure (network/timeout/5xx/stamp failure after provider success) → keep reservation; reconcile with provider verify. Do not create a second conflicting checkout for the same pending reservation.

## Manual path

Evidence submission does not credit coins. Owner confirms actual bank receipt before settle.

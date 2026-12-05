# Wholesale settlement and recovery (Paystack / Korapay / manual)

Gateways are **approved-trader wholesale only**. `payment_mode` must stay `paused` until sandbox secrets are verified.

## Automatic path

1. `trc_coin_create_wholesale_purchase_order` reserves treasury inventory (idempotent; args must match on replay).
2. Provider checkout initialises; provider reference stored on the order.
3. Webhook/callback verifies provider status, amount, currency, provider name, and order binding server-side.
4. `trc_coin_settle_purchase_order` locks the order, rejects foreign/mismatched provider refs, credits trader wallet once.
5. Payment events are marked processed **after** settle succeeds.

## Checkout init failure

- Confirmed init failure → release reservation (`trc_coin_release_purchase_reservation`).
- Ambiguous network timeout → do not blindly release; recover/review using stored provider reference.

## Manual path

Evidence submission does not credit coins. Owner confirms actual bank receipt before settle.

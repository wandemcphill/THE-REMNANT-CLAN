# Production go-live checklist (TRC Coin)

Do not activate while any critical item below is unchecked.

## Always-on controls

- [x] `payment_mode = paused` until sandbox verified
- [ ] Paystack sandbox settle verified end-to-end
- [ ] Korapay sandbox settle verified end-to-end (whole-NGN quantities)
- [ ] Manual wholesale evidence → human bank confirmation path rehearsed
- [x] Opening inventory policy unchanged (owner-only; no arbitrary mint)
- [x] Raffle seed private; authenticated cannot SELECT secrets
- [x] Raffle cron process/expire jobs succeeding
- [ ] Weekly generate cron observed after 00:15 UTC tick
- [x] P2P proof_submitted excluded from auto-expire
- [ ] Concurrent purchase/freeze/oversell integration suite on staging DB
- [ ] Owner KYC signed-URL path exercised with real private object
- [ ] Ledger reconciliation `trc_coin_reconcile_supply` reviewed after first live week
- [ ] Incident contacts / disable-cron procedure known (`docs/finance/SCHEDULED_JOBS.md`)

## Activation sequence (when ready)

1. Confirm staging acceptance sign-off.
2. Enable provider secrets in Vault/env only.
3. Flip `payment_mode` to `manual` first (not automatic).
4. Process one small approved-trader wholesale under observation.
5. Only then consider `automatic` with both providers gated by settings flags.

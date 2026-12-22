# Production go-live checklist (TRC Coin)

Do not activate while any critical item below is unchecked.

## Always-on controls

- [x] `payment_mode = paused` until sandbox verified
- [x] Phase 8.2 worker auth: no `current_user` trust; authenticated EXECUTE revoked on workers
- [x] Treasury delegation: requester attribution + daily exposure includes approved queue
- [x] Admin-closed / admin-paused offers sticky for traders
- [ ] Paystack sandbox settle verified end-to-end (isolated; mode stays paused on prod settings)
- [ ] Korapay sandbox settle verified end-to-end (whole-NGN quantities)
- [ ] Manual wholesale evidence → human bank confirmation path rehearsed
- [ ] Admin-only mint path: only `mumcy_imisi` platform-owner accounts; ledger-backed, idempotent, audited, and included in supply reconciliation
- [x] Raffle seed private; authenticated cannot SELECT secrets; public `seed_cipher` dropped
- [x] Raffle cron process/expire jobs succeeding (auth smoke)
- [ ] Weekly generate cron observed after 00:15 UTC tick
- [x] P2P proof_submitted excluded from auto-expire
- [~] Concurrent purchase/freeze/oversell integration suite: raffle purchase race, P2P oversell and deterministic freeze-vs-purchase lock races run in CI on the fresh-database replay (PRs #99, #100, #101). Still to do: run the same suite against the staging DB.
- [ ] Owner KYC signed-URL path exercised with real private object (fail-closed audit in place)
- [ ] Ledger reconciliation `trc_coin_reconcile_supply` reviewed after first live week
- [x] Incident contacts / disable-cron procedure known (`docs/finance/SCHEDULED_JOBS.md`)

## Activation sequence (when ready)

1. Confirm staging acceptance sign-off.
2. Enable provider secrets in Vault/env only.
3. Flip `payment_mode` to `manual` first (not automatic).
4. Process one small approved-trader wholesale under observation.
5. Only then consider `automatic` with both providers gated by settings flags.

# TRC Implementation Plan

Dependency-aware plan. Prefer foundational / financial / security over cosmetics.

## Order of work

```
auth/roles → DB/RLS parity → wallets/ledger → raffle → marketplace/wholesale
→ giveaways/box → arena ops → ads/campaigns → notifications/comms → mobile/CI polish
```

## Wave 0 — Workspace & truth (done / finishing)

1. `docs/engineering/*` durable workspace — **merged** (#257).
2. Arena queue release `#256` — **merged** on `main` (live env still owner-blocked).
3. Post-merge docs refresh — **PR #270** (TQ-16); updated for #269 land.

## Wave 1 — Highest-priority remaining gaps

| Priority | Item | Why first | Dependency |
|---|---|---|---|
| P0 | Live-apply confirm `20261279`–`86` (TQ-13) | Repo through `20261286`; apply in progress on TRC-13 | Apply worker `bc-9568e36e` |
| P0 | Rotate DB credentials after apply | Credentials were pasted/exposed for TRC-13 | After TQ-13 confirm |
| P0 | Owner Arena env flags (TQ-07) | Queue/RNG fail-closed until set | Live Arena schema confirmed |
| P0 | Owner finance worker secrets (TQ-12) | Wholesale recover Actions no-ops without secrets | Owner |
| P1 | Journey retests claim/raffle/P2P (TQ-10) | Parity confidence after integrity wave | Test accounts |
| P1 | Provider secrets go-live checklist (TQ-14) | Comms + payments | Owner |

## Wave 1 — Completed in merge wave (#256–#269)

| Item | PR |
|---|---|
| Arena queue assignment release | #256 |
| Engineering workspace + raffle listing filter | #257 |
| Wholesale recover Actions scheduler | #258 |
| npm audit remediation | #259 |
| Wallet/ledger integrity guards | #260 |
| Notification delivery truth | #261 |
| Raffle orphan seed schedule lock | #262 |
| Auth role + staff reset hardening | #264 |
| Box/stage prize isolation + sponsor audit | #265 |
| Arena stuck-live abandon | #266 |
| Ads inventory + inquiry review | #267 |
| Admin auth + raffle owner controls | #268 |
| Admin extras — RLS align, owner nav, P2P expire (`20261286`) | #269 |

## Wave 2 — Integrity deepening

- Forbidden-role API matrix tests for finance + Arena staff create.
- Confirm `payment_mode` / provider toggles with owner (do not flip in code).
- Multi-account Quiz Arena through complete → requeue (after TQ-07).
- New migrations start at **`20261287+`**.

## Wave 3 — Product completion

- Expand member Arena queue only with explicit product approval (today: Quiz Arena only).
- Communications provider go-live checklist.
- Mobile signing / store artifacts.

## Loop ritual

For each task: **SELECT → INVESTIGATE → PLAN → IMPLEMENT → VERIFY → REVIEW → CORRECT → DELIVER (commit/PR) → UPDATE STATE → CONTINUE**.

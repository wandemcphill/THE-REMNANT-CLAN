# TRC Implementation Plan

Dependency-aware plan. Prefer foundational / financial / security over cosmetics.

## Order of work

```
auth/roles → DB/RLS parity → wallets/ledger → raffle → marketplace/wholesale
→ giveaways/box → arena ops → ads/campaigns → notifications/comms → mobile/CI polish
```

## Wave 0 — Workspace & truth (done)

1. `docs/engineering/*` durable workspace — **merged** (#257).
2. Arena queue release `#256` — **merged** on `main` (live env still owner-blocked).
3. Post-merge docs refresh — **this PR** (TQ-16).

## Wave 1 — Highest-priority remaining gaps

| Priority | Item | Why first | Dependency |
|---|---|---|---|
| P0 | Owner rotate DB password (TQ-06) | Credential exposure; blocks safe live migrate | Owner |
| P0 | Owner live-apply `20261279`–`85` (TQ-13) | Repo ahead of live; do not claim applied | TQ-06 |
| P0 | Owner Arena env flags (TQ-07) | Queue/RNG fail-closed until set | Live Arena schema |
| P0 | Owner finance worker secrets (TQ-12) | Wholesale recover Actions no-ops without secrets | Owner |
| P1 | Journey retests claim/raffle/P2P (TQ-10) | Parity confidence after integrity wave | Test accounts |
| P1 | Provider secrets go-live checklist (TQ-14) | Comms + payments | Owner |
| P2 | Open #269 admin extras | RLS/nav/P2P expire polish | CI; do not duplicate |

## Wave 1 — Completed in merge wave (#256–#268)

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

## Wave 2 — Integrity deepening

- Forbidden-role API matrix tests for finance + Arena staff create.
- Confirm `payment_mode` / provider toggles with owner (do not flip in code).
- Multi-account Quiz Arena through complete → requeue (after TQ-07).
- Fold open `#269` findings into parity once merged.

## Wave 3 — Product completion

- Expand member Arena queue only with explicit product approval (today: Quiz Arena only).
- Communications provider go-live checklist.
- Mobile signing / store artifacts.

## Loop ritual

For each task: **SELECT → INVESTIGATE → PLAN → IMPLEMENT → VERIFY → REVIEW → CORRECT → DELIVER (commit/PR) → UPDATE STATE → CONTINUE**.

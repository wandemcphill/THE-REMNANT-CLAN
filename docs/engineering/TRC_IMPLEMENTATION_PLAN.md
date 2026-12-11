# TRC Implementation Plan

Dependency-aware plan. Prefer foundational / financial / security over cosmetics.

## Order of work

```
auth/roles → DB/RLS parity → wallets/ledger → raffle → marketplace/wholesale
→ giveaways/box → arena ops → ads/campaigns → notifications/comms → mobile/CI polish
```

## Wave 0 — Workspace & truth (this PR)

1. Create `docs/engineering/*` durable workspace.
2. Reconcile open PR #256 / live `20261279` as external P0 (do not duplicate).
3. Record what is testable on this VM vs CI.

## Wave 1 — Highest-priority verified gaps

| Priority | Item | Why first | Dependency |
|---|---|---|---|
| P0 | Owner merge/deploy #256 | Live SQL ahead of `main` app for Arena queue | Owner |
| P0 | Owner rotate DB password | Credential exposure reported | Owner |
| P0 | Owner Arena env flags | Queue/RNG fail-closed | Owner + #256 |
| P1 | Raffle listing hygiene (TQ-02) | Member money surface shows orphan/history noise | None (app-only) |
| P1 | Document/wire wholesale recover cron | Stale reservations hold inventory | Host secret + scheduler |
| P1 | Stuck `live` Arena abandonment (TQ-04) | Assignments never release if match never ends | Prefer after #256 |
| P2 | npm audit (vitest/tar) deliberate bumps | Supply-chain hygiene | Careful lockfile |
| P2 | Journey retests (claim, raffle, P2P) | Parity classes C→B | Test accounts |

## Wave 2 — Integrity deepening

- Optional DB cancel of null-schedule raffle seed orphans (`20261280+` after #256).
- Forbidden-role API matrix tests for finance + Arena staff create.
- Confirm `payment_mode` / provider toggles with owner (do not flip in code).

## Wave 3 — Product completion

- Multi-account Quiz Arena through complete → requeue.
- Expand member queue only with explicit product approval (today: Quiz Arena only).
- Communications provider go-live checklist.
- Mobile signing / store artifacts.

## Loop ritual

For each task: **SELECT → INVESTIGATE → PLAN → IMPLEMENT → VERIFY → REVIEW → CORRECT → DELIVER (commit/PR) → UPDATE STATE → CONTINUE**.

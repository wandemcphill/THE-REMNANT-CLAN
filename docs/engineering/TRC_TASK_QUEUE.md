# TRC Task Queue

Statuses: `queued` · `in_progress` · `blocked` · `done` · `superseded` · `owned_elsewhere`

| ID | Priority | Status | Task | Notes |
|---|---|---|---|---|
| TQ-01 | P0 | done | Create engineering workspace docs | PR #257 (CI green) |
| TQ-02 | P1 | done | Raffle member listing filter | PR #257 |
| TQ-03 | P0 | blocked | Merge/deploy PR #256 queue release | Owner; CI green — no merge without auth |
| TQ-04 | P1 | owned_elsewhere | Arena stuck-`live` abandonment / cancel | Agent `bc-711df974` — do not duplicate |
| TQ-05 | P1 | done | Wire wholesale recover scheduler | PR #258 (CI green @ `ae3b699`); owner sets secrets |
| TQ-06 | P0 | blocked | Owner: rotate Supabase DB password | Security |
| TQ-07 | P0 | blocked | Owner: set `TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT` | After TQ-03 |
| TQ-08 | P2 | owned_elsewhere | Deliberate npm audit remediation | Agent `bc-1f41f0b7` — do not duplicate |
| TQ-09 | P2 | done | Orphan raffle seed cleanup migration | PR #262 stacked on #256; `20261281` + CI harness |
| TQ-10 | P1 | queued | Re-verify claim + raffle + P2P happy paths | Needs test accounts |
| TQ-11 | P1 | owned_elsewhere | Wallet/ledger integrity mutation fixes | Agent `bc-44315332` — do not duplicate |

## This agent owns

- PR [#257](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/257) — review fixes only; CI green
- PR [#258](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/258) — wholesale recover; CI green
- PR [#262](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/262) — raffle orphan seed lock (stacked on #256)

## Selection rule

Pick the highest-priority non-blocked task that is not `owned_elsewhere`. Prefer money/security integrity. Do not merge without owner authorization.

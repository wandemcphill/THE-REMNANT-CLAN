# TRC Task Queue

Statuses: `queued` · `in_progress` · `blocked` · `done` · `superseded`

| ID | Priority | Status | Task | Notes |
|---|---|---|---|---|
| TQ-01 | P0 | done | Create engineering workspace docs | This branch |
| TQ-02 | P1 | done | Raffle member listing filter (exclude incomplete orphans + prefer actionable draws) | `raffle-listing.ts` + `/raffle` page; vitest |
| TQ-03 | P0 | blocked | Merge/deploy PR #256 queue release | Owner; CI green |
| TQ-04 | P1 | queued | Arena stuck-`live` abandonment / cancel path | After TQ-03 |
| TQ-05 | P1 | blocked | Wire wholesale recover scheduler | Needs `TRC_FINANCE_WORKER_SECRET` + host cron/pg_net |
| TQ-06 | P0 | blocked | Owner: rotate Supabase DB password | Security |
| TQ-07 | P0 | blocked | Owner: set `TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT` on serving host | After TQ-03 |
| TQ-08 | P2 | queued | Deliberate npm audit remediation (vitest/tar/minimatch) | No `--force` blind |
| TQ-09 | P2 | queued | Post-#256 orphan raffle seed cleanup migration | `20261280+` |
| TQ-10 | P1 | queued | Re-verify claim + raffle + P2P happy paths with test accounts | Evidence for parity upgrade |

## Selection rule

Pick the highest-priority non-blocked task that does not conflict with open external PRs. Prefer money/security integrity.

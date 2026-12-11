# TRC Task Queue

Statuses: `queued` · `in_progress` · `blocked` · `done` · `superseded` · `owned_elsewhere`

| ID | Priority | Status | Task | Notes |
|---|---|---|---|---|
| TQ-01 | P0 | done | Create engineering workspace docs | PR #257 merged |
| TQ-02 | P1 | done | Raffle member listing filter | PR #257 merged |
| TQ-03 | P0 | done | Arena queue assignment release | PR #256 merged on `main`; live env still blocked (TQ-07) |
| TQ-04 | P1 | done | Arena stuck-`live` abandonment / cancel | PR #266 merged |
| TQ-05 | P1 | done | Wire wholesale recover scheduler | PR #258 merged; owner secrets still blocked (TQ-12) |
| TQ-06 | P0 | done | Owner: rotate / supply Supabase DB credentials | Credentials supplied for TRC-13 apply (treat as exposed; rotate after) |
| TQ-07 | P0 | blocked | Owner: set `TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT` | After live apply confirmed |
| TQ-08 | P2 | done | Deliberate npm audit remediation | PR #259 merged |
| TQ-09 | P2 | done | Orphan raffle seed cleanup migration | PR #262 / `20261281` on `main` |
| TQ-10 | P1 | queued | Re-verify claim + raffle + P2P happy paths | Needs test accounts |
| TQ-11 | P1 | done | Wallet/ledger integrity mutation fixes | PR #260 / `20261280` on `main` |
| TQ-12 | P0 | blocked | Owner: `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` / live cron | Unlocks wholesale recover in prod |
| TQ-13 | P0 | owned_elsewhere | Live-apply migrations `20261279`–`20261286` | TRC-13 in progress — await apply-worker confirmation; do not claim applied |
| TQ-14 | P1 | blocked | Owner: communications / payment provider secrets | Push/SMS/email/WA + Paystack/Korapay go-live |
| TQ-15 | P2 | done | Admin audit extras (`20261286`, owner nav, P2P expire) | PR #269 merged |
| TQ-16 | P2 | in_progress | Refresh engineering docs after merge wave | PR #270 |

## This agent owns

- Docs refresh PR [#270](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/270) (`cursor/engineering-docs-refresh-a51d`)
- Do **not** apply live DB migrations (TQ-13 owned elsewhere)
- Do **not** invent new migrations; next free id is **`20261287+`**

## Selection rule

Pick the highest-priority non-blocked task that is not `owned_elsewhere`. Prefer money/security integrity. Project preference: auto-merge when CI fully green.

# TRC Task Queue

Statuses: `queued` · `in_progress` · `blocked` · `done` · `superseded` · `owned_elsewhere`

| ID | Priority | Status | Task | Notes |
|---|---|---|---|---|
| TQ-01 | P0 | done | Create engineering workspace docs | PR #257 merged |
| TQ-02 | P1 | done | Raffle member listing filter | PR #257 merged |
| TQ-03 | P0 | done | Arena queue assignment release | PR #256 merged on `main`; live env still blocked (TQ-07) |
| TQ-04 | P1 | done | Arena stuck-`live` abandonment / cancel | PR #266 merged |
| TQ-05 | P1 | done | Wire wholesale recover scheduler | PR #258 merged; owner secrets still blocked (TQ-12) |
| TQ-06 | P0 | blocked | Owner: rotate Supabase DB password | Credentials were exposed in chat during TRC-13 — rotate now |
| TQ-07 | P0 | blocked | Owner: set live `TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT` | Blueprint `#277` landed; still fail-closed without live values |
| TQ-08 | P2 | done | Deliberate npm audit remediation | PR #259 merged |
| TQ-09 | P2 | done | Orphan raffle seed cleanup migration | PR #262 / `20261281` on `main` |
| TQ-10 | P1 | done | Re-verify claim + raffle + P2P happy paths | PR #272 journey harness + CI fresh replay |
| TQ-11 | P1 | done | Wallet/ledger integrity mutation fixes | PR #260 / `20261280` on `main` |
| TQ-12 | P0 | blocked | Owner: set live `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` / cron | Blueprint `#277` landed; unlocks wholesale recover in prod |
| TQ-13 | P0 | done | Live-apply migrations `20261279`–`20261286` | TRC-13 verified: already on live ledger; session-pooler spot-checks; no new SQL |
| TQ-14 | P0 | blocked | Owner: communications / payment provider secrets | Push/SMS/email/WA checklist: `docs/communications/SETUP.md` + Paystack/Korapay go-live |
| TQ-15 | P2 | done | Admin audit extras (`20261286`, owner nav, P2P expire) | PR #269 merged |
| TQ-16 | P2 | done | Refresh engineering docs after #256–#269 | PR #270 merged |
| TQ-17 | P1 | done | Forbidden-role API matrix | PR #271 merged |
| TQ-18 | P1 | done | Quiz Arena complete → requeue | PR #274 merged |
| TQ-19 | P1 | done | Notifications delivery deepen | PR #275 merged |
| TQ-20 | P2 | done | Giveaways ≠ raffle separation copy | PR #273 merged |
| TQ-21 | P2 | done | Affiliates / box games terminology | PR #276 merged |
| TQ-22 | P1 | done | Host secrets blueprint (Arena + finance) | PR #277 merged — placeholders only |
| TQ-23 | P1 | done | FP-TREASURY permission evidence deepen | PR #278 merged |
| TQ-24 | P2 | done | Mobile PWA / Capacitor shell polish | PR #279 merged |
| TQ-25 | P0 | blocked | Owner: store signing + release artifacts | Android keystore / Play AAB + iOS certs / IPA (after `#279` shell) |
| TQ-26 | P2 | in_progress | Refresh engineering docs after #270–#279 | Sibling docs PR |
| TQ-27 | P1 | in_progress | Arena rehearsal multi-account queue→requeue evidence | This PR — no live env flip; Render still needs TQ-07 |

## This agent owns

- Arena rehearsal multi-account evidence on `cursor/arena-rehearsal-multi-account-*`
- Do **not** invent new migrations; next free id is **`20261287+`**
- Do **not** set live secrets or flip `TRC_ARENA_DB_ENABLED` on Render; owner applies `.github/host-secrets.blueprint.yml`

## Selection rule

Pick the highest-priority non-blocked task that is not `owned_elsewhere`. Prefer money/security integrity. Project preference: auto-merge when CI fully green. Remaining P0s are **owner-only**: password rotate, live Arena/finance secrets, provider secrets, store signing.

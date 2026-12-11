# TRC Agent State

**Updated:** 2026-12-11 11:20 Africa/Lagos  
**Agent:** Grok Build worker (`bc-6bcf4b02-be16-5554-a4ae-75ec6cc7d696`) · Project TRC-27  
**Repo:** `wandemcphill/THE-REMNANT-CLAN`  
**Base:** `main` @ `0f6e584` (includes #256–#279)

## Phase

`DOCUMENTATION` — Merge wave #256–#279 on `main`. Live apply TRC-13 **verified**: `20261279`–`86` already on live ledger (session-pooler spot-checks; no new SQL). Host secrets **blueprint** landed (#277); live Arena/finance/provider/store secrets still owner.

## Owned PRs

| PR | Branch | CI | Notes |
|---|---|---|---|
| (this) | `cursor/engineering-parity-refresh-d696` | docs `paths-ignore` | Parity refresh after #270–#279 |

## Parallel ownership (do not duplicate)

| Work | Owner |
|---|---|
| Live migration apply TRC-13 | done — verified |
| Host secrets blueprint | done (#277) — placeholders only |
| Live secret values + password rotate + store signing | **owner** |

## Merged on `main` (wave complete through #279)

#256–#269 prior integrity/admin wave · **#270** docs · **#271** forbidden-role matrix · **#272** claim/raffle/P2P journeys · **#273** giveaway≠raffle · **#274** Quiz Arena requeue · **#275** notif deepen · **#276** terminology · **#277** host secrets blueprint · **#278** treasury evidence · **#279** mobile PWA shell

## Migrations

| Plane | Status |
|---|---|
| Repo `main` | Through `20261286` |
| Next free migration id | **`20261287+`** |
| Live apply `20261279`–`86` | **Verified** on live ledger (TRC-13; no new SQL needed) |

## Blockers (owner)

1. **Rotate Supabase DB password** — credentials were exposed in chat for TRC-13.
2. Set live Arena/finance host secrets per `.github/host-secrets.blueprint.yml` (`TRC_ARENA_DB_ENABLED`, `TRC_ARENA_RNG_SALT`, `TRC_FINANCE_WORKER_SECRET`, Actions `TRC_APP_URL`).
3. Provider secrets (comms + payments) for go-live — communications owner checklist: `docs/communications/SETUP.md`.
4. Store signing + release artifacts (Android Play AAB / iOS IPA) after `#279` shell polish.

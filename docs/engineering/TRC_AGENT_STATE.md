# TRC Agent State

**Updated:** 2026-12-11 11:05 Africa/Lagos  
**Agent:** Grok Build worker (`bc-f3582f17-52ab-5512-b4cc-d068da86a51d`) · Project TRC-15  
**Repo:** `wandemcphill/THE-REMNANT-CLAN`  
**Base:** `main` @ `24bdf1f` (includes #269)

## Phase

`DOCUMENTATION` — Merge wave #256–#269 is on `main`. Refreshing `docs/engineering/*` (PR #270). Live apply of `20261279`–`86` is **in progress** on TRC-13 — pending apply-worker confirmation; this agent does not claim applied.

## Owned PRs

| PR | Branch | CI | Notes |
|---|---|---|---|
| [#270](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/270) | `cursor/engineering-docs-refresh-a51d` | docs `paths-ignore` | Docs refresh; auto-merge when green / no required checks |

## Parallel ownership (do not duplicate)

| Work | Owner |
|---|---|
| Live migration apply `20261279`–`86` (TRC-13) | `bc-9568e36e` — await confirmation |

## Merged on `main` (wave complete)

#256 arena queue · #257 workspace docs · #258 wholesale recover · #259 npm audit · #260 wallet ledger · #261 notifications truth · #262 raffle orphan · #264 auth RLS · #265 box/stage · #266 arena abandon · #267 ads · #268 admin · **#269 admin extras + `20261286`**

## Migrations

| Plane | Status |
|---|---|
| Repo `main` | Through `20261286` |
| Next free migration id | **`20261287+`** |
| Live apply `20261279`–`86` | **In progress** (TRC-13; credentials supplied) — not confirmed applied |

## Blockers (owner / parallel)

1. Await TRC-13 apply-worker confirmation for `20261279`–`86` (then rotate exposed DB credentials).
2. Set `TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT` after Arena schema is confirmed live.
3. Configure `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` (Actions + host) for wholesale recover cron.
4. Provider secrets (comms + payments) for go-live.

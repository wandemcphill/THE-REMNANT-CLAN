# TRC Agent State

**Updated:** 2026-12-11 11:05 Africa/Lagos  
**Agent:** Grok Build worker (`bc-f3582f17-52ab-5512-b4cc-d068da86a51d`) · Project TRC-15  
**Repo:** `wandemcphill/THE-REMNANT-CLAN`  
**Base:** `main` @ `24bdf1f` (includes #269)

## Phase

`DOCUMENTATION` — Merge wave #256–#269 on `main`. PR #270 docs refresh. Live apply TRC-13 **verified**: `20261279`–`86` already on live ledger (session-pooler spot-checks; no new SQL).

## Owned PRs

| PR | Branch | CI | Notes |
|---|---|---|---|
| [#270](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/270) | `cursor/engineering-docs-refresh-a51d` | docs `paths-ignore` | Docs refresh; coordinator merges when pushed |

## Parallel ownership (do not duplicate)

| Work | Owner |
|---|---|
| Live migration apply TRC-13 | done (`bc-9568e36e`) — verified |

## Merged on `main` (wave complete)

#256 arena queue · #257 workspace docs · #258 wholesale recover · #259 npm audit · #260 wallet ledger · #261 notifications truth · #262 raffle orphan · #264 auth RLS · #265 box/stage · #266 arena abandon · #267 ads · #268 admin · **#269 admin extras + `20261286`**

## Migrations

| Plane | Status |
|---|---|
| Repo `main` | Through `20261286` |
| Next free migration id | **`20261287+`** |
| Live apply `20261279`–`86` | **Verified** on live ledger (TRC-13; no new SQL needed) |

## Blockers (owner)

1. **Rotate Supabase DB password** — credentials were exposed in chat for TRC-13.
2. Set `TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT`.
3. Configure `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` (Actions + host) for wholesale recover cron.
4. Provider secrets (comms + payments) for go-live.

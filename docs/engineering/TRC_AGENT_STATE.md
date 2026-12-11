# TRC Agent State

**Updated:** 2026-12-11 12:20 Africa/Lagos  
**Agent:** Grok Build worker (`bc-0f314589-e44a-5dfd-8fd6-4c2bd635a6ce`) · Project TRC-38  
**Repo:** `wandemcphill/THE-REMNANT-CLAN`  
**Base:** `main` @ `8c35dfe` (includes #256–#290)

## Phase

`DOCUMENTATION` — Evidence wave #285–#290 on `main`. Live apply TRC-13 **verified**. Render baseline `#284` landed. Host secrets **blueprint** `#277` + deploy docs; live Arena/finance/provider/store secrets still owner. Rollup: `PLATFORM_STATUS.md`.

## Owned PRs

| PR | Branch | CI | Notes |
|---|---|---|---|
| (this) | `cursor/parity-register-completion-a6ce` | docs `paths-ignore` | Parity + PLATFORM_STATUS after #285–#290 |

## Parallel ownership (do not duplicate)

| Work | Owner |
|---|---|
| Live migration apply TRC-13 | done — verified |
| Host secrets blueprint / Render baseline | done (#277 / #284) |
| Evidence journeys #285–#290 | done |
| Live secret values + password rotate + store signing | **owner** |

## Merged on `main` (through #290)

#256–#279 integrity/admin/journey wave · **#280** treasury jsonb fix · **#281** docs · **#282** TikTok bridge · **#283** comms provider checklist · **#284** Render baseline · **#285** giveaway journeys · **#286** wholesale journeys · **#287** box journeys · **#288** arena rehearsal multi-account · **#289** comms worker-route evidence · **#290** frontend critical journeys

## Migrations

| Plane | Status |
|---|---|
| Repo `main` | Through `20261286` |
| Next free migration id | **`20261287+`** |
| Live apply `20261279`–`86` | **Verified** on live ledger (TRC-13; no new SQL needed) |

## Blockers (owner)

1. **Rotate Supabase DB password** — credentials were exposed in chat for TRC-13.
2. Render first boot + live host secrets per `.github/host-secrets.blueprint.yml` / `RENDER_DEPLOY.md` (`NEXT_PUBLIC_*`, service role, `TRC_ARENA_*`, `TRC_FINANCE_WORKER_SECRET`, Actions `TRC_APP_URL`).
3. Provider secrets (comms + payments) — `docs/communications/SETUP.md`.
4. Store signing + release artifacts (Android Play AAB / iOS IPA) after `#279` shell polish.

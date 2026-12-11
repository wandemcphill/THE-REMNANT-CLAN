# TRC Agent State

**Updated:** 2026-12-11 10:40 Africa/Lagos  
**Agent:** Grok Build principal engineer (autonomous loop)  
**Repo:** `wandemcphill/THE-REMNANT-CLAN`  
**Active branch:** `cursor/engineering-workspace-baseline-4c9f`  
**Base:** `main` @ `bbdc21872f2a608cf8a193285f087ede88c7084f`

## Phase

`VERIFICATION` — PR [#257](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/257) open; watching CI on `cursor/engineering-workspace-baseline-4c9f`.

## Baseline snapshot (verified this session)

| Item | Value |
|---|---|
| Working tree at start | Clean on `main` |
| Framework | Next.js `16.4.6`, React `19.3.1`, TypeScript `^5.8`, Tailwind `4.3.5` |
| Auth proxy | `src/proxy.ts` (cookie refresh only; no role redirects) |
| DB | Supabase Postgres; `supabase/migrations` count **107** on `main` (through `20261278`) |
| Live DB (per prior evidence + open PR #256) | Migrations through **`20261279` applied**; app on `main` lacks `20261279` until PR merge/deploy |
| Pages | **66** `page.tsx` |
| API routes | **33** `route.ts` |
| Public RPCs (approx) | **156** `public.*` functions across migrations |
| Package scripts | `dev`, `dev:local`, `build`, `start`, `lint` (`tsc --noEmit`), `test` (vitest), `cap:sync` |
| CI | `.github/workflows/trc-pr-validation.yml` — unit/tsc/build + 3 disposable PG harnesses + fresh replay (raffle/p2p/arena) |
| Local tests this session | Baseline `310` PASS; after TQ-02 **61 files / 319 tests PASS**; `npm run lint` → **PASS** |
| Local PG harnesses | **Not runnable here** (no Docker on this VM) |
| npm audit | **5** vulns (1 low, 1 moderate, 1 high, 2 critical) — mostly Vitest toolchain (`vitest`/`tinypool`/`@vitest/mocker`) + `tar` + `minimatch` |
| Open PR affecting foundation | [#256](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/256) — arena queue assignment release; **all 5 CI jobs green** |

## Current task

**TQ-02 done** — member raffle board filters incomplete orphans / non-actionable history. Next selectable: TQ-08 (audit) locally, or TQ-04 after #256; owner blockers TQ-03/06/07/05 remain.

## Blockers (genuine)

1. **Owner:** Rotate live Supabase DB password (credentials previously exposed in chat per handover).
2. **Owner:** Merge/deploy [#256](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/256) so app matches live `20261279`.
3. **Owner:** Set `TRC_ARENA_DB_ENABLED=1` + `TRC_ARENA_RNG_SALT` on the serving host before claiming Arena queue works in production.
4. **Owner:** Schedule or confirm external cron calling `POST /api/finance/wholesale/recover` with `TRC_FINANCE_WORKER_SECRET`.
5. **Environment:** This cloud VM has no Docker — disposable Postgres harnesses deferred to GitHub Actions.

## Do not claim

- Production deploy success
- Live migration apply success without fresh evidence this session
- Payment/financial ops against live gateways
- End-to-end multi-account Arena/raffle journeys (not re-run here)

## Next after TQ-02

See `TRC_TASK_QUEUE.md` — prefer TQ-03 (stack or follow PR #256) then TQ-04 stuck-live Arena abandonment design.

# TRC Engineering Log

Append-only session log. Newest entries at the top.

---

## 2026-12-11 — Africa/Lagos — Parity completion after evidence wave #285–#290

### PLANNING
- Objective: align `TRC_FEATURE_PARITY.md` + new `PLATFORM_STATUS.md` with `main` @ `8c35dfe` after giveaway/wholesale/box/arena/comms/frontend evidence + Render baseline.
- Constraints: docs-only; no migrations; no live secrets; Arena live env remains owner-only (**D**); next free migration id **`20261287+`**.

### INVESTIGATION
- Merged: #285 GIVEAWAY→B, #286 WHOLESALE→B, #287 BOX→B, #288 Arena rehearsal (stays D), #289 COMMS deepen (stays C), #290 frontend critical UI, #284 Render baseline.
- Owner P0 unchanged: password rotate, Render/host secrets, providers, store signing.

### IMPLEMENTATION
- Rewrote parity scope/open-PR/merged table through #290; added `PLATFORM_STATUS.md` owner checklist.
- Light touch: `RENDER_DEPLOY.md` cross-link; task queue / agent state / plan / map / gates / this log.

### VERIFICATION
- Docs-only; CI expected to `paths-ignore`.
- Did **not** promote Arena out of D or COMMS/NOTIF out of C without stronger evidence.

---

## 2026-12-11 — Africa/Lagos — Docs refresh after merge wave #270–#279

### PLANNING
- Objective: align engineering registers with `main` @ `0f6e584` after #270–#279.
- Constraints: docs-only; no migrations; no live secrets; next free migration id remains **`20261287+`**.

### INVESTIGATION
- Live migrations `20261279`–`20261286` already **verified** (TRC-13); no new SQL.
- Host secrets blueprint **landed** (#277) — placeholders only.
- Code wave: forbidden-role matrix (#271), TQ-10 journeys (#272), giveaway≠raffle (#273), Quiz Arena requeue (#274), notif deepen (#275), terminology (#276), treasury evidence (#278), mobile PWA polish (#279).

### IMPLEMENTATION
- Updated `TRC_FEATURE_PARITY.md`, `TRC_TASK_QUEUE.md`, `TRC_AGENT_STATE.md`, `TRC_IMPLEMENTATION_PLAN.md`, `TRC_ENGINEERING_LOG.md`.
- Touched `TRC_SYSTEM_MAP.md`, `TRC_ARCHITECTURE_DECISIONS.md`, `TRC_RELEASE_GATES.md` where stale.
- Reclassified: FP-TREASURY → B (#278); FP-CLAIM/RAFFLE/P2P journey gaps closed (#272); Arena queue stays **D** until live env; mobile stays **C** until store signing.

### VERIFICATION
- Docs-only; CI expected to `paths-ignore`.
- Remaining owner P0: password rotate + set live Arena/finance secrets + provider secrets + store signing.

---

## 2026-12-11 — Africa/Lagos — Docs PR #270: live apply TRC-13 verified

### VERIFICATION (relayed)
- TRC-13 done: live ledger already had `20261279`–`20261286`; session-pooler spot-checks passed; no new SQL applied.
- Owner must **rotate DB password** (credentials exposed in chat).

### IMPLEMENTATION
- Registers: TQ-13 → done; TQ-06 → blocked (rotate); live status → verified (not in progress).
- Next free migration id remains **`20261287+`**.

---

## 2026-12-11 — Africa/Lagos — Docs PR #270: #269 landed; live apply in progress

### PLANNING
- Absorb #269 (`20261286`) into registers; note TRC-13 live apply of `20261279`–`86` in progress.
- Next free migration id: **`20261287+`**. Do not claim live-applied until apply worker confirms.

### IMPLEMENTATION
- Merged `origin/main` @ `24bdf1f` into docs branch.
- Updated parity / queue / state / plan / map / gates / ADRs / log: #269 done; TQ-13 owned_elsewhere (TRC-13); open-PR table cleared.

### VERIFICATION
- Docs-only; CI expected to `paths-ignore`. PR #270.

**Postscript:** TRC-13 later confirmed ledger already had `20261279`–`86` — see newer entry.

---

## 2026-12-11 — Africa/Lagos — Docs refresh after merge wave #256–#268

### PLANNING
- Objective: rewrite stale engineering registers so they match `main` @ `2d87658`.
- Constraints: no live DB migrations; do not claim `20261279`–`85` applied; note open #269 / possible `20261286`.

### INVESTIGATION
- Merged on `main`: #256–#262, #264–#268 (no #263). Open: #269 admin extras.
- Migrations on `main`: through `20261285`. Live apply of `20261279`–`85` still pending owner DB credentials.
- Owner blockers unchanged: DB password rotation; `TRC_ARENA_DB_ENABLED` + `TRC_ARENA_RNG_SALT`; `TRC_FINANCE_WORKER_SECRET` / live cron; provider secrets.

### IMPLEMENTATION
- Updated `TRC_FEATURE_PARITY.md`, `TRC_TASK_QUEUE.md`, `TRC_AGENT_STATE.md`, `TRC_IMPLEMENTATION_PLAN.md`, `TRC_ENGINEERING_LOG.md`.
- Touched `TRC_SYSTEM_MAP.md`, `TRC_ARCHITECTURE_DECISIONS.md`, `TRC_RELEASE_GATES.md` where clearly stale; noted fold for `wallet-ledger-integrity-2026-12-11.md`.
- Reclassified: Arena queue code landed (#256/#266) but **FP-ARENA-QUEUE stays D** until live env; raffle/ledger/auth/ads/admin rows advanced on evidence.

### VERIFICATION
- Docs-only diff; no production claims.
- PR branch: `cursor/engineering-docs-refresh-a51d`.

**Postscript (same hour):** #269 merged (`20261286`). Live apply `20261279`–`86` started on TRC-13 — still unconfirmed. See newer log entry + PR #270 update.

---

## 2026-12-11 — Africa/Lagos — #258 green; ownership rebalance; TQ-09

### VERIFICATION
- PR #257 CI SUCCESS @ `8159aa8`.
- PR #258 CI SUCCESS @ `ae3b699` (all 5 checks). Do not merge either without owner auth.

### OWNERSHIP
- TQ-04 → `bc-711df974`; TQ-08 → `bc-1f41f0b7`; wallet/ledger → `bc-44315332`.
- This agent: #257/#258 review fixes + TQ-09 orphan raffle seed cleanup.

### NEXT
- TQ-09: cancel null-schedule `20261205` raffle seed rows via `20261280` on #256 base.

**Postscript (same day):** #256–#268 merged to `main`. TQ-09 shipped as #262 / `20261281`. Historical “hold for merge” above is superseded.

---

## 2026-12-11 — Africa/Lagos — Discovery + first implementation

### PLANNING
- Objective: durable engineering workspace + highest-priority verified discrepancy loop.
- Constraints: no work on `main`; no production deploy/migrations/payments; preserve TRC product rules.

### INVESTIGATION (baseline, no edits first)
- `git status`: clean on `main` @ `bbdc218`.
- Stack: Next 16.4.6 / React 19.3.1 / Supabase SSR / Capacitor 8.6.3 / Vitest.
- Migrations on `main`: `20261130`–`20261278` (107 files). Live reported through `20261279` via open PR #256.
- Routes: 66 pages; 33 API handlers; ~156 public RPCs.
- CI: `trc-pr-validation.yml` (app + media/campaign/comms harnesses + fresh replay).
- Root handover docs (`TRC_GROK_CURSOR_START_HERE.md`, ledgers) partially stale vs current `main` (Gemini branch already merged; PR #239 historical).
- Verified local: `npm ci`; `npm test` 310/310; `npm run lint` pass; npm audit 5 vulns (dev-tooling heavy).
- No Docker → cannot run `scripts/db/*.mjs` harnesses on this VM.

### Critical discrepancies ranked
1. **P0 — Live/app drift:** `20261279` + queue route fix open in [#256](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/256) (CI green). Live DB has migration; `main` app still treats every assignment row as active.
2. **P0 — Arena env:** `TRC_ARENA_DB_ENABLED` default `0`; competitive dice fail closed without `TRC_ARENA_RNG_SALT`.
3. **P1 — Raffle UI hygiene:** `/raffle` selects all `trc_raffle_draws` rows (includes 20261205 orphan seeds with null `draw_at` and settled history).
4. **P1 — Wholesale recover:** HTTP recover exists; no pg_cron / host cron documented as wired.
5. **P1 — Stuck live Arena:** no abandonment path (D-QUEUE-02).
6. **P2 — Docs drift / npm audit / polish.**

### IMPLEMENTATION (this branch)
- Created `docs/engineering/*` workspace (system map, parity, ADRs, plan, queue, gates, state, log).
- TQ-02: `src/lib/finance/raffle-listing.ts` + tests; `/raffle` uses `filterMemberRaffleDraws`; empty-state copy clarified.

### VERIFICATION
- Unit/lint baseline: 310 tests before change.
- Post-change: raffle-listing tests + full suite **319/319** + `tsc --noEmit`.
- PR: https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/257 (branch `cursor/engineering-workspace-baseline-4c9f`).
- Related open P0: https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/256 (queue release; CI green).

**Postscript (same day):** Discrepancies 1/3/4/5 addressed in merge wave (#256/#257/#258/#266). Live env + credential apply remain owner P0.

---

## Legend
`PLANNING` → `INVESTIGATION` → `IMPLEMENTATION` → `INDEPENDENT REVIEW` → `VERIFICATION` → deliver (commit/PR) → update state → continue.

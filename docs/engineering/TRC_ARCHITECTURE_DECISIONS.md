# TRC Architecture Decisions

Record decisions made or reaffirmed during the autonomous engineering loop. Format: context → decision → consequences.

---

## ADR-001 — Engineering workspace under `docs/engineering/`

**Context:** Root `TRC_*.md` handover files drift; product/finance docs remain authoritative for domain rules.  
**Decision:** Maintain living engineering state in `docs/engineering/` (`SYSTEM_MAP`, `FEATURE_PARITY`, `ARCHITECTURE_DECISIONS`, `IMPLEMENTATION_PLAN`, `TASK_QUEUE`, `AGENT_STATE`, `RELEASE_GATES`, `ENGINEERING_LOG`). Treat root handover docs as historical hints.  
**Consequences:** Update engineering docs after each significant task; do not duplicate entire finance/PRD content.

---

## ADR-002 — Arena queue release lands via #256 (historical)

**Context:** Live DB was reported ahead of `main` on `20261279`; app lacked terminal assignment release.  
**Decision (then):** Do not re-implement queue release on a parallel branch; wait for #256.  
**Status now:** #256 **merged** on `main`; live ledger through `20261286` **verified** (TRC-13). Remaining gap is `TRC_ARENA_*` env (fail-closed).  
**Consequences:** Do not reopen duplicate queue-release branches; treat TQ-03 as code-done / env-blocked.

---

## ADR-003 — App-side raffle listing filter before orphan-cancel migration (historical)

**Context:** `20261205` seeded seven `trc_raffle_draws` without `draw_at`/`sales_close_at`.  
**Decision (then):** Ship listing helper first (#257); cleanup migration after #256 (`20261281` via #262).  
**Status now:** Both merged. Member UI filters; active draws require schedule.  
**Consequences:** Keep listing filter even after DB cleanup; orphans must not reappear without schedule.

---

## ADR-004 — No production financial/deploy claims without evidence

**Context:** Prior docs assert live payment_mode and migration applies.  
**Decision:** This agent never claims production DB/migration/payment/deploy success without direct evidence from this session. Cite prior docs as “reported,” not re-verified.  
**Consequences:** Owner blockers remain explicit; CI + local unit tests are the default verification plane here. Live apply of `20261279`–`86` is **verified** via TRC-13 (ledger already had versions; session-pooler spot-checks). Rotate DB password after chat exposure.

---

## ADR-005 — Arena stays fail-closed without env

**Context:** Competitive RNG and persistent store require `TRC_ARENA_RNG_SALT` and `TRC_ARENA_DB_ENABLED=1`.  
**Decision:** Keep defaults off; 503 storage/RNG errors are correct until owner configures host. Do not enable via code default.  
**Consequences:** Member queue “doesn’t work” in misconfigured envs by design — FP-ARENA-QUEUE stays **D** until live env.

---

## ADR-006 — Wholesale recover via GitHub Actions, not pg_cron

**Context:** `recoverStaleWholesaleOrders` needs the Next.js service-role client; there is no Postgres-only recover RPC.  
**Decision:** Schedule `POST /api/finance/wholesale/recover` from `.github/workflows/trc-wholesale-recover.yml` using `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET`. Skip scheduled runs when secrets are unset.  
**Status now:** Workflow **merged** (#258). Live cron still blocked on owner secrets.  
**Consequences:** Code can ship without live secrets; owner must configure Actions + host env before recovery runs in production.

---

## ADR-007 — Parallel agent ownership

**Context:** Coordinator assigns parallel streams (live migrate, docs, product work).  
**Decision:** Mark conflicting tasks `owned_elsewhere`; do not duplicate completed TRC-13 live verify. New migrations start at **`20261287+`**.  
**Consequences:** Clear non-overlap; prefer owner env/secrets work over re-shipping schema.

---

## ADR-008 — Post-merge docs refresh before new feature work

**Context:** Merge waves leave engineering registers describing open/blocked PRs that are already on `main`.  
**Decision:** Refresh parity/queue/state/plan/log (and clearly stale map/ADRs/gates) after each significant merge wave (#270 after #256–#269; this refresh after #270–#279) before selecting new implementation work.  
**Consequences:** Agents pick from current blockers (owner password rotate, live Arena/finance secrets, provider secrets, store signing) instead of re-shipping merged code.

---

## ADR-009 — Host secrets blueprint without live values

**Context:** Arena and wholesale recover remain fail-closed / skip-cron without host + Actions secrets; agents must not invent live credentials.  
**Decision:** Ship `.github/host-secrets.blueprint.yml` (#277) with placeholders only; document owner checklist; keep defaults off.  
**Consequences:** Code and docs can describe required keys; production enablement is explicitly owner-owned (TQ-07 / TQ-12).

---

## ADR-010 — Giveaways stay product-separate from paid raffle

**Context:** UI/copy sometimes conflated free/PIN giveaways with paid weekday TRC Coin raffle.  
**Decision:** Keep routes/RPCs separate; fix CTAs/labels (#273); preserve legacy schema column names where renaming is risky.  
**Consequences:** FP-GIVEAWAY remains its own capability; raffle journeys (#272) do not cover giveaway enter/draw. Giveaway enter/draw/denial + PIN assign evidence lives in `scripts/db/giveaway-journeys.test.mjs` (Vitest contracts under `src/lib/giveaways/journeys.ts`).

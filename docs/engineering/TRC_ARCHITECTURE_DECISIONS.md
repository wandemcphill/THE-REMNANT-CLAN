# TRC Architecture Decisions

Record decisions made or reaffirmed during the autonomous engineering loop. Format: context → decision → consequences.

---

## ADR-001 — Engineering workspace under `docs/engineering/`

**Context:** Root `TRC_*.md` handover files drift; product/finance docs remain authoritative for domain rules.  
**Decision:** Maintain living engineering state in `docs/engineering/` (`SYSTEM_MAP`, `FEATURE_PARITY`, `ARCHITECTURE_DECISIONS`, `IMPLEMENTATION_PLAN`, `TASK_QUEUE`, `AGENT_STATE`, `RELEASE_GATES`, `ENGINEERING_LOG`). Treat root handover docs as historical hints.  
**Consequences:** Update engineering docs after each significant task; do not duplicate entire finance/PRD content.

---

## ADR-002 — Do not duplicate open PR #256

**Context:** Live DB has `20261279`; `main` lacks migration + queue route calling `trc_arena_active_queue_match`. PR #256 is open with all CI green.  
**Decision:** Do not re-implement queue release on a parallel branch. Document merge/deploy as P0 owner action; stack later Arena work after #256 lands or rebase onto it.  
**Consequences:** App/live drift remains until merge+deploy; this loop works on independent gaps first.

---

## ADR-003 — Prefer app-side raffle listing filter before orphan-cancel migration

**Context:** `20261205` seeded seven `trc_raffle_draws` without `draw_at`/`sales_close_at`. `/raffle` selects all rows. Next migration number `20261279` is claimed by PR #256.  
**Decision:** First fix is a pure listing helper + page query filter (no new migration). Optional cancel/cleanup migration only after #256 merges (`20261280+`).  
**Consequences:** UI hygiene ships without migration conflict; orphans may still exist in DB until a later cleanup.

---

## ADR-004 — No production financial/deploy claims without evidence

**Context:** Prior docs assert live payment_mode and migration applies.  
**Decision:** This agent never claims production DB/migration/payment/deploy success without direct evidence from this session. Cite prior docs as “reported,” not re-verified.  
**Consequences:** Owner blockers remain explicit; CI + local unit tests are the default verification plane here.

---

## ADR-005 — Arena stays fail-closed without env

**Context:** Competitive RNG and persistent store require `TRC_ARENA_RNG_SALT` and `TRC_ARENA_DB_ENABLED=1`.  
**Decision:** Keep defaults off; 503 storage/RNG errors are correct until owner configures host. Do not enable via code default.  
**Consequences:** Member queue “doesn’t work” in misconfigured envs by design.

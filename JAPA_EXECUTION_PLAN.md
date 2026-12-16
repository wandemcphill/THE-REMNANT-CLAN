# JAPA Execution Plan (TRC-hosted)

**Active phase:** Phase 0–9 mounted — next: HTTP authority + production hardening  
**Status:** Phase 0–9 mounted in TRC (`JapaWorldModule` `1.0.0-phase9-complete`). Automated checks green; owner visual pass pending for Phases 7–9.  
**Last updated:** 2026-12-16  
**Evidence:** `japa/reports/phase3-acceptance.md`, `japa/reports/phase4-6-acceptance.md`, `japa/reports/phase7-9-acceptance.md`, `japa/reports/studio-phase7-9-handoff.md`  
**Studio source:** https://github.com/wandemcphill/JAPA (`7fa5c0c`)

| Contracts | Path | Schema | Status |
| --- | --- | --- | --- |
| Phase 2 | `src/lib/japa/phase2/` | `japa.phase2.vitals.v1` | mounted |
| Phase 3 | `src/lib/japa/phase3/` | `japa.phase3.identity.v1` | mounted |
| Phase 4 | `src/lib/japa/phase4/` | `japa.phase4.relationships.v1` | mounted |
| Phase 5 | `src/lib/japa/phase5/` | `japa.phase5.social.v1` | mounted |
| Phase 6 | `src/lib/japa/phase6/` | `japa.phase6.shared.v1` | mounted |
| Phase 7 | `src/lib/japa/phase7/` | `japa.phase7.ventures.v1` | mounted |
| Phase 8 | `src/lib/japa/phase8/` | `japa.phase8.consequences.v1` | mounted |
| Phase 9 | `src/lib/japa/phase9/` | `japa.phase9.production.v1` | mounted |

## Owner decisions

- Phase 0–6 Studio export: **accepted** and mounted at `/japa`.
- Soft ledgers only (Favor, ventureStanding, civicStanding, societyStanding) — **not** TRC Coin / wallet / raffle.
- Phase 7–9: contracts authored by TRC, built by Studio as one batch, pulled and mounted (Studio shapes are the runtime source of truth).

## Phase roster

| Phase | Goal | Status |
| --- | --- | --- |
| 0–3 | Foundation → identity/career | **COMPLETE (mounted)** |
| 4 | Relationships, family and emotional life | **COMPLETE (mounted)** |
| 5 | Phone, social discovery and district presence | **COMPLETE (mounted)** |
| 6 | Shared social life and soft Favor ledger | **COMPLETE (mounted)** |
| 7 | Ventures, housing, travel and migration (soft standing) | **COMPLETE (mounted)** |
| 8 | Civic consequences, safety, ageing and legacy | **COMPLETE (mounted)** |
| 9 | Global society, settings, telemetry consent, production readiness | **COMPLETE (mounted)** |

## TRC mount summary

- Route: `/japa`
- Module: `src/games/japa/studio/`

- Ports: `TrcPhase2HostPort` … `TrcPhase9HostPort`

## Stop rule

Do **not** wire TRC Coin / wallet into any JAPA phase.  
Do **not** build Phase UI in TRC beyond mounting the Studio module.

Next (TRC-owned): HTTP routes + trc_authoritative ports, server-side re-derivation of Phase 7 context, moderation/telemetry backends.

# JAPA Execution Plan (TRC-hosted)

**Active phase:** Phase 0–6 mounted — Phase 7–9 contracts next when ready  
**Status:** Phase 0–6 ACCEPTED in TRC (`JapaWorldModule` `0.9.0-phase4-6-social-favor`)  
**Last updated:** 2026-12-16  
**Evidence:** `japa/reports/phase3-acceptance.md`, `japa/reports/phase4-6-acceptance.md`, `japa/reports/studio-phase4-6-handoff.md`  
**Studio source:** https://github.com/wandemcphill/JAPA (`5a042e2`)

| Contracts | Path | Schema |
| --- | --- | --- |
| Phase 2 | `src/lib/japa/phase2/` | `japa.phase2.vitals.v1` |
| Phase 3 | `src/lib/japa/phase3/` | `japa.phase3.identity.v1` |
| Phase 4 | `src/lib/japa/phase4/` | `japa.phase4.relationships.v1` |
| Phase 5 | `src/lib/japa/phase5/` | `japa.phase5.social.v1` |
| Phase 6 | `src/lib/japa/phase6/` | `japa.phase6.shared.v1` |

## Owner decisions

- Phase 0–6 Studio export: **accepted** and mounted at `/japa`.
- Soft Favor ledger only — **not** TRC Coin / wallet / raffle.
- Next: Phase 7–9 contracts when you want them (can batch 7–9 similarly).

## Phase roster

| Phase | Goal | Status |
| --- | --- | --- |
| 0–3 | Foundation → identity/career | **COMPLETE (mounted)** |
| 4 | Relationships, family and emotional life | **COMPLETE (mounted)** |
| 5 | Phone, social discovery and district presence | **COMPLETE (mounted)** |
| 6 | Shared social life and soft Favor ledger | **COMPLETE (mounted)** |
| 7 | Business, wealth, property, travel and migration | Queued |
| 8 | Crime, law, ageing, death and legacy | Queued |
| 9 | Polish, hardening, production readiness | Queued |

## TRC mount summary

- Route: `/japa`
- Module: `src/games/japa/studio/`
- Ports: `TrcPhase2HostPort` … `TrcPhase6HostPort` (local predictive + saveBlob mirrors)

## Stop rule

Do **not** start Phase 7–9 until contracts are authored.  
Do **not** wire TRC Coin / wallet into Phase 2–6.

# Phase 3 Contracts — Handoff to Google AI Studio

**From:** TRC / Grok  
**To:** Google AI Studio JAPA builders  
**Date:** 2026-12-15  
**Schema:** `japa.phase3.identity.v1`

## You can start Phase 3 presentation now

Authoritative contracts are published in the TRC repo:

| Artifact | Path |
| --- | --- |
| Contract doc | `docs/engineering/JAPA_PHASE3_STATE_CONTRACTS.md` |
| Types + apply | `src/lib/japa/phase3/` |
| School / course / exam / job catalogues | `src/lib/japa/phase3/catalogues.ts` |
| Host port + interaction IDs | `src/lib/japa/phase3/hostAdapter.ts` |
| Reference apply (pure) | `src/lib/japa/phase3/applyAction.ts` |
| Tests | `src/lib/japa/phase3/phase3.test.ts` |

## What to build

1. Identity HUD (`Phase3HudIdentitySlice`) + biography editor (adult age ≥ 18).
2. School board / desk / exam hall interactions → enroll / study / sit exam.
3. Career browse + workplace props → apply / accept / resign / work shift.
4. Timeline feed from `IdentityState.timeline`.
5. Call `JapaPhase3HostPort.applyPhase3Action` with `expectedRevision` (handle `revision_conflict`).

## What not to invent

- Skill / progress formulas or catalogue IDs  
- Salary, tuition, Coin, wallet, or raffle hooks  
- Server-authoritative outcomes on the client as final truth  

## Temporary prediction

Until `/api/japa/identity` ships, use `applyPhase3ActionLocal` / `LocalPredictivePhase3HostPort`; keep the same request/result types so TRC can swap the port.

## Stop

Do not start Phase 4+ contracts from Studio — wait for TRC Phase 4–6 schemas.  

## TRC return (2026-12-15)

Studio `0.6.0-phase3-identity-careers` (`0de62cc`) mounted in TRC — see `japa/reports/phase3-acceptance.md`.

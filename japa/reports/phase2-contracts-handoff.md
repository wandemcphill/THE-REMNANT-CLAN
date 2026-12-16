# Phase 2 Contracts — Handoff to Google AI Studio

**From:** TRC / Grok  
**To:** Google AI Studio JAPA builders  
**Date:** 2026-12-15  
**Schema:** `japa.phase2.vitals.v1`

## You can start Phase 2 presentation now

Authoritative contracts are published in the TRC repo:

| Artifact | Path |
| --- | --- |
| Contract doc | `docs/engineering/JAPA_PHASE2_STATE_CONTRACTS.md` |
| Types + decay + apply | `src/lib/japa/phase2/` |
| Food + gym catalogues | `src/lib/japa/phase2/catalogues.ts` |
| Host port + interaction IDs | `src/lib/japa/phase2/hostAdapter.ts` |
| Reference apply (pure) | `src/lib/japa/phase2/applyAction.ts` |
| Tests | `src/lib/japa/phase2/phase2.test.ts` |

## What to build

1. Vitals HUD (7 needs) using `deriveLocomotionModifiers`.
2. Bind Phase 1 interactions → Phase 2 actions (stove, counter, bed, + shower + gym spots).
3. City menus from `listFoodForCity` / `listGymForCity` (Lagos / London / Atlanta).
4. Call `JapaPhase2HostPort.applyDailyLifeAction` with `expectedRevision` (handle `revision_conflict`).

## What not to invent

- Vital decay formulas or thresholds  
- Food / gym item IDs  
- Currency or wallet hooks  
- Server-authoritative outcomes on the client as final truth  

## Temporary prediction

Until `/api/japa/vitals` ships, use `applyDailyLifeActionLocal` for local prediction; keep the same request/result types so TRC can swap the port.

## Stop

Do not start Phase 3 contracts from Studio side — wait for TRC biography/career schemas.

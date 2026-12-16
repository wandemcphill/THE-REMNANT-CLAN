# JAPA Phase 8 — Civic Standing, Safety, Ageing & Legacy

**Schema:** `japa.phase8.consequences.v1` · **Path:** `src/lib/japa/phase8/` · **Status:** ACCEPTED / MOUNTED (Studio `c03f5ed`)

The package is Studio's implementation (supersedes TRC's initial draft's infraction-log model with civic case templates, community services and safety courses).

## Scope boundary
Non-graphic civic consequences only: hearing room, community service, lawful safety/preparedness training. **Zero money fines**, no Coin/wallet/raffle, no violent or weapon instruction. Adult-only (>= 18).

## Rules to preserve
- Permanent retirement / canonical legacy archive requires an explicit confirmation with `confirmPermanent: true`; it is irreversible across reload.
- Life-stage progression is exposed in the HUD slice (`toPhase8HudSlice`).

## Host port
`JapaPhase8HostPort`: `loadConsequencesState`, `applyPhase8Action`, `listCivicCaseTemplates(cityId)`, `listCommunityServices(cityId)`, `listSafetyCourses()`.
TRC wrapper: `src/lib/japa/trcPhase8HostPort.ts` (`local_predictive`, mirrors to saveBlob `phase8Consequences`; HTTP route `/api/japa/consequences` pending).

## Studio UI
`ConsequencesPanel` (key `I`), 3D west-promenade Civic & Legacy Pavilion. Interactions: `japa:{city}:{district}:consequences:civic_desk | safety_kiosk | legacy_desk`.

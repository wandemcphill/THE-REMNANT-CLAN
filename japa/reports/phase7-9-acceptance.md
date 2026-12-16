# JAPA Phase 7–9 acceptance (TRC mount)

**Date:** 2026-12-16 · **Studio:** `wandemcphill/JAPA@7fa5c0c` (initial mount at `c03f5ed`, traffic upgrade pulled after) · **Module:** `1.0.0-phase9-complete`

## Mounted
- `src/lib/japa/phase7|8|9/` replaced with Studio packages (imports remapped to `@/`).
- `src/games/japa/studio/**` refreshed from Studio `src/japa` (adds `VenturesPanel`, `ConsequencesPanel`, `ProductionPanel`, new 3D terminals, weather/heat-haze).
- `TrcPhase7HostPort`, `TrcPhase8HostPort`, `TrcPhase9HostPort` added; wired in `JapaGameClient` alongside Phase 2–6 ports. All `local_predictive`, mirrored into saveBlob (`phase7Ventures`, `phase8Consequences`, `phase9Production`).
- Model refs: 42 `/japa/models/*.glb` references, 0 missing.

## Automated checks
| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `vitest src/lib/japa` (Phases 2–9 + bridge) | 14 files / 50 tests pass; combined run 22 files / 94 tests |
| `vitest src/games/japa` (Studio sim) | 8 files / 44 tests pass (incl. `trafficAraVehicles.test.ts`) |

Test conversion: Phase 7–9 tests use a local `assert` shim over vitest `expect`; Studio sim tests import `./vitestAssert` (TRC shim). Re-apply both after each pull (node:test → vitest). Also fixed two `expect(x).toBe(y, msg)` calls in Phase 4/6 tests.

## Vehicle upgrade follow-up (7fa5c0c)
Ambient traffic now hydrates to cached Ara 3D vehicle clones matching the drivable fleet (danfo, bus, keke, saloon, SUV, muscle), with handling profile chosen per asset and shared-mesh disposal safeguards. Pulled files: 	rafficManager.ts, raVehicleBridge.ts, JapaEngine.ts, sim/trafficAraSpecs.ts, sim/trafficAraVehicles.test.ts. The older proof-game pipeline assets (public/japa/runtime/global/*) remain unused by /japa.

## Isolation review
No Coin, wallet, raffle, salary, tuition, price or money-fine fields in Phase 7–9 lib code (only comments and negative assertions). Telemetry consent default OFF. Permanent retirement requires `confirmPermanent`.

## Not verified
- Visual/in-browser pass at `/japa` (auth-gated; owner to check panels `U` / `I` / `O` and the three new 3D terminals).
- No HTTP authority: `/api/japa/ventures`, `/consequences`, `/production` do not exist yet. Cross-phase `context` for Phase 7 is client-supplied until server-side re-derivation exists.
- Mint GLBs still ~33 MB uncompressed.

## Follow-ups (TRC)
1. HTTP routes + `trc_authoritative` ports for Phases 2–9.
2. Server-side re-derivation of Phase 7 `context`.
3. Moderation backend for Phase 8 safety reports and Phase 9 feedback; telemetry sink honouring consent.
4. Asset compression.

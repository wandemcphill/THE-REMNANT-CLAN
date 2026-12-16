# JAPA Phase 7–9 contracts handoff (for AI Studio)

TRC has authored the Phase 7–9 contracts as one batch. Build the three phases together, against these packages, then export with a `JAPA_BUILD_STATUS.md` report.

## Packages (authoritative; copy into Studio's `src/lib/japa/`)
| Phase | Path | Schema |
| --- | --- | --- |
| 7 | `src/lib/japa/phase7/` | `japa.phase7.ventures.v1` |
| 8 | `src/lib/japa/phase8/` | `japa.phase8.consequences.v1` |
| 9 | `src/lib/japa/phase9/` | `japa.phase9.production.v1` |

Each has `types.ts`, `catalogues.ts`, `applyAction.ts`, `hostAdapter.ts`, `index.ts`, `phaseN.test.ts`. Docs: `docs/engineering/JAPA_PHASE{7,8,9}_STATE_CONTRACTS.md`.

## Studio deliverables
- `JapaWorldModule` accepts `phase7HostPort`, `phase8HostPort`, `phase9HostPort` (optional; fall back to `LocalPredictivePhaseNHostPort`).
- Phase 7 UI: property board, venture counter, travel terminal (use existing GLB props; Ara 3D only for characters/vehicles).
- Phase 8 UI: civic desk, hearing room, service board, safety kiosk, legacy desk, life-stage HUD. Non-graphic. Permanent actions need an explicit confirmation dialog that sets `confirmPermanent`.
- Phase 9 UI: settings menu (audio, quality, accessibility, content comfort), telemetry consent prompt (default off), notice board, world-character cards (follow/meet), feedback kiosk, launch-readiness view.
- HUD slices: `toPhase7HudSlice`, `toPhase8HudSlice`, `toPhase9HudSlice`.
- Keep the `src/games/japa/studio/**` import style (`../lib/japa/...`); TRC remaps on mount.

## Hard rules
No TRC Coin, wallet, raffle, salary, tuition or money fines. Adult-only (>= 18). Soft ledgers only. Do not change contract shapes; request changes from TRC instead.

## Cross-phase context (Phase 7)
Pass `context: { careerStanding, credentialIds, favorBalance }` from Phase 3/6 state on Phase 7 requests; TRC will re-derive server-side.

## TRC mount (after Studio ships)
Pull and remap imports, convert tests to vitest, add `TrcPhase7..9HostPort` mirroring into saveBlob (`phase7Ventures`, `phase8Consequences`, `phase9Production`), wire into `JapaGameClient`, write acceptance report.

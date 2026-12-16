# JAPA ↔ Google AI Studio Compatibility Manifest

**Version:** 1.0.0-phase9-complete (Studio `7fa5c0c`) / TRC mount  
**Status:** ACCEPTED — Phase 0–9 handoff from https://github.com/wandemcphill/JAPA  
**Visual acceptance:** pending owner pass at `/japa` for Phases 7–9 (automated checks green)  
**Handoff evidence:** `japa/reports/studio-phase7-9-handoff.md`, `japa/reports/phase7-9-acceptance.md`

## Live TRC mount

| Item | Value |
| --- | --- |
| Host route | `/japa` (auth-gated, TRC AppShell) |
| Module | `src/games/japa/studio/JapaWorldModule.tsx` |
| Host adapter | `TrcJapaHostAdapter` + `TrcPhase2`…`TrcPhase9HostPort` (local predictive until HTTP ports) |
| Runtime | Three.js `0.187` WebGL2 + Ara 3D Gen `0.29` |
| Units | Metres, +Y up, −Z North, pivots bottom-center (`y = 0`) |
| Cities | Lagos, London, Atlanta (`tokyo` coming soon in Studio catalogue) |
| World models | `/japa/models/quaternius/*`, `/japa/models/mint/*` |
| Persistence | `saveBlob` mirrors: studioSave / phase2Vitals / phase3Identity / phase4Relationships / phase5Social / phase6Shared / phase7Ventures / phase8Consequences / phase9Production |
| Economy | Soft ledgers only: **Favor**, **Venture Equity**, **Support Units**, civic/legacy standing — no TRC Coin / wallet / raffle / salary / tuition / money fines |
| Telemetry | Opt-in, default OFF |
| Vehicles | Parked/drivable and ambient traffic both use cached Ara 3D vehicle clones (procedural rig as instant fallback); concurrency cap 2 (1 on software WebGL) |

## Interim proof (retained)

`src/games/japa/JapaProofGame.tsx` + `ProofSceneController` remain as a fallback/dev proof. Production `/japa` mounts the Studio module.

## Input map (Studio)

| Action | Binding |
| --- | --- |
| Move / drive | WASD / arrows · Shift sprint |
| Interact | E |
| Camera cycle | V |
| Vitals HUD | N |
| Identity & career | J |
| Relationships | B |
| Phone | K |
| Shared events & Favor | G |
| Property, ventures & migration | U |
| Civic, safety & legacy | I |
| Settings, notices & readiness | O |
| Character panel | C |
| Environment | L |
| Travel | T |
| Mute | M |
| Pause / close panel | Esc / P |

## Performance notes

- Mint GLBs under `/japa/models/mint` are ~33 MB uncompressed — candidate for later Draco/meshopt + texture compress via JAPA asset pipeline.
- Shared-VRAM: Studio tags cached clones `userData.sharedAssetMesh = true`; district/interior dispose skips them.

## Non-goals (unchanged)

- Authoritative TRC Coin, salary, tuition, or wallet rails
- Separate login outside TRC
- Real HTTP authority for Phases 2–9 (ports stay `local_predictive` until routes ship)

# JAPA ↔ Google AI Studio Compatibility Manifest

**Version:** 0.9.0-phase4-6-social-favor (Studio) / TRC mount  
**Status:** ACCEPTED — Phase 0–6 handoff from https://github.com/wandemcphill/JAPA  
**Visual acceptance:** **PASS** (vitals + identity + relationships + phone + soft Favor at `/japa`)  
**Handoff evidence:** `japa/reports/studio-phase4-6-handoff.md`

## Live TRC mount

| Item | Value |
| --- | --- |
| Host route | `/japa` (auth-gated, TRC AppShell) |
| Module | `src/games/japa/studio/JapaWorldModule.tsx` |
| Host adapter | `TrcJapaHostAdapter` + `TrcPhase2`…`TrcPhase6HostPort` (local predictive until HTTP ports) |
| Runtime | Three.js `0.187` WebGL2 + Ara 3D Gen `0.29` |
| Units | Metres, +Y up, −Z North, pivots bottom-center (`y = 0`) |
| Cities | Lagos, London, Atlanta (`tokyo` coming soon in Studio catalogue) |
| World models | `/japa/models/quaternius/*`, `/japa/models/mint/*` |
| Persistence | `saveBlob` mirrors: studioSave / phase2Vitals / phase3Identity / phase4Relationships / phase5Social / phase6Shared |
| Economy | Soft **Favor** only — no TRC Coin / wallet / raffle / salary |

## Interim proof (retained)

`src/games/japa/JapaProofGame.tsx` + `ProofSceneController` remain as a fallback/dev proof. Production `/japa` mounts the Studio module.

## Input map (Studio)

| Action | Binding |
| --- | --- |
| Move / drive | WASD / arrows · Shift sprint |
| Interact | E |
| Camera cycle | V |
| Character panel | C |
| Environment | L |
| Travel | T |
| Mute | M |
| Pause | Esc / P |

## Performance notes

- Mint GLBs under `/japa/models/mint` are ~33 MB uncompressed — candidate for later Draco/meshopt + texture compress via JAPA asset pipeline.
- Shared-VRAM: Studio tags cached clones `userData.sharedAssetMesh = true`; district/interior dispose skips them.

## Non-goals (unchanged)

- Authoritative TRC Coin, salary, tuition, or wallet rails
- Separate login outside TRC
- Phase 7–9 (await TRC contracts)

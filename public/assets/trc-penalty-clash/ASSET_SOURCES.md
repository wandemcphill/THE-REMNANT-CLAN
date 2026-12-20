# TRC Penalty Clash - asset sources

Penalty Clash does not ship duplicate binaries. Everything it loads is either an asset already shipped with TRC (same bytes,
referenced in place) or generated at runtime.

| Need | Source | Path / mechanism |
| --- | --- | --- |
| Humanoid characters and locomotion/idle/gesture animations | Mixamo FBX already shipped with TRC, plus the supplied soccer pack | The skinned mesh is still `/assets/mixamo/raw/Idle Transition (1).fbx`. The penalty kick, both diving saves, the body block, the high leap, the keeper idle, and the jog are the animation-only files in `/assets/trc-penalty-clash/motions/`. |
| Stadium | Stadium GLBs already shipped with TRC | `/assets/world/sports/soccer-stadium.glb`, `/assets/world/sports/small-football-stadium.glb` |
| Pitch, goal, net, ball skins, kit colours, crowd, lighting, time-of-day/season variants | Procedural Three.js geometry, canvas textures | built in code (`stadium/`, `characters/`, `engine/`) |
| Trophy and ceremony effects | Procedural geometry and particles | built in code |
| Audio | Procedural Web Audio (no audio files) | built in code; mute persisted in localStorage |

## Known notes (verified)

- All 7 dedicated soccer motion clips (`soccer-penalty-kick.fbx`, `keeper-idle.fbx`, `keeper-dive-left.fbx`, `keeper-dive-right.fbx`, `keeper-body-block.fbx`, `keeper-leap.fbx`, `jog-forward.fbx`) are tracked under `public/assets/trc-penalty-clash/motions/` and wired into `MixamoAssetManifest.ts`.
- The shared 65-bone skinned base character (`/assets/mixamo/raw/Idle Transition (1).fbx`) and all active locomotion/gesture clips are allowlisted and tracked in Git so CI and deployed builds load both footballers cleanly.
- No runtime asset is fetched from an external URL.

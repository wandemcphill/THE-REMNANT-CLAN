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

## Known gaps (not faked)

- There is no dedicated Mixamo kick, dive, save, celebrate or defeat FBX in the repository. The scene drives the existing
  skeletons procedurally (run-up, swing, dive, reactions) on top of the shipped idle/locomotion clips.
- No unlicensed third-party textures, models or sounds were added. No runtime asset is fetched from an external URL.
- Danfo's runtime is not modified; Penalty Clash only reads the shared static files.

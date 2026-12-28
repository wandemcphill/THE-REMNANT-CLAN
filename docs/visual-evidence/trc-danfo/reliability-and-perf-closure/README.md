# TRC Danfo — Multiplayer Reliability, Character LOD & 3-Account Completion Evidence

**Branch:** `feat/danfo-playable-release-1`  
**Build & Runtime Tested:** `http://localhost:3005/danfo` (Fresh Next.js `16.4.6` production build, `227/227` routes, zero warnings, zero TypeScript errors)  
**Test Hardware:** `Intel(R) Core(TM) i3-7020U @ 2.30 GHz` (`2C/4T`), `Intel(R) HD Graphics 620` (`1 GB` shared VRAM), `7.9 GB RAM`  
**Historical Evidence Preserved:** `docs/visual-evidence/trc-danfo/batching-races-menus/` and `docs/visual-evidence/trc-danfo/release-hardening-closure/` were **NOT modified**.

## Contact Sheet

![Reliability & Perf Closure Contact Sheet](contact_sheet.png)

## Captured Steps & Proofs

1. **`01_preset_ultra_low_gameplay.png`** — Live authenticated moving yellow Danfo on **`Ultra-Low`**: **`0` `SkinnedMesh`es** (down from `176`), **`192` draw calls**, **`573,909` tris**, `pixelRatio: 0.68` (`866×429`), `6.4–9.5 avg FPS` (`83.4–99.9 ms` p50).
2. **`02_preset_low_gameplay.png`** — Live moving Danfo on **`Low`**: **`21` `SkinnedMesh`es** (-88%), **`205` draw calls**, **`631,959` tris**, **`9.6–10.2 avg FPS`**, `108 MB` JS heap.
3. **`03_graphics_presets_ui.png`** — New 4-tier Graphics Quality Preset selector (**`Ultra-Low | Low | Medium | High`**) inside Operations Hub → Settings.
4. **`04_race_created_and_joined.png`** — Player A created durable race room **`AH7TEJ`** (`Ojota Motor Park → Anthony Village`, `5,800 m`) and Player B joined by code inside the game UI (`NET: ONLINE`, `LIVE SERVER`, both `[LIVE PLAYER]`).
5. **`05_driving_repositioned_hud.png`** — Player B driving white/red Korope (`16 km/h`, `4%` wear) with `ROOM AH7TEJ · ONLINE · RACING` live sync HUD clear of top-right toolbar buttons.
6. **`06_spectator_live_fresh_camera.png`** — Player C locked into **`READ-ONLY SPECTATOR CAMERA`** (`Controls locked · cannot steer or mutate earnings`, **`Local 3D pose rendering (server-synced · not video stream)`**), showing **`LIVE (4s–6s)`** freshness badges for both Player A and Player B!

## Complete 3-Account Race Completion & Security Verification (`verification_meta.json`)

- **Direct Authenticated JWT RLS + RPC Checks (`8/8` blocked):**
  - `trc_danfo_races`: `INSERT → 42501`, `UPDATE → 42501`, `DELETE → 42501`
  - `trc_danfo_race_participants`: `INSERT → 42501`, `UPDATE → 42501`, `DELETE → 42501`
  - `public.trc_danfo_apply_race_progress(...)` RPC: direct authenticated `EXECUTE → 42501`
  - `SELECT` on `trc_danfo_races`: `true`
- **Adversarial & Idempotency Live API Probes (`AH7TEJ`):**
  - Invalid vehicle (`flying_tank`) → **`400`**
  - Non-host start → **`403`** · Host start → **`200`**
  - Off-road coordinate spoof (`posZ: 1200`) → **`422`**
  - Stationary distance-claim cheat (same `posX/posZ`, claiming `+120 m`) → **`422`**
  - Progress while disconnected → **`409`**
  - Spectator progress mutation attempt → **`403`**
  - Idempotent duplicate `txId` / `progressSeq` replay → **`200`** (`idempotentReplay: true`, zero state mutation)
  - Post-finish duplicate finish attempt → **`200`** (`duplicateFinishIdempotent: true`, immutable `finished_at`)
  - *Note on `teleportStatus: 200` in raw JSON:* `pageB`'s own browser loop submitted `progressSeq: 1` during the 4.2 s post-start wait before the test probe sent `progressSeq: 1`, so the server returned an idempotent no-op replay (`0` distance change; Player B still took 32 paced ticks to finish).
- **Both Human Players Finished & Persisted in Supabase Postgres:**
  - **`#1 Danfo QA Rival`** (`finished: true`, `distanceRemainingM: 0`, `finishedAt: 2026-12-28T04:44:34.321685+00:00`, `lastProgressSeq: 91`, `tries: 32`)
  - **`#2 Tunde QA`** (`finished: true`, `distanceRemainingM: 0`, `finishedAt: 2026-12-28T04:47:00.253551+00:00`, `lastProgressSeq: 40`, `tries: 29`)
  - **`persistedDbStatus`: `"completed"`**
  - **Host Room Cleanup:** `POST delete → 200`, `GET ?roomCode=AH7TEJ → 404`, **`leftoverDbRowsCount: 0`**
  - **TRC Wallets Unchanged:** `a: true, b: true, c: true`

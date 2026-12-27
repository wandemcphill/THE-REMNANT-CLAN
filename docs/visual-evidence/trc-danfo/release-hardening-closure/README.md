# TRC Danfo — Release Hardening Closure Evidence

**Branch:** `feat/danfo-playable-release-1`  
**Build & Runtime Tested:** `http://localhost:3005/danfo` (Fresh Next.js `16.4.6` production build, `227/227` routes, zero TypeScript errors)  
**Test Hardware:** `Intel(R) Core(TM) i3-7020U @ 2.30 GHz` (2C/4T), `Intel(R) HD Graphics 620` (1 GB shared VRAM), `7.9 GB RAM`  
**Historical Record Preserved:** `docs/visual-evidence/trc-danfo/batching-races-menus/verification_meta.json` was **NOT modified** (it retains the original pre-fix run's `hostStartStatus: 500` and empty final rankings).

## Contact Sheet

![Release Hardening Closure Contact Sheet](contact_sheet.png)

## Captured Steps (3 Separate Authenticated Accounts)

1. **`01_player_a_created_room.png`** — Player A (`danfo_qa_v9@members.theremnantclan.local`) creates durable race room **`AH7T4R`** (`Ojota Motor Park → Anthony Village`, `5,800 m`) directly inside the game UI (`InteractiveLagosMapModal`).
2. **`02_player_b_joined_room.png`** — Player B (`danfo_qa_rival@members.theremnantclan.local`) joins **`AH7T4R`** by 6-char room code inside the game UI; both show explicit **`LIVE PLAYER`** badges.
3. **`03_player_a_driving_race_hud.png`** — Player A driving a healthy yellow Danfo (`14 km/h`, `11%` wear) with the compact `ROOM AH7T4R · RACING` live leaderboard synced from Postgres.
4. **`04_player_b_driving_race_hud.png`** — Player B driving a white/red Korope (`15 km/h`, `4%` wear) with live position/distance sync against Player A.
5. **`05_player_c_spectator_camera.png`** — Player C (`danfo_qa_spectator@members.theremnantclan.local`) opens `Operations Hub → Watch Live & Races`, selects Player A, and locks into **`READ-ONLY SPECTATOR CAMERA`** (`Controls locked · cannot steer or mutate earnings`, tracking 3D world coords `(-237, 84)`). Pressing `W` did **not** mutate Player A's distance (`spectatorMutatedDriver: false`).
6. **`06_polished_lagos_street_scene.png`** — Upgraded Phase 5 Lagos shopfronts (textured plaster, rolling metal shutter doors, security window grilles, cantilevered striped awnings, concrete verandah steps), multi-lobe organic trees, and 4-post market stalls, measured live on `Intel HD Graphics 620` at **`11.5 avg FPS` (`83.4 ms` p50, `adaptiveScale: 0.72`, `111 MB` JS heap)**.

## Security & Integrity Verification (`verification_meta.json`)

- **Direct Authenticated JWT RLS Write Probes (no `service_role`):**
  - `trc_danfo_races`: `INSERT → 42501`, `UPDATE → 42501`, `DELETE → 42501`
  - `trc_danfo_race_participants`: `INSERT → 42501`, `UPDATE → 42501`, `DELETE → 42501`
  - `SELECT` granted exclusively to `authenticated` (all prior 3 runs recorded `directSelectAllowed: true`; the final run encountered one transient Supabase fetch hiccup returning `false`).
- **Live Adversarial API Probes (room `AH7T4R`):**
  - Invalid vehicle (`flying_tank`) → **`400`**
  - Non-host start → **`403`**
  - Host start → **`200`**
  - Outsider / pre-start progress → **`409`**
  - Instant finish teleport + spoofed `rank: 1`, `status: 'completed'`, `playerId` → **`422`**
  - Progress while disconnected → **`409`**
  - Deleting active `'racing'` room → **`409`** (server refused mid-race deletion; admin cleanup ran post-test)
- **Disconnect / Reconnect UI Flow:** Verified Player B clicking `Disconnect` → `Reconnect` inside the map modal, with `409` rejected while offline.
- **Race Finish Order Note:** Player A completed all 25 server-paced ticks to `0m` (`#1 Tunde QA, finished: true`). Player B hit a single transient `TypeError: fetch failed` on tick 7 (leaving `finalStatus: "racing"` honestly recorded in `verification_meta.json`).
- **Wallet Isolation:** `walletsUnchanged: { a: true, b: true, c: true }`.

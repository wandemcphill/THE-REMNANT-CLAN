# TRC Danfo — Dual Driving Modes, Interactive Lagos Map & Real Conditions Evidence

**Branch:** `feat/danfo-playable-release-1`  
**Protected Baseline:** V9 (`oshodi_core_lagos_world_v9.blend`, `public/assets/world/oshodi_v9/`) — untouched.  
**Test GPU:** `Intel(R) HD Graphics 620` (Microsoft Edge WebGL, authenticated `/danfo`).  
**QA Safety:** Reused `danfo_qa_v9@members.theremnantclan.local` on `jjpuqygbteoqeutgvuab.supabase.co` (**zero** balance/wallet/ledger mutations).

## What Was Delivered
1. **Dual Driving Modes (`AUTO-DRIVE` & `SELF-DRIVE`):**
   - `AUTO-DRIVE`: `DRIVE`/`STOP` toggle, `-`/`+` cruising speed target (`15–75 km/h`), waypoint steering along active route, traffic-light & lead-vehicle braking, flood-closure safe stop.
   - `SELF-DRIVE`: Full manual WASD/touch controls preserved, upcoming turn instruction & ETA, off-route detection helper (`detectOffRoute`).
2. **Interactive Lagos Map Modal (`InteractiveLagosMapModal.tsx`):**
   - Destination search, origin/destination picker, clickable SVG nodes over the real V9 road graph (zero extra WebGL context overhead).
   - **Fastest**, **Shortest**, and **Low-Traffic / Shortcut** route comparison.
   - Toggleable **Traffic**, **Potholes & Roadworks**, and **Flooding (%)** overlays.
   - Honest **`SIMULATED TRAFFIC`** badge + separate **Game Clock** vs **Traffic Updated** timestamps.
3. **Traffic Provider Audit (`trafficProvider.ts`):**
   - **TRC Simulated Lagos Traffic:** `ACTIVE` (`SIMULATED`) — default, zero external cost/latency.
   - **TomTom Traffic Flow / Routing:** `KEY_REQUIRED` (`HISTORICAL` / `LIVE`) — adapter ready when `TOMTOM_API_KEY` is supplied.
   - **Mapbox Traffic Vector / Matrix:** `KEY_REQUIRED` (`LIVE`) — requires `NEXT_PUBLIC_MAPBOX_TOKEN`.
   - **Waze for Cities:** `PARTNERSHIP_REQUIRED` (`LIVE`) — requires approved municipal/partner agreement.
   - **Google Maps Platform:** `RESTRICTED_TOS` — not blended with custom Three.js map.
4. **Road Conditions & Seasonal Calendar (`roadConditions.ts`, `lagosCalendar.ts`):**
   - Independent 30-day Lagos seasonal cycle: **Dry Season** (Days 1–12), **Rainy Season** (Days 13–24), **August Break** (Days 25–30).
   - Models potholes, damaged asphalt, uneven roads, roadworks, flooded roads, and temporary flood closures affecting speed, tyre wear, suspension bounce, fuel consumption, and route weights.
5. **Lagos Road Challenge (`roadChallengeService.ts`):**
   - Point-to-point racing presets aligned strictly to the connected road graph (`Ikorodu Rd → Yaba`, `Ikorodu Rd → Oyingbo`, `Oyingbo → Victoria Island`, `Ojota → Anthony`).
   - Synchronised start seed, rival AI alternate-route ETA simulation, live `RACE You: Xm vs Opponent: Ym` HUD banner, and winner detection.

## Verification Results
- **Vitest (`src/games/trc-danfo/tests/`):** **29 / 29 passed** (`dualModeAndConditions.test.ts` 5/5, `v5Integration.test.ts` 8/8, `core.test.ts` 16/16).
- **Production Build (`npm run build`):** **Passed** (225 routes, 0 TypeScript errors).
- **Authenticated Live Gameplay (`verify_dual_modes.mjs`):** **`0` console errors**; verified live AUTO-DRIVE accelerating on its own (`19 → 32 KM/H · GEAR 2`), Interactive Map route selection, and live Lagos Road Challenge ETA banner.

## Screenshots
- `01_self_drive_hud.png` — SELF-DRIVE mode bar + `Dry Season · SIMULATED` badge.
- `02_interactive_lagos_map.png` — Interactive Lagos Map modal with overlays, route options, honest `SIMULATED TRAFFIC` badge, and Road Challenge launcher.
- `03_auto_drive_active.png` — AUTO-DRIVE actively driving (`19 KM/H · GEAR 2`) along selected Fastest Route.
- `04_road_challenge_active.png` — Active Lagos Road Challenge (`32 KM/H · - 52 km/h + · RACE You: 33m vs Babatunde Express: 1m`).
- `05_auto_drive_stopped.png` — AUTO-DRIVE cleanly stopped (`DRIVE` ready).

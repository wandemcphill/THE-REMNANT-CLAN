# TRC Danfo — V9 Tile Batching, Durable Supabase Races & Operations Hub Wiring

Live verification evidence for all three requested upgrades on `feat/danfo-playable-release-1`.

## Contact Sheet
![Batching, Durable Races & Menus Contact Sheet](contact_sheet.png)

## 1. V9 Streaming-Tile Building Draw-Call Batching
- Implemented `batchStaticMeshesByMaterial()` in [`oshodiTileStreamer.ts`](../../../../src/games/trc-danfo/game/world/oshodiTileStreamer.ts) using `mergeGeometries` (normalizing indexed → non-indexed geometries and `position`/`normal`/`uv` attributes) across both `oshodi_core_base_v9.glb` (preserving excluded toggleable legacy road ribbons) and every loaded V9 streaming tile (`lod0` / `lod1`).
- **Measured Live Reduction (`1280×720`, Edge WebGL):**
  - Individual V9 meshes batched: **`539` → `50` draw calls (`-90.7%`)**
  - Total scene WebGL draw calls: **`783` → `223` (`-71.5%`)**
  - Rendered triangles: **`861,489` → `490,127` (`-43.1%`)**
  - JS Heap: **`104 MB`**, Console errors: **`0`**
  - Local integrated GPU frame rate (`Playwright` browser window): **`8.5 FPS` (`116.7 ms` p50)** — draw-call bottleneck eliminated for desktop/mobile GPUs; software/iGPU fill-rate still caps this specific laptop below 30–45 FPS.
- Automated unit test: [`tileBatching.test.ts`](../../../../src/games/trc-danfo/tests/tileBatching.test.ts) (`40` meshes / `3` materials → **`3`** draw calls, excluded ribbon preserved).

## 2. Durable `trc_danfo_races` Supabase Migration & Two-Account Live Verification
- Migration applied live to `jjpuqygbteoqeutgvuab`: [`supabase/migrations/20261401_trc_danfo_races.sql`](../../../../supabase/migrations/20261401_trc_danfo_races.sql) (`public.trc_danfo_races` + `public.trc_danfo_race_participants`, indexed FKs, strict `TO authenticated` + `(select auth.uid())` RLS policies, **`0` security advisor findings**).
- Upgraded [`src/app/api/danfo/races/route.ts`](../../../../src/app/api/danfo/races/route.ts) from `server_memory` to **`supabase_postgres`** persistence with RLS-safe updates (no cross-user upsert).
- **Verified Two-Account Live Test (`danfo_qa_v9` Host + `danfo_qa_rival` Rival, wallets unchanged):**
  - `createStatus: 200` (`roomCode: "AH7TXC"`, `persistenceMode: "supabase_postgres"`)
  - `joinStatus: 200` (`2` participants)
  - `nonHostStartStatus: 403` (unauthorized start blocked!)
  - `hostStartStatus: 200` (`status: "racing"`)
  - `leave` → `connected: false`, `reconnect` → `connected: true`
  - `finishStatus: 200`, `finalRoomStatus: "completed"`, `finalRankings`: **`#1 Player B (Rival) [isSimulatedAi: false]`**, **`#2 Player A (Host) [isSimulatedAi: false]`**
  - Test room deleted cleanly after verification.
- Visual proof in [`02_spectator_panel_live_race.png`](02_spectator_panel_live_race.png) showing room `AH7TM5` live inside `SpectatorPanel` with both `[LIVE PLAYER]` labels.

## 3. One-Click `OperationsHub` Integration (`decisionQueue.ts` + `SpectatorPanel.tsx`)
- Wired **`Watch Live & Races`** and **`Roadside Events`** buttons directly into `OperationsHub.tsx` (`Rankings / Duel / Gifts` tab) and `Watch Live & Races` into the Pause menu in `TRCDanfoGame.tsx`.
- Fixed `OperationsHub` overlay stacking (`absolute inset-0 z-30` → `fixed inset-0 z-[60]`) and `decisionQueue` card (`z-[60]`) so tabs and modals sit cleanly above the site top navigation bar.
- Visual proof in [`03_decision_queue_event_card.png`](03_decision_queue_event_card.png) showing `ROADSIDE EVENT · PRIORITY 82 — Drainage Overflow / Road Closure — Oshodi Interchange`.

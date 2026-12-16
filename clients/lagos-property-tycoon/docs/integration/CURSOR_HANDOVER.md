# TRC Lagos Property Tycoon — Cursor Integration & Handover Guide

## 1. Overview & Architecture
**TRC Lagos Property Tycoon** is built with strict separation between:
- **Presentation Layer**: Godot 4.3+ (GDScript only, zero C#) 3D Lagos board, theatrical event director, dynamic traffic gridlock, dual prisons (Kirikiri + Ikoyi), Yellow Danfo & White Korope transit cinematics, blinking red/blue Police Checkpoints, Agbero Union toll gates, 5-tier buildings, physical utility props, spectator cameras, and React/Three.js web integration preview.
- **Authoritative Game Logic & Economy Layer**: Encapsulated behind `GameServiceAdapter` (Godot) and `TRCProductionAdapter` (React/TypeScript). Local play uses `LocalSimulationAdapter` (`res://scripts/demo/local_simulation_adapter.gd` and `src/engine/localSimulationAdapter.ts`) purely for deterministic offline demo/QA.

**Critical Financial Rule**: Real TRC Coin balances, match entry fees, prize pools, top-ups, rent settlements, and gift charges are **never** mutated authoritatively client-side. All currency actions emit typed `GameActionRequest` intents and wait for signed, versioned `PropertyGameData` snapshots from the TRC platform backend.

## 2. Project Directory Map
### Godot 4 Source (`/godot_project/`)
- `project.godot` — Godot 4.3 GL Compatibility config, autoloads `TrcWebBridge` and `QualitySettings`.
- `export_presets.cfg` — HTML5 Web and Android ARM64 export presets.
- `scenes/main/LagosPropertyTycoonRoot.tscn` — Root coordinator scene.
- `scenes/city_board/LagosCityBoard.tscn` — 32-tile 3D Lagos miniature circuit across 12 districts.
- `scenes/properties/PropertyPlot.tscn` — 5-tier building upgrade plot + 5 physical utility props (Solar, Generator, Borehole/Tank, Waste, Estate Security).
- `scenes/vehicles/YellowDanfo.tscn` & `WhiteKorope.tscn` — Prison transport vehicles.
- `scenes/prisons/KirikiriPrison.tscn` & `IkoyiPrison.tscn` — Dual Lagos prison compounds.
- `scenes/checkpoints/PoliceCheckpoint.tscn` & `AgberoTollGate.tscn` — Real alternating red/blue `OmniLight3D` police barrier and informal Agbero toll gate.
- `scenes/events/*.tscn` — Theatrical staging scenes for Omo Onile, Agbero, Lagos Babe Tax, Ileya (3D ram), Christmas (3D cow & chicken), Owambe Party, and Utility Wahala.
- `scenes/traffic/TrafficGridlockOverlay.tscn` — Dynamic physical vehicle queues in Lekki, Apapa, Victoria Island, Third Mainland Bridge, and Ikeja.
- `scenes/ui/GameHUD.tscn`, `scenes/rooms/RoomSetupUI.tscn`, `scenes/tournament/TournamentCentreUI.tscn`, `scenes/spectator/SpectatorPanelUI.tscn`.
- `scripts/` — 21 modular GDScript controllers covering bridge, adapter, demo simulation, presentation, board, properties, construction, theatrical events, seasonal scheduler, Danfo/Korope transport, police/Agbero checkpoints, traffic gridlock, prisons, economy HUD, rooms, 32-player tournament, spectator/chat/gifts, and unanimous pause/resume.
- `data/` — 16 authoritative JSON catalogues synced with `src/data/`.
- `assets/` — 22 generated binary glTF 2.0 `.glb` models and 10 synthesized `.wav` sound effects (`tools/build_binary_assets.py`).

### React Web Wrapper & 3D Preview (`/src/`)
- `src/components/LagosPropertyTycoonVisual.tsx` — Exact TRC wrapper component signature:
  ```tsx
  <LagosPropertyTycoonVisual
    data={propertyGameData}
    lowData={false}
    muted={false}
    onGameAction={(action) => trcBackend.dispatch(action)}
  />
  ```
- `src/scene/LagosBoardEngine.ts` & `src/scene/lagosGeometry.ts` — Interactive Three.js WebGL preview of the 3D Lagos board, Danfo/Korope transit, blinking police checkpoints, traffic queues, 5-tier buildings, and 8 camera presets.
- `src/engine/productionAdapter.ts` — Production adapter template ready for Cursor backend wiring (WebSocket/REST + snapshot reconciliation).
- `src/engine/localSimulationAdapter.ts` — Deterministic Mulberry32 simulation with FNV-1a state hashing for standalone testing.

## 3. Game Systems Implemented
1. **12 Lagos Districts & 20 Properties**: Victoria Island, Ikoyi, Lekki, Lagos Island, Ikeja, Yaba, Surulere, Apapa, Ajah, Epe, Badagry, Eko Atlantic across residential, commercial, industrial, waterfront, and mixed-use tiers.
2. **5-Tier Development & Utilities**: Vacant Plot -> Lagos Bungalow -> Lekki Duplex -> Commercial Plaza -> Eko Atlantic Skyscraper, plus physical 3D Solar Array, Backup Generator, Borehole & Water Tank, Waste Unit, and Estate Security that mitigate NEPA/Water/LAWMA/Omo Onile penalties.
3. **3 Economy Modes & 2 Completion Objectives**:
   - `FRIENDLY` (virtual practice funds, zero TRC Coin risk)
   - `EQUAL_CAPITAL` (fixed equal TRC Coin buy-in, no mid-match top-ups)
   - `CAPITALIST` (server-authorised TRC Coin top-ups & higher stakes)
   - `TIMED_CHAMPIONSHIP` (server clock countdown, highest net worth wins) and `BANKRUPTCY_CHAMPIONSHIP` (last solvent tycoon wins).
4. **Dual Prisons & Transport Cinematics**:
   - **Kirikiri Prison** -> **Yellow Lagos Danfo Bus** (`YOU HAVE BEEN SENT TO KIRIKIRI!`)
   - **Ikoyi Prison** -> **White Lagos Korope Bus** (`YOU HAVE BEEN SENT TO IKOYI PRISON!`)
   - Driven by `data/prisons/prison_config.json` and `data/prisons/prison_transport_config.json`.
5. **Theatrical Lagos Events & Seasonal Scheduler**:
   - 30 unique events including 8 Omo Onile Wahala variations, Agbero Wahala & Union Toll Gates, Lagos Babe Tax, Family Tax — Ileya (3D ram), Family Tax — Christmas (3D cow & chicken), Festive Owambe Party, and NEPA/Water/LAWMA/Estate/Road events.
   - `seasonal_event_scheduler.gd` reads strictly from `data/events/seasonal_event_schedule.json` and the server UTC timestamp in `PropertyGameData.serverTimestampUtc` (never local OS clock).
6. **Dynamic Traffic Gridlock & Police Checkpoints**:
   - Physical vehicle queues restrict movement across congested districts.
   - Police checkpoints alternate real red and blue point lights with stop barriers and compliance/fine options.
7. **Property Trading, Rooms, 32-Player Cup, Spectators, Chat, Gifts & Unanimous Pause**:
   - Multi-property + cash trade negotiations.
   - Public, Private, and Invite-Only rooms (2–6 players).
   - 32-entrant multi-table bracket (8 tables -> 4 semis -> Final).
   - 8 spectator cameras with private financial/negotiation details hidden.
   - Separated Player Chat and Spectator Chat channels.
   - Cosmetic TRC Gift Animation Engine hooks (`SEND_COSMETIC_GIFT`).
   - Full Unanimous Pause & Resume state machine (`PAUSE REQUESTED` -> `UNANIMOUS PAUSE CONFIRMED` -> `WAITING FOR PLAYERS` -> `ALL PLAYERS READY` -> `GAME RESUMED`) displaying snapshot version and state hash.

## 4. Web Embedding Bridge (`TrcWebBridge`)
When exported from Godot 4 to HTML5 Web:
- Host page pushes snapshots via `window.trcGodotPushSnapshot(jsonString)`.
- Host page updates runtime flags via `window.trcGodotSetOptions({ lowData, muted, reducedMotion })`.
- Godot emits formal `GameActionRequest` JSON payloads to `window.trcOnGameAction(jsonString)`.
- `LagosPropertyTycoonVisual.tsx` mirrors this exact contract so Cursor can swap between the Three.js lightweight preview and the compiled Godot WebAssembly canvas without changing React props.

## 5. Boundary: Completed Here vs Cursor Backend Integration
### Completed in This Package
- Complete Godot 4 GDScript architecture, 21 scripts, 21 `.tscn` scenes, `project.godot`, and `export_presets.cfg`.
- 22 valid binary `.glb` 3D models, 10 `.wav` sound effects, and 16 shared JSON data catalogues.
- Full React + TypeScript + Three.js interactive preview with deterministic local simulation and unit tests.
- Complete Ara3DGen character manifest and licence register.

### Remaining Work for Cursor / TRC Backend Team
1. **Authoritative Backend Wiring**: Implement REST/WebSocket transport inside `TRCProductionAdapter` (`src/engine/productionAdapter.ts`) and `GameServiceAdapter` (`godot_project/scripts/network_adapter/game_service_adapter.gd`) to connect to TRC Matchmaking, Wallet/Ledger, Tournament Scheduler, and Chat microservices.
2. **Ara3DGen Character Import**: Download the CC0 rigged character `.glb` packs from `https://ara3dgen.com/` listed as `PENDING_DOWNLOAD` in `docs/assets/ARA3DGEN_CHARACTER_MANIFEST.json`, place them in `godot_project/assets/characters/`, and let Godot 4 import their Mixamo-compatible skeletons/animations.
3. **Godot 4 Editor Verification & Export**: Open `/godot_project/project.godot` in Godot 4.3+, verify `.glb` auto-imports and scene bindings, run runtime QA on desktop/web/Android, and export HTML5 (`Web`) / Android (`APK/AAB`) builds using `export_presets.cfg`.

## 6. Known Limitations & Honest Environment Notes
- The AI Studio container does **not** have the `godot4` or `blender` binaries installed. Therefore, `.tscn` scene parsing and GDScript runtime execution inside Godot Engine have **not** been executed here; they must be verified in Godot 4.3+ Editor after export.
- All 22 `.glb` models and 10 `.wav` files were programmatically generated as valid binary glTF 2.0 and PCM WAV assets via `tools/build_binary_assets.py`.
- Ara3DGen character packs require interactive browser export from `https://ara3dgen.com/` and remain honestly marked `PENDING_DOWNLOAD`.

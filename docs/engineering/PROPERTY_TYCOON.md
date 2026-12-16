# TRC Lagos Property Tycoon — Engineering Record

Branch: `feat/lagos-property-tycoon`. This document is the audit baseline (Stage 1) and is extended
into the final status report (Stage 10). Every status below is evidence-based; "NOT VERIFIED" means
it was not executed in this environment.

## 1. Source package

`C:\Users\ayomc\Desktop\FOR TRC\trc-lagos-property-tycoon.zip` (223 entries, 2.3 MB), extracted to a
scratch directory outside the repo. It is an AI Studio scaffold with two halves:

| Half | Location in ZIP | Nature |
| --- | --- | --- |
| Godot 4.3 project | `godot_project/` | 39 small GDScripts (~25 KB total), 34 scenes, 22 procedural placeholder GLBs, 10 synthesized WAVs, 16 JSON catalogues, docs |
| Three.js/React preview | `src/` | Vite preview app with a 62 KB **client-side** `LocalSimulationAdapter` that contains the only real game rules |

The TS preview app is not shipped. Only its rules and the JSON catalogues were reused (ported into
the server engine and re-verified by tests).

## 2. Baseline validation (Godot 4.3.stable, headless, run on this machine)

* Godot 4.3.stable.official.77dcf97d8 installed under `C:\Users\ayomc\tools\godot` (outside repo).
* `godot --headless --import` on the untouched project: **exit 0, no errors**.
* Load-all harness over every `.gd` / `.tscn` (43 files): all load and instantiate. The only compile
  failure is `Identifier not found: TrcWebBridge`, which is an artefact of `--script` mode (autoloads
  are not registered); it compiles under the normal scene run.
* The ZIP's own acceptance report states the Godot runtime was **never executed** (`REQUIRES_GODOT_EDITOR`).
  That claim is now disproved only to the extent above: it imports and loads; behaviour was never tested.

## 3. True feature matrix of the ZIP (before this work)

| Required feature | ZIP state | Evidence |
| --- | --- | --- |
| Authoritative server engine | **Missing** — rules exist only in a client-side TS demo adapter | `localSimulationAdapter.ts` |
| Godot network adapter | **Stub** — returns a rejection | `game_service_adapter.gd` |
| Secure bridge | **Unsafe** — `postMessage(..., '*')`, sends client-supplied `actorId` | `trc_web_bridge.gd` |
| Board (32 tiles, 12 districts) | Data complete; Godot controller 1.9 KB, scene 2 KB | `board_config.json`, `lagos_board_controller.gd` |
| Properties (20) and tiers (0-4) | Data complete; `PropertyPlot` node 2.4 KB | `property_catalogue.json` |
| Yellow Danfo -> Kirikiri, White Korope -> Ikoyi | Data complete; cinematic = a single tween on one model, no doors/stages | `prison_transport_cinematic.gd` (1.7 KB) |
| Police checkpoint, blinking red/blue | Config only; controller 0.9 KB | `police_checkpoint_controller.gd` |
| Agbero toll gate (3D) | Config only; controller is 340 bytes, emits one signal | `agbero_checkpoint_controller.gd` |
| Omo Onile events | 8 events in catalogue; no Godot theatre | `event_catalogue.json` |
| Dynamic traffic | 5 zones in data; overlay scene 437 B; no persistence | `traffic_event_config.json` |
| Seasonal obligations | Schedule is round-rotation only; no server clock, no duplicate guard | `seasonal_event_schedule.json` |
| Three economy modes | Data only; no ledger | `room_rules.json` |
| Timed/Bankruptcy championships | Implemented in client demo adapter only | adapter |
| Tournament (32) | Static demo bracket, advanced by a demo button | adapter |
| Rooms, public/private/invite | Data and demo form only | `RoomSetupUI.tscn` |
| Pause/resume (unanimous) | Demo adapter can auto-approve everyone (`approveAllDemo`) | adapter |
| Chat / spectators / gifts | Demo arrays; gifts flagged `isSimulatedDemo` | adapter |
| Characters | `PENDING_DOWNLOAD` (ara3dgen); none shipped | `ASSET_INVENTORY.md` |
| Models | 22 procedural GLBs, 3-18 KB each (placeholder quality) | `assets/` |
| Tests | One client-side Vitest file for the demo adapter; zero Godot tests | `localSimulationAdapter.test.ts` |

## 4. Resulting work plan

1. Pure TypeScript authoritative engine, registered as Arena game type `property_tycoon`, reusing the
   existing orchestrator, `trc_arena_*` tables, events log and Supabase realtime.
2. Godot client rebuilt into real controllers; it renders server snapshots and emits **intents only**.
3. Identity is derived server-side from the Supabase session. A client-supplied actor id is never trusted.
4. Ledger integration for the real-value modes is built behind `TRC_PROPERTY_TYCOON_REAL_VALUE`
   (ships `0`). Friendly mode is fully playable with no TRC Coin involvement.

(Sections 5+ — architecture, API, test results, deployment status, blockers — are added as each
stage lands.)

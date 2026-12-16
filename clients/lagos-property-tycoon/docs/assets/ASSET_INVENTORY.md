# TRC Lagos Property Tycoon — Asset Inventory

All asset statuses below are reported accurately. Generated binary `.glb` and `.wav` assets exist on disk in `/godot_project/assets/` and require Godot 4.3+ Editor import. Ara3DGen rigged character packs require browser download from `https://ara3dgen.com/`.

## 1. Generated 3D Models (Binary glTF 2.0 `.glb`) — `AVAILABLE_GENERATED`
*(Godot import status: `PENDING_GODOT_IMPORT`)*

| Asset Path | Category | Status |
|---|---|---|
| `res://assets/vehicles/yellow_danfo.glb` | Kirikiri Prison Transport | `AVAILABLE_GENERATED` |
| `res://assets/vehicles/white_korope.glb` | Ikoyi Prison Transport | `AVAILABLE_GENERATED` |
| `res://assets/vehicles/police_patrol_van.glb` | Checkpoint Vehicle | `AVAILABLE_GENERATED` |
| `res://assets/vehicles/lagos_sedan.glb` | Traffic Gridlock Queue | `AVAILABLE_GENERATED` |
| `res://assets/buildings/lagos_bungalow.glb` | Tier 1 Building | `AVAILABLE_GENERATED` |
| `res://assets/buildings/lekki_duplex.glb` | Tier 2 Building | `AVAILABLE_GENERATED` |
| `res://assets/buildings/vi_office_tower.glb` | Tier 3 Commercial | `AVAILABLE_GENERATED` |
| `res://assets/buildings/eko_atlantic_skyscraper.glb` | Tier 4 Skyscraper | `AVAILABLE_GENERATED` |
| `res://assets/buildings/apapa_warehouse.glb` | Industrial Property | `AVAILABLE_GENERATED` |
| `res://assets/prisons/kirikiri_prison.glb` | Dual Prison (Kirikiri) | `AVAILABLE_GENERATED` |
| `res://assets/prisons/ikoyi_prison.glb` | Dual Prison (Ikoyi) | `AVAILABLE_GENERATED` |
| `res://assets/checkpoints/police_checkpoint.glb` | Police Checkpoint + Lights | `AVAILABLE_GENERATED` |
| `res://assets/checkpoints/agbero_toll_gate.glb` | Agbero Union Toll Gate | `AVAILABLE_GENERATED` |
| `res://assets/utilities/solar_array.glb` | Utility Infrastructure | `AVAILABLE_GENERATED` |
| `res://assets/utilities/backup_generator.glb` | Utility Infrastructure | `AVAILABLE_GENERATED` |
| `res://assets/utilities/water_borehole_tank.glb` | Utility Infrastructure | `AVAILABLE_GENERATED` |
| `res://assets/utilities/waste_unit.glb` | Utility Infrastructure | `AVAILABLE_GENERATED` |
| `res://assets/city_models/festive_ram.glb` | Ileya Family Tax Prop | `AVAILABLE_GENERATED` |
| `res://assets/city_models/festive_cow.glb` | Christmas Family Tax Prop | `AVAILABLE_GENERATED` |
| `res://assets/city_models/festive_chicken.glb` | Christmas Family Tax Prop | `AVAILABLE_GENERATED` |
| `res://assets/city_models/owambe_stage.glb` | Owambe Party Prop | `AVAILABLE_GENERATED` |
| `res://assets/city_models/third_mainland_bridge.glb` | Lagos Lagoon Landmark | `AVAILABLE_GENERATED` |

## 2. Generated Audio Clips (PCM `.wav`) — `AVAILABLE_GENERATED`

| Asset Path | Event Trigger | Status |
|---|---|---|
| `res://assets/audio/dice_roll.wav` | Turn dice roll | `AVAILABLE_GENERATED` |
| `res://assets/audio/cash_chime.wav` | Rent / purchase / reward | `AVAILABLE_GENERATED` |
| `res://assets/audio/danfo_horn.wav` | Kirikiri Danfo transit | `AVAILABLE_GENERATED` |
| `res://assets/audio/korope_horn.wav` | Ikoyi Korope transit | `AVAILABLE_GENERATED` |
| `res://assets/audio/police_siren.wav` | Police checkpoint arrival | `AVAILABLE_GENERATED` |
| `res://assets/audio/traffic_honk.wav` | District gridlock alert | `AVAILABLE_GENERATED` |
| `res://assets/audio/construction_hammer.wav` | Building tier upgrade | `AVAILABLE_GENERATED` |
| `res://assets/audio/owambe_drum.wav` | Owambe / Festive events | `AVAILABLE_GENERATED` |
| `res://assets/audio/prison_gate_clang.wav` | Prison arrival lockup | `AVAILABLE_GENERATED` |
| `res://assets/audio/ui_click.wav` | HUD control confirmation | `AVAILABLE_GENERATED` |

## 3. Ara3DGen Rigged Character Packs — `PENDING_DOWNLOAD`
See `docs/assets/ARA3DGEN_CHARACTER_MANIFEST.json` for full Nigerian attire, Mixamo rig, and animation specifications across all 13 character packs (`ara3d_tycoon_tunde` through `ara3d_npc_family_owambe_crowd`). All 13 packs are currently `PENDING_DOWNLOAD` from `https://ara3dgen.com/` (CC0 exported assets).

## 4. Data Catalogues (`.json`) — `AVAILABLE_GENERATED`
All 16 JSON catalogues are synchronized between `/src/data/` and `/godot_project/data/`.

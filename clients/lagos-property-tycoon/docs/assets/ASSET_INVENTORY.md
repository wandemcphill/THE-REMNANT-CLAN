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
| `res://assets/audio/ui_confirm.wav` | HUD control confirmation / turn action | `AVAILABLE_GENERATED` |
| `res://assets/audio/property_purchase.wav` | Rent / property purchase / reward | `AVAILABLE_GENERATED` |
| `res://assets/audio/danfo_horn.wav` | Kirikiri Danfo transit | `AVAILABLE_GENERATED` |
| `res://assets/audio/korope_engine.wav` | Ikoyi Korope transit | `AVAILABLE_GENERATED` |
| `res://assets/audio/police_checkpoint_siren.wav` | Police checkpoint arrival | `AVAILABLE_GENERATED` |
| `res://assets/audio/traffic_gridlock.wav` | District gridlock alert | `AVAILABLE_GENERATED` |
| `res://assets/audio/construction_site.wav` | Building tier upgrade | `AVAILABLE_GENERATED` |
| `res://assets/audio/owambe_celebration.wav` | Owambe / Festive events | `AVAILABLE_GENERATED` |
| `res://assets/audio/prison_arrival.wav` | Prison arrival lockup | `AVAILABLE_GENERATED` |
| `res://assets/audio/lagos_street_ambience.wav` | Lagos city street ambience bed | `AVAILABLE_GENERATED` |

## 3. Ara3DGen Rigged Character Packs — `PENDING_DOWNLOAD`
See `docs/assets/ARA3DGEN_CHARACTER_MANIFEST.json` for full Nigerian attire, Mixamo rig, and animation specifications across all 13 character packs (`ara3d_tycoon_tunde` through `ara3d_npc_family_owambe_crowd`). All 13 packs are currently `PENDING_DOWNLOAD` (absent from `clients/lagos-property-tycoon/assets/characters/`); board tokens currently render as documented procedural `CylinderMesh` pawns until packs are acquired and re-exported with Godot 4.3.

## 4. Data Catalogues (`.json`) — `AVAILABLE_GENERATED`
All 16 JSON catalogues are synchronized between `/src/data/` and `/godot_project/data/`.

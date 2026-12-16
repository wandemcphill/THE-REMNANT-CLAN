# JAPA Asset Integration Contract (Gemini / Danfo)

**Version:** 1.0.0  
**Module:** `src/lib/japa/contract.ts`

## Where approved assets live

| Kind | Path |
| --- | --- |
| Runtime GLB (served) | `/japa/runtime/...` → `public/japa/runtime/` |
| Collision meshes | `/japa/collisions/...` (optional) |
| LOD variants | listed on the asset record `lod.levels` |
| Source originals | `japa/staging/` (not served; gitignored) |
| Provenance | `src/lib/japa/catalog/approved.catalog.json` |

## Resolve by stable ID

```ts
import { resolveAsset, tryResolveAsset, resolveCityCollection } from '@/lib/japa';

const asset = resolveAsset('japa.furniture_appliance.chair_01');
// asset.runtimeUrl → '/assets/japa/runtime/global/furniture_appliance/...'

const soft = tryResolveAsset('japa.missing');
// { ok: false, code: 'not_found' | 'quarantined' | 'unavailable' }
```

Never hardcode Poly Haven download URLs in game code.

## Flags Gemini must read from the record

- `flags.drivable` — intended as a player/AI vehicle mesh
- `flags.hasInterior` — building/interior enterable content
- `flags.animated` — contains animation clips
- `lod.available` / `lod.levels`
- `collision.available` / `collision.path`
- `cityTags` — `global` and/or city ids (`lagos`, …)

Helpers: `assetIsDrivable`, `assetHasInterior`, `assetHasLod`, `assetHasCollision`, `assetIsAnimated`.

## City collections

```ts
import { getCity, resolveCityCollection, listCityRoster } from '@/lib/japa';

const lagos = getCity('lagos');
const assets = resolveCityCollection('lagos');
```

City geography configs live under `src/lib/japa/cities/`. Geographic OSM pipelines are separate from visual assets.

## Missing / unavailable assets

| Condition | Behaviour |
| --- | --- |
| Unknown ID | `AssetNotFoundError` / `tryResolve` → `not_found` |
| Quarantine / awaiting review / rejected | `AssetQuarantinedError` / `quarantined` |
| Approved but no runtime URL | treated as unavailable / quarantined |

Scenes must fall back to procedural placeholders or skip placement—never crash the host TRC shell.

## Gameplay vs visual

- Vehicle handling / seats: `src/lib/japa/gameplay/vehicleDefs.ts` → `modelAssetId`
- Building rooms / entrances: `src/lib/japa/gameplay/buildingDefs.ts` → exterior/interior/collision IDs

A mesh ID is not a complete gameplay object.

## Danfo adapter

`src/lib/japa/danfoAdapter.ts` loads approved JAPA IDs through `GLTFLoader` without requiring Gemini to know the ingest pipeline.

Note: `src/games/trc-danfo` is currently a Windows junction into the sibling DANFO APP tree. Keep the adapter in TRC-owned `src/lib/japa/` so imports resolve inside this repository. Existing hardcoded Danfo catalogs remain until individually migrated.

# JAPA Asset Expansion Plan

## Pilot status (2026-12-15)

Track **approved** catalogue counts (not downloads).

| Category | Pilot approved (approx.) | Expansion target |
| --- | --- | --- |
| Vehicles / transport | 5 (Quaternius CC0 generics) | 20–30 |
| Buildings / architecture | 2–3 modular components | 30–40 |
| Road / infrastructure | 1+ barriers; Surulere kit quarantined | 20–30 |
| Interior / furniture | 8+ furniture/appliance | 30–40 |
| Environment / street | trees/plants + lamps/benches/signs | 20–30 |

Functional gaps after pilot:

- Drivable Lagos-specific commercial fleet (danfo/keke/korope) — licence clearance on inherited GLBs
- Enterable furnished interiors — Surulere LivedIn variants or new CC0 packs
- Modular road junction kit as approved runtime GLBs
- Collision meshes and LOD2/LOD3 variants

## Clearance backlog

1. Inherited Danfo fleet/house GLBs → file per-asset licence evidence, then promote selectively
2. Surulere Melange pack → confirm commercial redistribution; convert priority FBX→GLB
3. Mixamo → confirm Adobe terms for TRC distribution path (characters, not environment)

## Next free sources (no purchase)

- Poly Haven models API (`User-Agent: TRC-JAPA/1.0`)
- Quaternius CC0 packs (official site or permitted CC0 mirrors such as codepawl/quaternius-glb engine tier)
- Additional CC0 publishers only after per-asset evidence is stored under `japa/evidence/`

Mint / Fab: research only until an explicitly free, commercially usable SKU is approved for download without purchase.

## Hosting proposal

While the approved set is ~tens of MB, keep runtime GLBs in `public/japa/` and git.

When the approved set exceeds comfortable git size (~200–500 MB):

- Use existing Cloudflare R2 / S3 client (`@aws-sdk/client-s3`) with prefix `japa/runtime/`
- Do **not** use Supabase `trc-media` (image/video MIME allowlist, 80 MB object cap)
- Keep provenance JSON and licence evidence in git; binaries on object storage
- Cost/access: reuse TRC upload credentials; public-read for runtime URLs; write via server/CI only

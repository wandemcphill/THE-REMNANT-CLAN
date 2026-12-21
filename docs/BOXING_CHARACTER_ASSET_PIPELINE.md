# TRC Boxing Character, Skills and Animation Pipeline

## Fighter model and proportions

The male base is the user's supplied moving MMA fighter, extracted from
`The_MMA_Fighter_rigged_all.zip`. It is imported through Ara's Mixamo-aware
retargeter and exported as `public/assets/boxing/characters/boxer_male_ara.glb`.
The source model's full 69-joint skeleton is retained. The female fighter base
is unchanged.

The runtime scales the 219 cm source rig to the fighter's configured height.
The original high-detail skin texture and cornrows are retained. TRC boxing
gloves and optional hairstyles are attached to the mapped hand/head bones.
The male neck receives a small horizontal-width correction without changing
neck length or moving the head.

## Mixamo sources and final GLB

The repository contains the committed source archives:

- `BOXING SKILLS.zip` — 97 boxing FBX clips.
- `celebrations.zip` — seven victory celebration FBX clips.
- `The_MMA_Fighter_rigged_all.zip` — the supplied moving 69-joint fighter model.

Run the importer from the repository root:

```bash
npm run boxing:mixamo-import
```

It checks every boxing FBX against the 97-entry skill manifest, checks the
seven celebration filenames, retargets the full set onto the supplied MMA rig,
and exports one GLB with all 104 clips. It normalizes Ara's display labels to
the stable runtime IDs under `trc-boxing-mixamo/<clip-id>`.

The build verifies the exact clip inventory, the 69-joint skeleton, and
skeletal channels for punches, blocks, footwork, knockdowns, recoveries and all
seven celebrations. The runtime preparation script repeats the same critical
asset checks before production builds/tests.

The finished GLB is committed at:

`public/assets/boxing/characters/boxer_male_ara.glb`

The original source FBXs remain packaged in the ZIP archives; temporary FBX
extractions and intermediate Ara packs are not emitted to `public/`.

## Skill catalogue and TRC pricing

`src/lib/boxing/mixamo-skill-catalog.ts` classifies all 97 source clips into
attack, combo, defence, footwork, reaction, knockdown, recovery, stance,
entrance and celebration groups. It marks 30 good/exquisite player skills as
purchasable, priced from 1,000 to 5,000 TRC according to tactical impact.
Basic actions are available from fighter creation. Hit reactions, knockdowns,
get-ups, recovery and presentation/idle motions are system animations, not
paid abilities.

The seven separate celebration clips are individual, non-consumable account
unlocks priced at 500 TRC each. Both Memory and Supabase stores validate
celebration ownership before equipping.

Migration
`20261392_trc_boxing_skills_and_celebrations.sql` follows the two base
boxing schema migrations (`20261390` and `20261391`). It seeds the shop
catalogue and updates existing premium-move/celebration prices. Purchases
continue through the existing server-authoritative, idempotent shop RPC and
feature gates.

## Combat controls

Automatic footwork manages distance and circling while manual movement
overrides it. The five target zones are left/right face, left/right ribs and
centre body. Holding a target repeats attacks until release; releasing or
changing target stops the previous repeated action. Available equipped skills
are selected using target compatibility, stamina, power, combination flow,
damage and speed.

Both fighters telegraph their current aim. The CPU can read the player's held
target and cover that zone. The player can guard any one or more of the same
five zones; uncovered areas remain vulnerable. Directional blocks use the
matching high/low and left/right animation where available.

## Main-branch venue integration

The current main-branch ring, spectator crowd, venue lighting and asset
registry are retained. The combat scene passes its active renderer to the
venue loader so the venue's KTX2 textures and meshopt assets initialize
correctly. The same user-supplied 69-joint model is used by the full game and
the fighter preview.

## Verification status

- 97 boxing FBXs and 7 celebration FBXs confirmed in the source archives.
- Combined 24 MB GLB generated and committed with exactly 104 unique clips.
- 69-joint model and action-specific skeletal channels validated.
- Current feature validation run has passed unit tests, TypeScript and all
  four PostgreSQL integrity/replay harnesses; the production build is still
  running on the pre-merge feature head. Re-run full PR validation after the
  main-branch integration commit.
- Visual browser verification of the boxer, neck, transitions, targeting,
  guarding and ring/crowd remains required before merge/deployment.

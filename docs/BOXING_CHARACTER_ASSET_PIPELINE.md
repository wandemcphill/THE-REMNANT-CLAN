# TRC Boxing Character, Skills and Animation Pipeline

## Male boxer and neck proportions

The male fighter is generated from the exact Ara 3D Gen recipe at
`src/games/trc-boxing/characters/ara-mma-fighter.params.json`.

The recipe widens the Ara neck horizontally while keeping the existing head
position and body height. `predev`, `pretest` and `prebuild` run
`scripts/assets/prepare-boxing-assets.mjs`, which generates the 69-bone Ara
model at:

`public/assets/boxing/characters/boxer_male_ara.glb`

The female base model is unchanged. The male runtime uses the exported source
height (219 cm) to scale the boxer to each fighter's configured height. The
original high-detail skin texture is retained and TRC's separate boxing gloves
are attached to the hand bones.

## Mixamo sources and final GLB

Keep both source ZIPs private and out of Git:

- `scripts/assets/source/boxing/BOXING SKILLS.zip` — 97 source FBX clips.
- `scripts/assets/source/boxing/CELEBRATIONS.zip` (or the original lowercase `celebrations.zip`) — seven post-fight celebration FBXs.

The import command is:

```bash
npm run boxing:mixamo-import
```

It rebuilds the static Ara base, extracts the two archives to a temporary
folder, and retargets the full set onto the Ara skeleton with the installed
Ara 3D Gen CLI. It writes one final character GLB with all 104 animations
(97 boxing + 7 celebrations). It only replaces the model after validating:

- all 97 source boxing clips and all seven celebration clips were imported;
- all 104 animation entries survived GLB export;
- all action-critical jab, hook, combination, body punch, block, pivot,
  defensive reaction, knockdown, get-up and recovery clips exist;
- their tracks animate the expected arm, hand, head, spine, hip and leg bones.

Raw FBXs and the intermediate Ara pack are neither copied into `public/` nor
committed. Only the combined character+animation GLB belongs in the public
asset directory. The source ZIP directory is git-ignored and must stay so.

## Skill catalogue and TRC pricing

`src/lib/boxing/mixamo-skill-catalog.ts` classifies all 97 source clips into
attack, combo, defence, footwork, reaction, knockdown, recovery, stance,
entrance and celebration groups. It marks 30 good/exquisite player skills as
purchasable, priced from 1,000 to 5,000 TRC according to their intended tactical
impact. Basic actions are available from fighter creation. Hit reactions,
knockdowns, get-ups, recovery and presentation/idle motions are system
animations, not paid abilities.

The seven separate celebration clips are individual, non-consumable account
unlocks priced at 500 TRC each. A member can equip an owned victory animation
to each fighter. Both the Memory and Supabase stores validate the celebration
inventory before allowing an equip change.

Migration `20261221014511_trc_boxing_skills_and_celebrations.sql` seeds the shop
catalogue and updates the existing premium-move/celebration prices. Purchases
continue through the existing server-authoritative, idempotent shop RPC.
The normal shop feature gates remain in place; this migration does not turn on
live purchasing or bypass TRC Admin transaction verification.

## Combat controls

The player has optional automatic footwork for preferred distance and light
circling; manual movement overrides it. The secondary upper-body target panel
lets the player hold one of five zones (left/right face, left/right ribs or
centre body) to repeat attacks until release. Available equipped skills are
selected using skill category, power, combination flow, stamina and the
skill's stamina cost/damage/speed profile. If the player guards, the held
attack pauses.

Both fighters advertise their current aim zone. The CPU may read the player's
held aim and cover that zone. The player can hold a guard over any one or more
of the same five zones; exposed zones remain hittable. Blocking plays the
matching high/low and left/right Mixamo block when present.

## Runtime loading and verification status

`FighterRigBuilder` and `BoxingClipLibrary` share a GLTF cache so the model
and the embedded animation clips can be read from the same GLB. Runtime
requires the complete 104-clip pack and validates that every mapped shop skill
clip exists before it becomes active. Existing TRC animation clips remain the
fallback when the optional source ZIPs are not present during local/CI setup.

**Important:** the retargeting pipeline and runtime integration are committed,
but the combined 104-clip GLB has not yet been generated and committed to this
branch. The archive uploads in ChatGPT are not automatically copied into the
repository's git-ignored source folder. Do not claim that Mixamo motion is
playing in production until an asset maintainer runs the command with both
private ZIPs, commits the generated GLB, and the subsequent CI/build/browser
playback checks pass.

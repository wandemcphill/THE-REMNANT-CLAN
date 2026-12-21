# TRC Boxing Character Asset Pipeline

The male fighter model is generated from the Ara 3D Gen recipe at
`src/games/trc-boxing/characters/ara-mma-fighter.params.json`.

The `predev` and `prebuild` npm hooks run
`scripts/assets/generate-boxing-fighter.mjs`, which invokes the repository's
existing `ara3d` dependency and writes:

`public/assets/boxing/characters/boxer_male_ara.glb`

The checked-in recipe is the same character definition supplied by the user,
with the embedded fingerless MMA gloves removed so the game's boxing glove
props can be attached, and built-in animations disabled. The generated male
model is expected to use the Ara game rig, T-pose bind and 219 cm source height.
The runtime scales it to each fighter's configured height, preserves its
original 2K skin texture, keeps its baked cornrows when selected, and otherwise
attaches the selected modular hair. The existing female boxer model is unchanged.

The GLB is generated in the build workspace rather than checked into Git.
A clean build therefore needs network access on the first Ara cache population.
Set `TRC_REBUILD_BOXING_FIGHTER=1` to force regeneration.

The user's separate Mixamo FBX collection has not yet been imported into the
production animation packs. Existing boxing animation packs remain active
until those source clips are added, mapped, and validated in the game.

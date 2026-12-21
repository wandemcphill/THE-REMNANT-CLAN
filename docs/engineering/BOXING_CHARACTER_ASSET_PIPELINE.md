# TRC Boxing Character Asset Pipeline

The male fighter model is generated from the Ara 3D Gen recipe at
`src/games/trc-boxing/characters/ara-mma-fighter.params.json`.

The `predev` and `prebuild` npm hooks run
`scripts/assets/generate-boxing-fighter.mjs`, which invokes the repository's
existing `ara3d` dependency and writes:

`public/assets/boxing/characters/boxer_male_ara.glb`

The generated male model is expected to use the Ara game rig (Mixamo bone
names), T-pose bind, and 219 cm source height. The runtime scales it to each
fighter's configured height, preserves its original 2K skin texture, keeps its
baked cornrows when selected, and otherwise attaches the selected modular hair.
The existing female boxer model is unchanged.

The build creates the GLB locally in the build workspace rather than storing a
large generated binary in Git. A clean build therefore needs network access on
the first Ara cache population. Set `TRC_REBUILD_BOXING_FIGHTER=1` to force a
regeneration when debugging the recipe.

The separate user-supplied Mixamo FBX collection still needs to be imported
into the production animation pack and bound to the combat catalogue before it
replaces the current runtime clips. Skeleton-name compatibility is not by
itself a completed in-game animation validation.

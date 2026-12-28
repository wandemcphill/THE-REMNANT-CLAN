"""
Validate the editable Blender weight-paint workspace emitted on the no-go path.
Run with:
  blender --background artifacts/boxer-finger-weight-paint-workspace.blend \
    --python-exit-code 1 --python blender/boxing/verify_finger_weight_paint_workspace.py
"""

import json
import os
import re
import sys

DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
SIDES = ("Left", "Right")
FINGER_GROUP = re.compile(r"^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)(1|2|3)$")

def fail(message):
    raise RuntimeError(message)


def main():
    scene = bpy.context.scene
    active = bpy.context.view_layer.objects.active
    if active is None or active.type != "MESH":
        fail("The saved workspace does not open with a target mesh active.")
    # Blender's glTF importer may rename the mesh node (for example to
    # "boxer" or "char1"), so identify the high-detail target by its vertex
    # count, retained experimental groups and armature modifier below rather
    # than assuming the original GLB node label survives import.
    if len(active.data.vertices) < 100000:
        fail(
            "The active paint target has only {} vertices; expected the high-detail alternative mesh.".format(
                len(active.data.vertices)
            )
        )

    active_groups = {group.name for group in active.vertex_groups}
    finger_groups = sorted(name for name in active_groups if FINGER_GROUP.match(name))
    if len(finger_groups) != 30:
        fail("Expected 30 target finger vertex groups, found {}.".format(len(finger_groups)))
    missing = sorted(
        side + "Hand" + digit + str(segment)
        for side in SIDES
        for digit in DIGITS
        for segment in (1, 2, 3)
        if side + "Hand" + digit + str(segment) not in active_groups
    )
    if missing:
        fail("The workspace is missing finger groups: " + ", ".join(missing))

    armatures = [obj for obj in scene.objects if obj.type == "ARMATURE"]
    target_armature = next(
        (obj for obj in armatures if len([bone for bone in obj.data.bones if FINGER_GROUP.match(bone.name)]) >= 30),
        None,
    )
    if target_armature is None:
        fail("The target armature with 30 finger bones is missing.")
    if len(target_armature.data.bones) < 54:
        fail("Expected at least 54 target armature bones; found {}.".format(len(target_armature.data.bones)))

    backups = [
        obj for obj in scene.objects
        if obj.type == "MESH" and "ORIGINAL HAND WEIGHTS BACKUP" in obj.name
    ]
    if len(backups) != 1:
        fail("Expected one preserved original-hand-weight backup, found {}.".format(len(backups)))
    backup = backups[0]
    backup_groups = {group.name for group in backup.vertex_groups}
    if any(FINGER_GROUP.match(name) for name in backup_groups):
        fail("Original-hand-weight backup unexpectedly contains experimental finger groups.")
    if not backup.hide_get():
        fail("The original-weight backup should be hidden by default.")

    legacy_objects = [
        obj for obj in scene.objects
        if "boxer_male_base" in obj.name.lower()
    ]
    if not legacy_objects:
        fail("The legacy boxer_male_base reference mesh is missing.")
    if not all(obj.hide_get() for obj in legacy_objects):
        fail("Legacy reference objects should be hidden by default.")

    work_collection = bpy.data.collections.get("TRC FINGER PAINT - TARGET")
    backup_collection = bpy.data.collections.get("REFERENCE - ORIGINAL ALTERNATIVE WEIGHTS")
    legacy_collection = bpy.data.collections.get("REFERENCE - LEGACY FINGER RIG")
    if not work_collection or not backup_collection or not legacy_collection:
        fail("One or more named finger-paint workspace collections are missing.")
    if not backup_collection.hide_viewport or not legacy_collection.hide_viewport:
        fail("Reference collections must be hidden by default.")

    readme = bpy.data.texts.get("TRC_FINGER_WEIGHT_PAINT_README")
    readme_text = readme.as_string().lower() if readme is not None else ""
    validator_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "validate_manual_finger_weights.py")
    if not os.path.isfile(validator_path):
        fail("The fail-closed manual finger-weight validator is missing.")
    if "validate_manual_finger_weights.py" not in readme_text:
        fail("The workspace instructions do not reference the manual finger-weight validator.")
    if "painting guidance" not in readme_text or "quality gate" not in readme_text:
        available_texts = [text_block.name for text_block in bpy.data.texts]
        fail("The TRC finger weight-paint instructions are incomplete. Available text blocks: {}.".format(available_texts))

    if not any(modifier.type == "ARMATURE" for modifier in active.modifiers):
        fail("The active target mesh no longer has its armature modifier.")

    result = {
        "status": "workspace_validated",
        "activeTargetMesh": active.name,
        "activeObjectMode": active.mode,
        "targetFingerVertexGroups": len(finger_groups),
        "targetArmatureBoneCount": len(target_armature.data.bones),
        "targetFingerBones": len([
            bone for bone in target_armature.data.bones
            if FINGER_GROUP.match(bone.name)
        ]),
        "originalWeightBackup": backup.name,
        "originalWeightBackupHidden": backup.hide_get(),
        "legacyReferenceObjectCount": len(legacy_objects),
        "legacyReferenceHidden": all(obj.hide_get() for obj in legacy_objects),
        "workspaceCollections": [
            work_collection.name,
            backup_collection.name,
            legacy_collection.name,
        ],
        "hasWeightPaintInstructions": True,
        "hasManualPaintValidator": True,
        "hasArmatureModifier": True,
    }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    import bpy
    try:
        main()
    except Exception as error:
        print(json.dumps({
            "status": "failed",
            "error": str(error),
        }, indent=2))
        sys.exit(1)

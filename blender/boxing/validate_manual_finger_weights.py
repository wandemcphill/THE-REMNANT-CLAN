"""Validate manually painted TRC alternative-boxer finger weights before export.

Run from the repository root with Blender:
  blender --background artifacts/boxer-finger-weight-paint-workspace.blend \
    --python-exit-code 1 --python blender/boxing/validate_manual_finger_weights.py

A failed quality gate writes a JSON report and deliberately does not export a GLB.
A passing gate writes an isolated review GLB under artifacts/; production assets
and runtime character resolution are never modified.
"""

import argparse
import json
import os
import sys
import traceback

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import rig_alternative_boxer_fingers as rig  # noqa: E402

DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
SIDES = ("Left", "Right")
SEGMENTS = (1, 2, 3)
MIN_GROUP_VERTICES = 3
MIN_GROUP_WEIGHT = 0.05
MIN_ORIGINAL_HAND_WEIGHT = 0.25
MIN_FINGER_COVERAGE = 0.30
WEIGHT_SUM_TOLERANCE = 0.025
MAX_INFLUENCES = 4

DEFAULT_OUTPUT = os.path.join(ROOT, "artifacts", "boxer-rigged-manual-fingers-review.glb")
DEFAULT_REPORT = os.path.join(ROOT, "artifacts", "boxer-rigged-manual-fingers-review-report.json")


def group_weight(vertex, group_index):
    return sum(
        assignment.weight
        for assignment in vertex.groups
        if assignment.group == group_index
    )


def write_report(path, report):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)
        handle.write("\n")


def validate_workspace():
    mesh = bpy.context.view_layer.objects.active
    if mesh is None or mesh.type != "MESH":
        raise RuntimeError("Open the saved hand-paint workspace with its target mesh active.")
    if len(mesh.data.vertices) < 100000:
        raise RuntimeError("Active mesh is not the high-detail alternative target.")
    if not any(modifier.type == "ARMATURE" for modifier in mesh.modifiers):
        raise RuntimeError("Active target mesh has no Armature modifier.")

    armature_modifier = next(
        modifier for modifier in mesh.modifiers if modifier.type == "ARMATURE"
    )
    armature = armature_modifier.object
    if armature is None or armature.type != "ARMATURE":
        raise RuntimeError("Target Armature modifier has no valid armature object.")

    work_collection = bpy.data.collections.get("TRC FINGER PAINT - TARGET")
    if work_collection is None:
        raise RuntimeError("The TRC FINGER PAINT - TARGET collection is missing.")

    backup = next(
        (
            obj for obj in bpy.context.scene.objects
            if obj.type == "MESH" and "ORIGINAL HAND WEIGHTS BACKUP" in obj.name
        ),
        None,
    )
    if backup is None or len(backup.data.vertices) != len(mesh.data.vertices):
        raise RuntimeError("Original hand-weight backup is missing or has different topology.")

    names = [
        side + "Hand" + digit + str(segment)
        for side in SIDES
        for digit in DIGITS
        for segment in SEGMENTS
    ]
    groups = {name: mesh.vertex_groups.get(name) for name in names}
    missing = [name for name, group in groups.items() if group is None]
    if missing:
        raise RuntimeError("Missing target finger groups: " + ", ".join(missing))

    group_coverage = {}
    for name, group in groups.items():
        group_coverage[name] = sum(
            1 for vertex in mesh.data.vertices
            if group_weight(vertex, group.index) >= MIN_GROUP_WEIGHT
        )

    original_groups = {
        side: backup.vertex_groups.get(side + "Hand") for side in SIDES
    }
    if any(group is None for group in original_groups.values()):
        raise RuntimeError("Original-weight backup is missing a LeftHand or RightHand group.")

    hand_coverage = {}
    for side in SIDES:
        original_index = original_groups[side].index
        finger_group_indices = {
            groups[side + "Hand" + digit + str(segment)].index
            for digit in DIGITS
            for segment in SEGMENTS
        }
        hand_vertices = 0
        painted_vertices = 0
        for index, vertex in enumerate(backup.data.vertices):
            if group_weight(vertex, original_index) < MIN_ORIGINAL_HAND_WEIGHT:
                continue
            hand_vertices += 1
            current_vertex = mesh.data.vertices[index]
            if any(
                assignment.group in finger_group_indices
                and assignment.weight >= MIN_GROUP_WEIGHT
                for assignment in current_vertex.groups
            ):
                painted_vertices += 1
        coverage = painted_vertices / max(1, hand_vertices)
        hand_coverage[side] = {
            "originalHandRegionVertices": hand_vertices,
            "fingerWeightedVertices": painted_vertices,
            "fingerCoverage": coverage,
            "passed": hand_vertices > 0 and coverage >= MIN_FINGER_COVERAGE,
        }

    sums = rig.collect_weight_sums(mesh)
    out_of_tolerance = sum(
        1 for value in sums if abs(value - 1.0) > WEIGHT_SUM_TOLERANCE
    )
    max_sum_error = max((abs(value - 1.0) for value in sums), default=0.0)
    max_vertex_influences = max(
        (
            sum(1 for assignment in vertex.groups if assignment.weight > 0.00001)
            for vertex in mesh.data.vertices
        ),
        default=0,
    )

    finger_names = list(groups.keys())
    deformation_tests = rig.test_finger_deformation(mesh, armature, finger_names)
    deformation_failures = [test for test in deformation_tests if not test["passed"]]
    empty_groups = [
        name for name, count in group_coverage.items()
        if count < MIN_GROUP_VERTICES
    ]

    checks = {
        "all30FingerGroupsPresent": not missing,
        "all30FingerGroupsPainted": not empty_groups,
        "bothHandsMeetCoverage": all(value["passed"] for value in hand_coverage.values()),
        "skinWeightsNormalized": out_of_tolerance == 0,
        "maximumFourInfluencesPerVertex": max_vertex_influences <= MAX_INFLUENCES,
        "all10FingerRootsDeformWithinBounds": not deformation_failures,
    }
    report = {
        "status": "passed" if all(checks.values()) else "no_go_manual_paint_required",
        "checks": checks,
        "targetMesh": mesh.name,
        "targetVertexCount": len(mesh.data.vertices),
        "targetArmature": armature.name,
        "targetJointCount": len(armature.data.bones),
        "fingerGroupVertexCounts": group_coverage,
        "emptyFingerGroups": empty_groups,
        "handCoverage": hand_coverage,
        "skinWeightIntegrity": {
            "vertexCount": len(sums),
            "maximumAbsoluteWeightSumError": max_sum_error,
            "verticesOutsideTolerance": out_of_tolerance,
            "tolerance": WEIGHT_SUM_TOLERANCE,
        },
        "influenceIntegrity": {
            "maximumInfluencesOnAnyVertex": max_vertex_influences,
            "maximumAllowedInfluences": MAX_INFLUENCES,
        },
        "deformationTests": deformation_tests,
        "deformationFailures": deformation_failures,
        "thresholds": {
            "minimumHandFingerCoverage": MIN_FINGER_COVERAGE,
            "minimumVerticesPerFingerSegment": MIN_GROUP_VERTICES,
            "minimumWeightPerFingerGroup": MIN_GROUP_WEIGHT,
            "maximumFingerVertexDisplacementMetres": rig.MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES,
            "maximumMeanFingerVertexDisplacementMetres": rig.MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES,
            "maximumInfluencesPerVertex": MAX_INFLUENCES,
            "weightSumTolerance": WEIGHT_SUM_TOLERANCE,
        },
        "productionAssetModified": False,
        "sourceGlbModified": False,
        "reviewGlbExported": False,
    }
    return report, mesh, armature, work_collection


def export_review_glb(mesh, armature, collection, output_path):
    protected_inputs = {
        os.path.realpath(rig.TARGET_GLB),
        os.path.realpath(rig.REFERENCE_GLB),
    }
    if os.path.realpath(output_path) in protected_inputs:
        raise RuntimeError("Review export path must not point at either source GLB.")
    if os.path.exists(output_path):
        raise RuntimeError(
            "Refusing to overwrite existing review GLB: {}. Choose a new output path.".format(output_path)
        )

    if bpy.context.view_layer.objects.active == mesh and mesh.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    exported_objects = list(collection.all_objects)
    if mesh not in exported_objects or armature not in exported_objects:
        raise RuntimeError("The target mesh and armature must both belong to the paint-target collection.")
    for obj in exported_objects:
        if obj.type in {"MESH", "ARMATURE", "EMPTY"}:
            obj.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.context.view_layer.update()

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        use_selection=True,
        export_skins=True,
        export_animations=False,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    if not os.path.exists(output_path) or os.path.getsize(output_path) < 100000:
        raise RuntimeError("Review GLB export is missing or unexpectedly small.")
    exported = rig.parse_exported_glb_skin(output_path)
    return {
        "path": os.path.relpath(output_path, ROOT),
        "bytes": os.path.getsize(output_path),
        **exported,
    }


def parse_arguments():
    raw = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", default=DEFAULT_REPORT, help="JSON diagnostic output path")
    parser.add_argument("--output", default=DEFAULT_OUTPUT, help="New review GLB path; never overwrites an existing file")
    args = parser.parse_args(raw)
    report_path = os.path.abspath(args.report)
    output_path = os.path.abspath(args.output)
    protected_inputs = {
        os.path.realpath(rig.TARGET_GLB),
        os.path.realpath(rig.REFERENCE_GLB),
    }
    if os.path.realpath(report_path) in protected_inputs:
        parser.error("The report path must not point at either source GLB.")
    if os.path.realpath(output_path) in protected_inputs:
        parser.error("The review export path must not point at either source GLB.")
    if os.path.realpath(report_path) == os.path.realpath(output_path):
        parser.error("The report and review GLB must use different output paths.")
    if os.path.exists(report_path):
        parser.error("Refusing to overwrite existing report file: " + report_path)
    if os.path.exists(output_path):
        parser.error("Refusing to overwrite existing review GLB: " + output_path)
    return report_path, output_path


def main():
    report_path, output_path = parse_arguments()
    try:
        report, mesh, armature, collection = validate_workspace()
        if report["status"] == "passed":
            report["export"] = export_review_glb(mesh, armature, collection, output_path)
            report["status"] = "passed_review_glb_exported"
            report["reviewGlbExported"] = True
        else:
            report["reviewGuidance"] = (
                "Do not export this mesh. Correct the listed groups and re-run this validator. "
                "The generated GLB is withheld until every quality gate passes."
            )
        write_report(report_path, report)
        print(json.dumps(report, indent=2))
    except Exception as error:
        failure = {
            "status": "validation_error",
            "error": str(error),
            "traceback": traceback.format_exc(),
            "productionAssetModified": False,
            "sourceGlbModified": False,
            "reviewGlbExported": False,
        }
        write_report(report_path, failure)
        print(json.dumps(failure, indent=2))
        raise


if __name__ == "__main__":
    main()

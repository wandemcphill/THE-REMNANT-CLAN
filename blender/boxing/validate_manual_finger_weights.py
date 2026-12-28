"""Validate manually painted TRC alternative-boxer finger weights before export.

Run from the repository root with Blender:
  blender --background artifacts/boxer-finger-weight-paint-complete.blend \
    --python-exit-code 1 --python blender/boxing/validate_manual_finger_weights.py

To independently re-import and validate an exported review GLB in a fresh scene:
  blender --background --factory-startup --python-exit-code 1 \
    --python blender/boxing/validate_manual_finger_weights.py -- \
    --verify-glb artifacts/boxer-rigged-manual-fingers-review.glb \
    --report artifacts/boxer-rigged-manual-fingers-reimport-report.json

A failed quality gate writes a JSON report and deliberately does not export a GLB.
A passing gate writes an isolated review GLB under artifacts/; production assets
and runtime character resolution are never modified.
"""

import argparse
import json
import math
import os
import sys
import traceback

import bpy
import numpy as np
from mathutils import Vector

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
NEIGHBOR_ISOLATION_TEST_ANGLE = 0.32
MAX_NEIGHBOR_DISPLACEMENT_METRES = 0.0025
MAX_SEAM_WEIGHT_DIFF = 0.005
MIN_BONE_LENGTH_METRES = 0.005
MAX_SPATIAL_FIT_REF_METRES = 0.030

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


def reset_pose_transforms(armature):
    if armature.animation_data:
        armature.animation_data.action = None
    for pb in armature.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def test_hierarchy(armature):
    issues = []
    lengths = {}
    for side in SIDES:
        hand_name = side + "Hand"
        if armature.data.bones.get(hand_name) is None:
            issues.append(f"Missing hand anchor bone: {hand_name}")
            continue
        for digit in DIGITS:
            expected_parent = hand_name
            for segment in SEGMENTS:
                name = f"{side}Hand{digit}{segment}"
                bone = armature.data.bones.get(name)
                if bone is None:
                    issues.append(f"Missing bone: {name}")
                    continue
                if not bone.use_deform:
                    issues.append(f"Bone is non-deforming: {name}")
                actual_parent = bone.parent.name if bone.parent else None
                if actual_parent != expected_parent:
                    issues.append(
                        f"Bone {name} parent is {actual_parent!r}, expected {expected_parent!r}"
                    )
                head_w = armature.matrix_world @ bone.head_local
                tail_w = armature.matrix_world @ bone.tail_local
                length = (tail_w - head_w).length
                lengths[name] = round(length, 5)
                if not math.isfinite(length) or length < MIN_BONE_LENGTH_METRES:
                    issues.append(f"Bone {name} degenerate length: {length:.5f}m")
                expected_parent = name
    scale_ok = all(abs(c - 1.0) < 0.02 for c in armature.scale)
    return {
        "passed": len(issues) == 0,
        "issues": issues,
        "armatureScale": [round(float(c), 6) for c in armature.scale],
        "unitArmatureScale": scale_ok,
        "boneLengthsMetres": lengths,
    }


def evaluated_world_np(mesh):
    """Fast vectorized world-space vertex positions (Nx3 float64) via foreach_get."""
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = mesh.evaluated_get(depsgraph)
    mesh_data = evaluated.to_mesh()
    try:
        n = len(mesh_data.vertices)
        buf = np.empty(n * 3, dtype=np.float32)
        mesh_data.vertices.foreach_get("co", buf)
        pts = buf.reshape((n, 3)).astype(np.float64)
        mw = np.array(evaluated.matrix_world, dtype=np.float64)
        return (pts @ mw[:3, :3].T) + mw[:3, 3]
    finally:
        evaluated.to_mesh_clear()


def test_all_10_roots_fast(mesh, armature, finger_names):
    rest_np = evaluated_world_np(mesh)
    tests = []
    for side in SIDES:
        for digit in DIGITS:
            bone_name = f"{side}Hand{digit}1"
            if bone_name not in finger_names:
                raise RuntimeError(f"Missing finger root bone {bone_name}.")
            pb = armature.pose.bones.get(bone_name)
            if pb is None:
                raise RuntimeError(f"Generated pose bone {bone_name} is missing.")
            digit_groups = [mesh.vertex_groups.get(f"{side}Hand{digit}{s}") for s in SEGMENTS]
            digit_groups = [g for g in digit_groups if g is not None]
            gset = {g.index for g in digit_groups}
            vidxs = np.array([
                v.index for v in mesh.data.vertices
                if any(a.group in gset and a.weight > 0.0001 for a in v.groups)
            ], dtype=np.int32)
            if len(vidxs) < rig.MIN_DEFORMED_VERTICES:
                raise RuntimeError(f"{bone_name} has only {len(vidxs)} assigned vertices.")

            prev_mode = pb.rotation_mode
            prev_rot = tuple(pb.rotation_euler)
            prev_q = tuple(pb.rotation_quaternion)
            pb.rotation_mode = "XYZ"
            bpy.context.view_layer.update()
            m_before = armature.matrix_world @ pb.matrix
            head_before = m_before.translation.copy()
            tail_before = m_before @ Vector((0.0, pb.bone.length, 0.0))

            pb.rotation_euler = (rig.DEFORMATION_TEST_ANGLE, 0.0, 0.0)
            moved_np = evaluated_world_np(mesh)
            m_after = armature.matrix_world @ pb.matrix
            head_after = m_after.translation.copy()
            tail_after = m_after @ Vector((0.0, pb.bone.length, 0.0))

            pb.rotation_euler = prev_rot
            pb.rotation_quaternion = prev_q
            pb.rotation_mode = prev_mode
            bpy.context.view_layer.update()

            deltas = np.linalg.norm(moved_np[vidxs] - rest_np[vidxs], axis=1)
            moved = int((deltas > 0.0001).sum())
            max_d = float(deltas.max())
            mean_d = float(deltas.mean())
            pivot_head = float((head_after - head_before).length)
            pivot_tail = float((tail_after - tail_before).length)
            movement_ok = moved >= rig.MIN_DEFORMED_VERTICES and max_d >= rig.MIN_DEFORMATION_METRES
            bounds_ok = (
                max_d <= rig.MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES
                and mean_d <= rig.MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES
                and pivot_head <= 0.002
                and pivot_tail <= 0.08
            )
            tests.append({
                "side": side,
                "digit": digit,
                "bone": bone_name,
                "rotationRadians": rig.DEFORMATION_TEST_ANGLE,
                "assignedDigitVertices": int(len(vidxs)),
                "boneLengthMetres": round(float((tail_before - head_before).length), 5),
                "posePivotHeadDisplacementMetres": round(pivot_head, 6),
                "posePivotTailDisplacementMetres": round(pivot_tail, 6),
                "expectedRigidTailArcDisplacementMetres": round(
                    float(2.0 * (tail_before - head_before).length * math.sin(rig.DEFORMATION_TEST_ANGLE / 2.0)), 6
                ),
                "movedVertices": moved,
                "maxVertexDisplacementMetres": round(max_d, 6),
                "meanMovedRegionDisplacementMetres": round(mean_d, 6),
                "movementDetected": movement_ok,
                "deformationWithinBounds": bounds_ok,
                "passed": movement_ok and bounds_ok,
            })
    return tests


def test_all_30_segments(mesh, armature):
    """Rotate every single one of the 30 phalanx bones individually and verify bounded motion."""
    rest_np = evaluated_world_np(mesh)
    tests = []
    for side in SIDES:
        for digit in DIGITS:
            for segment in SEGMENTS:
                bone_name = f"{side}Hand{digit}{segment}"
                pb = armature.pose.bones.get(bone_name)
                if pb is None:
                    tests.append({
                        "bone": bone_name, "side": side, "digit": digit, "segment": segment,
                        "passed": False, "error": "missing_pose_bone",
                    })
                    continue

                downstream_groups = [
                    mesh.vertex_groups.get(f"{side}Hand{digit}{s}")
                    for s in range(segment, 4)
                ]
                ds_indices = {g.index for g in downstream_groups if g is not None}
                vidxs = np.array([
                    v.index for v in mesh.data.vertices
                    if any(a.group in ds_indices and a.weight > 0.0001 for a in v.groups)
                ], dtype=np.int32)
                if len(vidxs) < rig.MIN_DEFORMED_VERTICES:
                    tests.append({
                        "bone": bone_name, "side": side, "digit": digit, "segment": segment,
                        "assignedDownstreamVertices": int(len(vidxs)),
                        "passed": False, "error": "insufficient_vertices",
                    })
                    continue

                prev_mode = pb.rotation_mode
                prev_rot = tuple(pb.rotation_euler)
                prev_q = tuple(pb.rotation_quaternion)
                head_before = (armature.matrix_world @ pb.matrix).translation.copy()
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (rig.DEFORMATION_TEST_ANGLE, 0.0, 0.0)
                moved_np = evaluated_world_np(mesh)
                head_after = (armature.matrix_world @ pb.matrix).translation.copy()
                pivot_disp = float((head_after - head_before).length)

                pb.rotation_euler = prev_rot
                pb.rotation_quaternion = prev_q
                pb.rotation_mode = prev_mode
                bpy.context.view_layer.update()

                deltas = np.linalg.norm(moved_np[vidxs] - rest_np[vidxs], axis=1)
                moved = int((deltas > 0.0001).sum())
                max_delta = float(deltas.max())
                mean_delta = float(deltas.mean())
                movement_ok = moved >= rig.MIN_DEFORMED_VERTICES and max_delta >= rig.MIN_DEFORMATION_METRES
                bounds_ok = (
                    max_delta <= rig.MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES
                    and mean_delta <= rig.MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES
                    and pivot_disp <= 0.002
                )
                tests.append({
                    "bone": bone_name,
                    "side": side,
                    "digit": digit,
                    "segment": segment,
                    "assignedDownstreamVertices": int(len(vidxs)),
                    "movedVertices": moved,
                    "pivotHeadDisplacementMetres": round(pivot_disp, 6),
                    "maxVertexDisplacementMetres": round(max_delta, 6),
                    "meanVertexDisplacementMetres": round(mean_delta, 6),
                    "movementDetected": movement_ok,
                    "deformationWithinBounds": bounds_ok,
                    "passed": movement_ok and bounds_ok,
                })
    return tests


def test_neighbor_isolation(mesh, armature):
    """
    Rotating each digit root must NOT drag strongly-owned vertices of any other
    digit on the same hand beyond MAX_NEIGHBOR_DISPLACEMENT_METRES.
    """
    rest_np = evaluated_world_np(mesh)
    results = []
    for side in SIDES:
        digit_core = {}
        digit_group_set = {}
        for digit in DIGITS:
            gset = {
                mesh.vertex_groups[f"{side}Hand{digit}{s}"].index
                for s in SEGMENTS
                if mesh.vertex_groups.get(f"{side}Hand{digit}{s}") is not None
            }
            digit_group_set[digit] = gset
            digit_core[digit] = [
                v.index for v in mesh.data.vertices
                if sum(a.weight for a in v.groups if a.group in gset) >= 0.70
            ]

        for digit in DIGITS:
            bone_name = f"{side}Hand{digit}1"
            pb = armature.pose.bones.get(bone_name)
            if pb is None:
                results.append({"bone": bone_name, "passed": False, "error": "missing_bone"})
                continue
            prev_mode = pb.rotation_mode
            prev_rot = tuple(pb.rotation_euler)
            prev_q = tuple(pb.rotation_quaternion)
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = (NEIGHBOR_ISOLATION_TEST_ANGLE, 0.0, 0.0)
            moved_np = evaluated_world_np(mesh)
            pb.rotation_euler = prev_rot
            pb.rotation_quaternion = prev_q
            pb.rotation_mode = prev_mode
            bpy.context.view_layer.update()

            worst_neighbor = None
            worst_disp = 0.0
            per_neighbor = {}
            self_set = digit_group_set[digit]
            for other in DIGITS:
                if other == digit:
                    continue
                idxs = np.array([
                    vi for vi in digit_core[other]
                    if sum(a.weight for a in mesh.data.vertices[vi].groups if a.group in self_set) < 0.01
                ], dtype=np.int32)
                omax = float(np.linalg.norm(moved_np[idxs] - rest_np[idxs], axis=1).max()) if len(idxs) else 0.0
                per_neighbor[other] = round(omax, 6)
                if omax > worst_disp:
                    worst_disp = omax
                    worst_neighbor = other

            results.append({
                "bone": bone_name,
                "side": side,
                "digit": digit,
                "worstNeighbor": worst_neighbor,
                "maxNeighborDisplacementMetres": round(worst_disp, 6),
                "neighborDisplacementsMetres": per_neighbor,
                "passed": worst_disp <= MAX_NEIGHBOR_DISPLACEMENT_METRES,
            })
    return results


def test_seam_consistency(mesh):
    """Verify coincident glTF UV-seam vertex pairs in both hands share identical weights."""
    finger_indices = {
        g.index for g in mesh.vertex_groups
        if rig.FINGER_PATTERN.match(g.name)
    }
    if not finger_indices:
        return {"passed": False, "seamGroupsChecked": 0, "mismatchedGroups": 0, "maxWeightDiff": 1.0}

    # Gather vertices carrying any finger weight
    buckets = {}
    for v in mesh.data.vertices:
        if any(a.group in finger_indices and a.weight > 0.001 for a in v.groups):
            co = v.co
            key = (int(round(co.x * 20000.0)), int(round(co.y * 20000.0)), int(round(co.z * 20000.0)))
            buckets.setdefault(key, []).append(v.index)

    checked = 0
    mismatched = 0
    max_diff = 0.0
    for idxs in buckets.values():
        if len(idxs) <= 1:
            continue
        checked += 1
        ref_w = {a.group: a.weight for a in mesh.data.vertices[idxs[0]].groups if a.weight > 1e-5}
        group_bad = False
        for vi in idxs[1:]:
            w = {a.group: a.weight for a in mesh.data.vertices[vi].groups if a.weight > 1e-5}
            keys = set(ref_w.keys()) | set(w.keys())
            for k in keys:
                diff = abs(ref_w.get(k, 0.0) - w.get(k, 0.0))
                if diff > max_diff:
                    max_diff = diff
                if diff > MAX_SEAM_WEIGHT_DIFF:
                    group_bad = True
        if group_bad:
            mismatched += 1
    return {
        "passed": mismatched == 0,
        "seamGroupsChecked": checked,
        "mismatchedGroups": mismatched,
        "maxWeightDiff": round(max_diff, 6),
        "tolerance": MAX_SEAM_WEIGHT_DIFF,
    }


def compute_spatial_fit_reference(mesh, armature):
    """Reference diagnostic: distance of painted finger vertices to their own bone segment axis."""
    out = {}
    for side in SIDES:
        dists = []
        for digit in DIGITS:
            for segment in SEGMENTS:
                name = f"{side}Hand{digit}{segment}"
                vg = mesh.vertex_groups.get(name)
                bone = armature.data.bones.get(name)
                if vg is None or bone is None:
                    continue
                head = armature.matrix_world @ bone.head_local
                tail = armature.matrix_world @ bone.tail_local
                axis = tail - head
                lsq = max(1e-10, axis.length_squared)
                for v in mesh.data.vertices:
                    if group_weight(v, vg.index) >= 0.25:
                        p = mesh.matrix_world @ v.co
                        t = max(0.0, min(1.0, (p - head).dot(axis) / lsq))
                        dists.append((p - (head + axis * t)).length)
        dists.sort()
        p95 = dists[min(len(dists) - 1, int(round((len(dists) - 1) * 0.95)))] if dists else None
        out[side] = {
            "sampledVertices": len(dists),
            "medianMetres": round(dists[len(dists) // 2], 5) if dists else None,
            "p95Metres": round(p95, 5) if p95 is not None else None,
            "maxMetres": round(dists[-1], 5) if dists else None,
            "referenceTargetP95Metres": MAX_SPATIAL_FIT_REF_METRES,
            "withinReferenceTarget": p95 is not None and p95 <= MAX_SPATIAL_FIT_REF_METRES,
        }
    return out


def validate_mesh_and_armature(mesh, armature, backup_mesh=None, work_collection=None, mode_label="workspace"):
    # Ensure clean rest pose before running deformation tests (unless workspace is intentionally baseline)
    if mode_label == "reimport":
        reset_pose_transforms(armature)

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

    hand_coverage = {}
    if backup_mesh is not None:
        original_groups = {side: backup_mesh.vertex_groups.get(side + "Hand") for side in SIDES}
        if any(group is None for group in original_groups.values()):
            raise RuntimeError("Original-weight backup is missing a LeftHand or RightHand group.")
        for side in SIDES:
            original_index = original_groups[side].index
            finger_group_indices = {
                groups[side + "Hand" + digit + str(segment)].index
                for digit in DIGITS
                for segment in SEGMENTS
            }
            hand_vertices = 0
            painted_vertices = 0
            for index, vertex in enumerate(backup_mesh.data.vertices):
                if group_weight(vertex, original_index) < MIN_ORIGINAL_HAND_WEIGHT:
                    continue
                hand_vertices += 1
                current_vertex = mesh.data.vertices[index]
                if any(
                    a.group in finger_group_indices and a.weight >= MIN_GROUP_WEIGHT
                    for a in current_vertex.groups
                ):
                    painted_vertices += 1
            coverage = painted_vertices / max(1, hand_vertices)
            hand_coverage[side] = {
                "originalHandRegionVertices": hand_vertices,
                "fingerWeightedVertices": painted_vertices,
                "fingerCoverage": coverage,
                "passed": hand_vertices > 0 and coverage >= MIN_FINGER_COVERAGE,
            }
    else:
        # On standalone GLB re-import, measure finger-share relative to (Hand + Finger) vertices!
        for side in SIDES:
            hand_g = mesh.vertex_groups.get(side + "Hand")
            if hand_g is None:
                hand_coverage[side] = {"passed": False, "error": "missing_hand_group"}
                continue
            finger_group_indices = {
                groups[side + "Hand" + digit + str(segment)].index
                for digit in DIGITS
                for segment in SEGMENTS
            }
            combined_verts = 0
            finger_verts = 0
            for v in mesh.data.vertices:
                w_hand = group_weight(v, hand_g.index)
                w_fing = sum(a.weight for a in v.groups if a.group in finger_group_indices)
                if w_hand + w_fing >= MIN_ORIGINAL_HAND_WEIGHT:
                    combined_verts += 1
                    if w_fing >= MIN_GROUP_WEIGHT:
                        finger_verts += 1
            cov = finger_verts / max(1, combined_verts)
            hand_coverage[side] = {
                "combinedHandAndFingerVertices": combined_verts,
                "fingerWeightedVertices": finger_verts,
                "fingerCoverage": cov,
                "passed": combined_verts > 0 and cov >= MIN_FINGER_COVERAGE,
            }

    sums = rig.collect_weight_sums(mesh)
    out_of_tolerance = sum(1 for value in sums if abs(value - 1.0) > WEIGHT_SUM_TOLERANCE)
    max_sum_error = max((abs(value - 1.0) for value in sums), default=0.0)
    max_vertex_influences = max(
        (sum(1 for a in v.groups if a.weight > 0.00001) for v in mesh.data.vertices),
        default=0,
    )

    finger_names = list(groups.keys())
    hierarchy_report = test_hierarchy(armature)
    root_deformation_tests = test_all_10_roots_fast(mesh, armature, finger_names)
    root_failures = [t for t in root_deformation_tests if not t["passed"]]
    segment_tests = test_all_30_segments(mesh, armature)
    segment_failures = [t for t in segment_tests if not t["passed"]]
    isolation_tests = test_neighbor_isolation(mesh, armature)
    isolation_failures = [t for t in isolation_tests if not t["passed"]]
    seam_report = test_seam_consistency(mesh)
    spatial_fit_ref = compute_spatial_fit_reference(mesh, armature)
    empty_groups = [name for name, count in group_coverage.items() if count < MIN_GROUP_VERTICES]

    checks = {
        "all30FingerGroupsPresent": not missing,
        "all30FingerGroupsPainted": not empty_groups,
        "bothHandsMeetCoverage": all(value["passed"] for value in hand_coverage.values()),
        "skinWeightsNormalized": out_of_tolerance == 0,
        "maximumFourInfluencesPerVertex": max_vertex_influences <= MAX_INFLUENCES,
        "boneHierarchyAndLengthsValid": hierarchy_report["passed"],
        "all10FingerRootsDeformWithinBounds": not root_failures,
        "all30SegmentsDeformWithinBounds": not segment_failures,
        "neighborDigitsIsolated": not isolation_failures,
        "uvSeamsConsistent": seam_report["passed"],
    }
    report = {
        "mode": mode_label,
        "status": "passed" if all(checks.values()) else "no_go_manual_paint_required",
        "checks": checks,
        "targetMesh": mesh.name,
        "targetVertexCount": len(mesh.data.vertices),
        "targetArmature": armature.name,
        "targetJointCount": len(armature.data.bones),
        "boneHierarchy": hierarchy_report,
        "fingerGroupVertexCounts": group_coverage,
        "emptyFingerGroups": empty_groups,
        "handCoverage": hand_coverage,
        "spatialFitReference": spatial_fit_ref,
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
        "seamConsistency": seam_report,
        "deformationTests": root_deformation_tests,
        "deformationFailures": root_failures,
        "segmentDeformationTests": segment_tests,
        "segmentDeformationFailures": segment_failures,
        "neighborIsolationTests": isolation_tests,
        "neighborIsolationFailures": isolation_failures,
        "thresholds": {
            "minimumHandFingerCoverage": MIN_FINGER_COVERAGE,
            "minimumVerticesPerFingerSegment": MIN_GROUP_VERTICES,
            "minimumWeightPerFingerGroup": MIN_GROUP_WEIGHT,
            "maximumFingerVertexDisplacementMetres": rig.MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES,
            "maximumMeanFingerVertexDisplacementMetres": rig.MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES,
            "maximumNeighborDisplacementMetres": MAX_NEIGHBOR_DISPLACEMENT_METRES,
            "maximumSeamWeightDiff": MAX_SEAM_WEIGHT_DIFF,
            "spatialFitP95ReferenceMetres": MAX_SPATIAL_FIT_REF_METRES,
            "maximumInfluencesPerVertex": MAX_INFLUENCES,
            "weightSumTolerance": WEIGHT_SUM_TOLERANCE,
        },
        "productionAssetModified": False,
        "sourceGlbModified": False,
        "reviewGlbExported": False,
    }
    return report, work_collection


def validate_workspace():
    mesh = bpy.context.view_layer.objects.active
    if mesh is None or mesh.type != "MESH":
        raise RuntimeError("Open the saved hand-paint workspace with its target mesh active.")
    if len(mesh.data.vertices) < 100000:
        raise RuntimeError("Active mesh is not the high-detail alternative target.")
    if not any(modifier.type == "ARMATURE" for modifier in mesh.modifiers):
        raise RuntimeError("Active target mesh has no Armature modifier.")

    armature_modifier = next(m for m in mesh.modifiers if m.type == "ARMATURE")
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

    report, _ = validate_mesh_and_armature(
        mesh, armature, backup_mesh=backup, work_collection=work_collection, mode_label="workspace"
    )
    return report, mesh, armature, work_collection


def verify_exported_glb(glb_path):
    if not os.path.isfile(glb_path):
        raise RuntimeError("GLB file does not exist: " + glb_path)
    skin_meta = rig.parse_exported_glb_skin(glb_path)

    # Load into a completely clean scene
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    imported_objs, armature, mesh = rig.import_asset(glb_path)
    if mesh.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.objects.active = mesh
    bpy.context.view_layer.update()

    report, _ = validate_mesh_and_armature(mesh, armature, backup_mesh=None, mode_label="reimport")
    report["reimportedGlb"] = {
        "path": os.path.relpath(glb_path, ROOT),
        "bytes": os.path.getsize(glb_path),
        "importedObjectCount": len(imported_objs),
        "armatureScale": [round(float(c), 6) for c in armature.scale],
        "meshScale": [round(float(c), 6) for c in mesh.scale],
        **skin_meta,
    }
    report["checks"]["unitScaleAfterReimport"] = (
        all(abs(c - 1.0) < 0.02 for c in armature.scale)
        and all(abs(c - 1.0) < 0.02 for c in mesh.scale)
    )
    report["status"] = (
        "passed_reimport_verified" if all(report["checks"].values()) else "failed_reimport_validation"
    )
    return report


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
    reset_pose_transforms(armature)
    bpy.ops.object.select_all(action="DESELECT")
    exported_objects = list(collection.all_objects)
    if mesh not in exported_objects or armature not in exported_objects:
        raise RuntimeError("The target mesh and armature must both belong to the paint-target collection.")
    for obj in exported_objects:
        if obj.type in {"MESH", "ARMATURE"} and "icosphere" not in obj.name.lower():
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
        export_apply=False,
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
    parser.add_argument("--verify-glb", default=None, help="Re-import and validate an already-exported review GLB in a fresh scene")
    args = parser.parse_args(raw)
    report_path = os.path.abspath(args.report)
    output_path = os.path.abspath(args.output)
    verify_glb = os.path.abspath(args.verify_glb) if args.verify_glb else None
    protected_inputs = {
        os.path.realpath(rig.TARGET_GLB),
        os.path.realpath(rig.REFERENCE_GLB),
    }
    if os.path.realpath(report_path) in protected_inputs:
        parser.error("The report path must not point at either source GLB.")
    if not verify_glb and os.path.realpath(output_path) in protected_inputs:
        parser.error("The review export path must not point at either source GLB.")
    if not verify_glb and os.path.realpath(report_path) == os.path.realpath(output_path):
        parser.error("The report and review GLB must use different output paths.")
    if os.path.exists(report_path):
        parser.error("Refusing to overwrite existing report file: " + report_path)
    if not verify_glb and os.path.exists(output_path):
        parser.error("Refusing to overwrite existing review GLB: " + output_path)
    return report_path, output_path, verify_glb


def main():
    report_path, output_path, verify_glb = parse_arguments()
    try:
        if verify_glb:
            report = verify_exported_glb(verify_glb)
            write_report(report_path, report)
            print(json.dumps(report, indent=2))
            if report["status"] != "passed_reimport_verified":
                sys.exit(1)
            return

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

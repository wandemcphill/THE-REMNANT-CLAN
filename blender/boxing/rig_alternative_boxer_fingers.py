"""
Experimental finger-rig transfer for TRC's alternative boxer.

Inputs:
  public/assets/boxing/characters/boxer-rigged.glb
  public/assets/boxing/characters/boxer_male_base.glb

Outputs (CI artifact only; never overwrites an existing asset):
  artifacts/boxer-rigged-fingers-experiment.glb
  artifacts/boxer-rigged-fingers-experiment-report.json

The legacy male base is used only as a finger-joint / weight-pattern reference.
Its mesh is never exported. The alternative's own hand vertices are weighted by
nearest-surface transfer in each wrist's local coordinate frame. The source
GLB and all production assets remain untouched.
"""

import bpy
import json
import math
import os
import re
import itertools
import numpy as np
import struct
import sys
import traceback
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TARGET_GLB = os.path.join(ROOT, "public", "assets", "boxing", "characters", "boxer-rigged.glb")
REFERENCE_GLB = os.path.join(ROOT, "public", "assets", "boxing", "characters", "boxer_male_base.glb")
OUTPUT_DIR = os.path.join(ROOT, "artifacts")
OUTPUT_GLB = os.path.join(OUTPUT_DIR, "boxer-rigged-fingers-experiment.glb")
OUTPUT_BLEND = os.path.join(OUTPUT_DIR, "boxer-finger-weight-paint-workspace.blend")
REPORT_JSON = os.path.join(OUTPUT_DIR, "boxer-rigged-fingers-experiment-report.json")

SIDES = ("Left", "Right")
DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
FINGER_PATTERN = re.compile(r"^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([1-4])$")
MIN_SOURCE_HAND_WEIGHT = 0.015
MIN_TARGET_HAND_WEIGHT = 0.50
DEFORMATION_TEST_ANGLE = 0.32
MIN_DEFORMED_VERTICES = 5
MIN_DEFORMATION_METRES = 0.0005
MAX_FINGER_WEIGHT_TRANSFER_DISTANCE_METRES = 0.035
MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES = 0.060
MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES = 0.030
MIN_ACCEPTABLE_FINGER_TRANSFER_COVERAGE = 0.30


def ensure_gltf_io():
    try:
        bpy.ops.preferences.addon_enable(module="io_scene_gltf2")
    except Exception:
        # Blender versions that bundle the importer may already have it enabled.
        pass
    if not hasattr(bpy.ops.import_scene, "gltf"):
        raise RuntimeError("Blender's glTF 2.0 importer is unavailable.")
    if not hasattr(bpy.ops.export_scene, "gltf"):
        raise RuntimeError("Blender's glTF 2.0 exporter is unavailable.")


def import_asset(filepath):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    imported = set(bpy.data.objects) - before
    armatures = [obj for obj in imported if obj.type == "ARMATURE"]
    meshes = [obj for obj in imported if obj.type == "MESH"]
    if len(armatures) != 1:
        raise RuntimeError(
            "{}: expected one armature, found {}.".format(filepath, len(armatures))
        )
    if not meshes:
        raise RuntimeError("{}: no mesh objects were imported.".format(filepath))
    armature = armatures[0]
    mesh = max(meshes, key=lambda obj: len(obj.data.vertices))
    if not mesh.vertex_groups:
        raise RuntimeError("{}: the imported mesh has no vertex groups.".format(filepath))
    bpy.context.view_layer.update()
    return imported, armature, mesh


def find_group(obj, name):
    return obj.vertex_groups.get(name)


def group_weight_for_vertex(vertex, group_index):
    for assignment in vertex.groups:
        if assignment.group == group_index:
            return assignment.weight
    return 0.0


def point_bounds(points):
    if not points:
        raise RuntimeError("Cannot compute bounds for an empty hand point cloud.")
    mins = [min(point[i] for point in points) for i in range(3)]
    maxs = [max(point[i] for point in points) for i in range(3)]
    extents = [maxs[i] - mins[i] for i in range(3)]
    return mins, maxs, extents


def make_surface_mapper(source_points, target_points):
    """
    Align the two wrist-local hand point clouds with a best-fit PCA affine map.

    Unlike matching axis-aligned bounding boxes, this searches all proper
    principal-axis permutations/signs. The selected transform minimizes a
    symmetric 95th-percentile nearest-surface distance. It preserves chirality
    (positive determinant) and is used identically for source bone positions
    and source mesh samples.
    """
    source_array = np.asarray([tuple(point) for point in source_points], dtype=np.float64)
    target_array = np.asarray([tuple(point) for point in target_points], dtype=np.float64)
    if len(source_array) < 30 or len(target_array) < 30:
        raise RuntimeError("PCA hand registration requires at least 30 points per hand.")

    source_centre = source_array.mean(axis=0)
    target_centre = target_array.mean(axis=0)
    source_zero = source_array - source_centre
    target_zero = target_array - target_centre
    source_cov = (source_zero.T @ source_zero) / max(1, len(source_zero))
    target_cov = (target_zero.T @ target_zero) / max(1, len(target_zero))
    source_values, source_axes = np.linalg.eigh(source_cov)
    target_values, target_axes = np.linalg.eigh(target_cov)
    source_order = np.argsort(source_values)[::-1]
    target_order = np.argsort(target_values)[::-1]
    source_values = np.maximum(source_values[source_order], 1.0e-10)
    target_values = np.maximum(target_values[target_order], 1.0e-10)
    source_axes = source_axes[:, source_order]
    target_axes = target_axes[:, target_order]
    source_std = np.sqrt(source_values)
    target_std = np.sqrt(target_values)

    target_tree = KDTree(len(target_points))
    for index, point in enumerate(target_points):
        target_tree.insert(point, index)
    target_tree.balance()

    best = None
    for permutation in itertools.permutations((0, 1, 2)):
        permuted_axes = target_axes[:, permutation]
        permuted_std = target_std[list(permutation)]
        diagonal_scale = permuted_std / source_std
        for signs in itertools.product((-1.0, 1.0), repeat=3):
            sign_matrix = np.diag(np.asarray(signs, dtype=np.float64))
            matrix = permuted_axes @ sign_matrix @ np.diag(diagonal_scale) @ source_axes.T
            if np.linalg.det(matrix) <= 0.0:
                continue

            mapped_array = (matrix @ source_zero.T).T + target_centre
            mapped_vectors = [Vector(point.tolist()) for point in mapped_array]
            source_tree = KDTree(len(mapped_vectors))
            for index, point in enumerate(mapped_vectors):
                source_tree.insert(point, index)
            source_tree.balance()

            source_to_target = sorted(
                target_tree.find(point)[2] for point in mapped_vectors
            )
            target_to_source = sorted(
                source_tree.find(point)[2] for point in target_points
            )
            source_p95 = source_to_target[min(len(source_to_target) - 1, int(0.95 * (len(source_to_target) - 1)))]
            target_p95 = target_to_source[min(len(target_to_source) - 1, int(0.95 * (len(target_to_source) - 1)))]
            score = float(source_p95 + target_p95)
            if best is None or score < best["score"]:
                best = {
                    "score": score,
                    "matrix": matrix,
                    "sourceToTargetP95": float(source_p95),
                    "targetToSourceP95": float(target_p95),
                    "permutation": list(permutation),
                    "signs": list(signs),
                    "axisScale": [float(value) for value in diagonal_scale],
                }

    if best is None:
        raise RuntimeError("Could not find a proper hand-frame alignment.")

    matrix = best["matrix"]
    def map_point(point):
        mapped = matrix @ (np.asarray(tuple(point), dtype=np.float64) - source_centre) + target_centre
        return Vector(mapped.tolist())

    def map_vector(vector):
        mapped = matrix @ np.asarray(tuple(vector), dtype=np.float64)
        return Vector(mapped.tolist())

    best_report = {
        "method": "pca_principal_axis_symmetric_nearest_surface",
        "symmetricP95TargetHandUnits": best["score"],
        "sourceToTargetP95TargetHandUnits": best["sourceToTargetP95"],
        "targetToSourceP95TargetHandUnits": best["targetToSourceP95"],
        "principalAxisPermutation": best["permutation"],
        "principalAxisSigns": best["signs"],
        "principalAxisScale": best["axisScale"],
        "chiralityPreserved": True,
    }
    return map_point, map_vector, best["axisScale"], best_report


def collect_hand_points(mesh, armature, side, include_fingers):
    hand_name = side + "Hand"
    group_names = [hand_name]
    if include_fingers:
        group_names.extend(
            side + "Hand" + digit + str(segment)
            for digit in DIGITS
            for segment in range(1, 5)
        )

    groups = {name: find_group(mesh, name) for name in group_names}
    groups = {name: group for name, group in groups.items() if group is not None}
    if hand_name not in groups:
        raise RuntimeError("{} has no {} vertex group.".format(mesh.name, hand_name))

    group_indices = {name: group.index for name, group in groups.items()}
    hand_bone = armature.data.bones.get(hand_name)
    if hand_bone is None:
        raise RuntimeError("Armature is missing {}.".format(hand_name))

    # Work in the actual wrist-bone rest frame, accounting for the GLB object's
    # root transforms. This avoids mixing the target's centimetre bone data
    # with its metre-space vertex positions.
    hand_pose = armature.pose.bones.get(hand_name)
    if hand_pose is None:
        raise RuntimeError("Armature has no evaluated pose bone {}.".format(hand_name))
    hand_world = armature.matrix_world @ hand_pose.matrix
    world_to_hand = hand_world.inverted()
    evaluated_positions = evaluated_world_vertices(mesh)
    points = []
    vertex_weights = []
    weighted_group_names = set()
    for vertex in mesh.data.vertices:
        weights = {}
        total = 0.0
        for assignment in vertex.groups:
            name = next(
                (key for key, index in group_indices.items() if index == assignment.group),
                None,
            )
            if name is None or assignment.weight <= 0.00001:
                continue
            weights[name] = assignment.weight
            if assignment.weight > 0.00001:
                weighted_group_names.add(name)
            total += assignment.weight
        if total < MIN_SOURCE_HAND_WEIGHT:
            continue
        world_point = evaluated_positions[vertex.index]
        hand_point = world_to_hand @ world_point
        points.append(hand_point)
        vertex_weights.append(weights)

    if len(points) < 30:
        raise RuntimeError(
            "{} {} hand has only {} weighted reference vertices.".format(
                mesh.name, side, len(points)
            )
        )
    return points, vertex_weights, groups, weighted_group_names, hand_world


def target_hand_vertices(mesh, armature, side):
    hand_name = side + "Hand"
    group = find_group(mesh, hand_name)
    if group is None:
        raise RuntimeError("Alternative mesh has no {} group.".format(hand_name))
    hand_bone = armature.data.bones.get(hand_name)
    if hand_bone is None:
        raise RuntimeError("Alternative armature is missing {}.".format(hand_name))

    hand_pose = armature.pose.bones.get(hand_name)
    if hand_pose is None:
        raise RuntimeError("Alternative armature has no evaluated pose bone {}.".format(hand_name))
    hand_world = armature.matrix_world @ hand_pose.matrix
    world_to_hand = hand_world.inverted()
    evaluated_positions = evaluated_world_vertices(mesh)
    indices = []
    points = []
    weights = []
    for vertex in mesh.data.vertices:
        weight = group_weight_for_vertex(vertex, group.index)
        if weight < MIN_TARGET_HAND_WEIGHT:
            continue
        world_point = evaluated_positions[vertex.index]
        hand_point = world_to_hand @ world_point
        indices.append(vertex.index)
        points.append(hand_point)
        weights.append(weight)

    if len(points) < 30:
        raise RuntimeError(
            "{} target hand has only {} vertices above its hand-weight threshold.".format(
                side, len(points)
            )
        )
    return group, indices, points, weights, hand_world


def add_finger_bones(target_armature, source_armature, side, mapper, vector_mapper, target_hand_world, weighted_source_names):
    hand_name = side + "Hand"
    source_hand = source_armature.data.bones.get(hand_name)
    target_hand = target_armature.data.bones.get(hand_name)
    if source_hand is None or target_hand is None:
        raise RuntimeError("Missing source or target {} bone.".format(hand_name))

    # Only create finger segments that actually deform weighted source vertices.
    # Unweighted terminal/end helpers are omitted rather than added as fake joints.
    finger_names = sorted(
        name for name in weighted_source_names
        if FINGER_PATTERN.match(name) and name.startswith(side + "Hand")
    )
    required = {
        side + "Hand" + digit + str(segment)
        for digit in DIGITS
        for segment in (1, 2, 3)
    }
    missing = sorted(required - set(finger_names))
    if missing:
        raise RuntimeError(
            "{} reference is missing weighted finger segments: {}.".format(
                side, ", ".join(missing)
            )
        )

    source_hand_world = source_armature.matrix_world @ source_hand.matrix_local
    source_hand_world_inv = source_hand_world.inverted()
    target_arm_world_inv = target_armature.matrix_world.inverted()

    source_data_bones = source_armature.data.bones
    source_finger_data = {name: source_data_bones[name] for name in finger_names}
    target_hand_local = target_hand.matrix_local

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = target_armature
    target_armature.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    edit_bones = target_armature.data.edit_bones
    created = {}

    def create_bone(name):
        if name in created:
            return created[name]
        source_bone = source_finger_data[name]

        source_head_world = source_armature.matrix_world @ source_bone.head_local
        source_tail_world = source_armature.matrix_world @ source_bone.tail_local
        source_head_hand = source_hand_world_inv @ source_head_world
        source_tail_hand = source_hand_world_inv @ source_tail_world

        target_head_world = target_hand_world @ mapper(source_head_hand)
        target_tail_world = target_hand_world @ mapper(source_tail_hand)
        target_head_arm = target_arm_world_inv @ target_head_world
        target_tail_arm = target_arm_world_inv @ target_tail_world

        delta = target_tail_arm - target_head_arm
        if delta.length < 0.003:
            # Tiny terminal segments are retained only when they have weights.
            raise RuntimeError(
                "{} mapped to a degenerate {:.5f}m bone.".format(name, delta.length)
            )

        edit_bone = edit_bones.new(name)
        edit_bone.head = target_head_arm
        edit_bone.tail = target_tail_arm
        edit_bone.use_deform = True

        source_parent = source_bone.parent
        if source_parent and source_parent.name in source_finger_data:
            edit_bone.parent = create_bone(source_parent.name)
        else:
            edit_bone.parent = edit_bones[hand_name]

        source_up_world = (
            source_armature.matrix_world.to_3x3()
            @ source_bone.matrix_local.to_3x3()
            @ Vector((0.0, 0.0, 1.0))
        )
        source_up_hand = source_hand_world.to_3x3().inverted() @ source_up_world
        target_up_world = target_hand_world.to_3x3() @ vector_mapper(source_up_hand)
        target_up_arm = target_arm_world_inv.to_3x3() @ target_up_world
        if target_up_arm.length > 1.0e-6:
            edit_bone.align_roll(target_up_arm.normalized())

        created[name] = edit_bone
        return edit_bone

    try:
        for name in finger_names:
            create_bone(name)
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    return finger_names


def bucket_group_assignments(group, assignments):
    # Assign equal rounded weights in batches; this is substantially faster
    # than calling VertexGroup.add once for every vertex/influence.
    buckets = {}
    for vertex_index, weight in assignments:
        value = max(0.0, min(1.0, round(float(weight), 5)))
        if value <= 0.000001:
            continue
        buckets.setdefault(value, []).append(vertex_index)
    for weight, indices in buckets.items():
        group.add(indices, weight, "REPLACE")


def transfer_hand_weights(target_mesh, armature, side, weighted_source_names,
                          target_hand_group, target_indices, target_points,
                          target_hand_weights, target_hand_world):
    """
    Build conservative finger influences from the alternative's own hand mesh.

    The legacy rig supplies finger bone positions only. Target hand vertices are
    assigned to the closest finger capsule in world space, rather than copying
    sparse legacy vertex indices/weights. Adjacent segments of the winning digit
    share the finger influence smoothly. The original hand influence is retained
    as the remaining weight.
    """
    finger_names = [
        side + "Hand" + digit + str(segment)
        for digit in DIGITS
        for segment in (1, 2, 3)
        if side + "Hand" + digit + str(segment) in weighted_source_names
    ]
    if len(finger_names) != 15:
        raise RuntimeError(
            "{} expected 15 weighted finger bones, found {}.".format(side, len(finger_names))
        )

    hand_linear = target_hand_world.to_3x3()
    finger_segments = {}
    target_groups = {}
    for digit in DIGITS:
        digit_names = [side + "Hand" + digit + str(segment) for segment in (1, 2, 3)]
        segments = []
        for name in digit_names:
            bone = armature.data.bones.get(name)
            if bone is None:
                raise RuntimeError("Missing target finger bone {}.".format(name))
            head = armature.matrix_world @ bone.head_local
            tail = armature.matrix_world @ bone.tail_local
            if (tail - head).length < 0.003:
                raise RuntimeError("Target finger bone {} is degenerate.".format(name))
            segments.append((name, head, tail))
            group = target_mesh.vertex_groups.get(name)
            if group is None:
                group = target_mesh.vertex_groups.new(name=name)
            target_groups[name] = group
        finger_segments[digit] = segments

    hand_assignments = []
    finger_assignments = {name: [] for name in finger_names}
    distance_samples = []
    digit_best_distance = {digit: [] for digit in DIGITS}
    digit_covered_vertices = {digit: 0 for digit in DIGITS}
    assigned_vertices = {digit: 0 for digit in DIGITS}
    transferred_vertices = 0
    skipped_vertices = 0

    cutoff = MAX_FINGER_WEIGHT_TRANSFER_DISTANCE_METRES
    falloff_sigma = 0.012
    max_finger_share = 0.85

    for vertex_index, target_point, hand_weight in zip(
        target_indices, target_points, target_hand_weights
    ):
        world_point = target_hand_world @ target_point
        per_digit = {}
        for digit, segments in finger_segments.items():
            segment_rows = []
            for name, head, tail in segments:
                axis = tail - head
                length_sq = max(1.0e-10, axis.length_squared)
                amount = max(0.0, min(1.0, (world_point - head).dot(axis) / length_sq))
                closest = head + axis * amount
                segment_rows.append((name, (world_point - closest).length))
            per_digit[digit] = sorted(segment_rows, key=lambda row: row[1])

        winning_digit = min(DIGITS, key=lambda digit: per_digit[digit][0][1])
        winning_distance = per_digit[winning_digit][0][1]
        distance_samples.append(float(winning_distance))
        for digit in DIGITS:
            digit_best_distance[digit].append(per_digit[digit][0][1])
            if per_digit[digit][0][1] <= cutoff:
                digit_covered_vertices[digit] += 1

        if winning_distance > cutoff:
            skipped_vertices += 1
            hand_assignments.append((vertex_index, hand_weight))
            continue

        # Smoothly fade from hand-only near the palm/wrist into a digit region
        # as the surface approaches a mapped bone capsule.
        finger_share = max_finger_share * math.exp(
            -((winning_distance / falloff_sigma) ** 2)
        )
        if finger_share < 0.015:
            skipped_vertices += 1
            hand_assignments.append((vertex_index, hand_weight))
            continue

        nearest = per_digit[winning_digit]
        local_rows = [
            (name, distance)
            for name, distance in nearest
            if distance <= min(cutoff, nearest[0][1] + 0.014)
        ]
        scores = [
            math.exp(-((distance - nearest[0][1]) / 0.010) ** 2)
            for _, distance in local_rows
        ]
        score_total = sum(scores)
        if score_total <= 1.0e-8:
            skipped_vertices += 1
            hand_assignments.append((vertex_index, hand_weight))
            continue

        transferred_vertices += 1
        assigned_vertices[winning_digit] += 1
        hand_assignments.append((vertex_index, hand_weight * (1.0 - finger_share)))
        for (name, _), score in zip(local_rows, scores):
            share = finger_share * score / score_total
            if share > 0.00001:
                finger_assignments[name].append((vertex_index, hand_weight * share))

    if transferred_vertices < 30:
        raise RuntimeError(
            "{} capsule weighting covered only {} target hand vertices.".format(
                side, transferred_vertices
            )
        )

    # Replace the target hand group's previous weights for the strongly
    # hand-influenced vertices, then apply the capsule-based finger shares.
    target_hand_group.remove(target_indices)
    bucket_group_assignments(target_hand_group, hand_assignments)
    for name, group in target_groups.items():
        bucket_group_assignments(group, finger_assignments[name])

    distance_samples.sort()
    def percentile(values, pct):
        if not values:
            return None
        idx = min(len(values) - 1, int(round((len(values) - 1) * pct)))
        return values[idx]

    per_digit = {}
    for digit in DIGITS:
        names = [side + "Hand" + digit + str(i) for i in (1, 2, 3)]
        values = sorted(digit_best_distance[digit])
        per_digit[digit] = {
            "bones": names,
            "targetHandVerticesWithin3_5cmOfCapsules": digit_covered_vertices[digit],
            "verticesAssignedToFinger": assigned_vertices[digit],
            "weightedVertexInfluences": sum(
                len(finger_assignments.get(name, [])) for name in names
            ),
            "nearestCapsuleDistanceMetres": {
                "p50": percentile(values, 0.50),
                "p95": percentile(values, 0.95),
                "p99": percentile(values, 0.99),
                "max": max(values) if values else None,
            },
        }

    return {
        "side": side,
        "targetHandVertices": len(target_indices),
        "minimumTargetHandBoneWeight": MIN_TARGET_HAND_WEIGHT,
        "transferredVertices": transferred_vertices,
        "skippedVertices": skipped_vertices,
        "fingerTransferCoverage": transferred_vertices / max(1, len(target_indices)),
        "maximumAcceptedBoneDistanceMetres": cutoff,
        "maxFingerShare": max_finger_share,
        "nearestFingerCapsuleDistanceMetres": {
            "median": percentile(distance_samples, 0.50),
            "p95": percentile(distance_samples, 0.95),
            "p99": percentile(distance_samples, 0.99),
            "max": max(distance_samples) if distance_samples else None,
        },
        "digitCoverage": per_digit,
        "targetFingerJointCount": len(finger_names),
        "weightingMethod": "target_mesh_nearest_finger_capsules_with_hand_remainder",
    }, finger_names


def inspect_digit_bone_alignment(mesh, armature, side, hand_world, target_hand_indices, target_hand_points):
    hand_world_inv = hand_world.inverted()
    evaluated_positions = evaluated_world_vertices(mesh)
    rows = []
    for digit in DIGITS:
        segment_names = [
            side + "Hand" + digit + str(segment)
            for segment in (1, 2, 3)
        ]
        segment_groups = [
            mesh.vertex_groups.get(name)
            for name in segment_names
        ]
        segment_groups = [group for group in segment_groups if group is not None]
        if not segment_groups:
            raise RuntimeError("Missing transferred vertex groups for {} {}.".format(side, digit))
        group_indices = {group.index for group in segment_groups}
        vertex_indices = [
            vertex.index for vertex in mesh.data.vertices
            if any(
                assignment.group in group_indices and assignment.weight > 0.0001
                for assignment in vertex.groups
            )
        ]
        if not vertex_indices:
            raise RuntimeError("No vertices were transferred for {} {}.".format(side, digit))

        points_hand = [
            hand_world_inv @ evaluated_positions[index]
            for index in vertex_indices
        ]
        centroid_hand = sum(points_hand, Vector((0.0, 0.0, 0.0))) / len(points_hand)
        root_name = side + "Hand" + digit + "1"
        root_bone = armature.data.bones.get(root_name)
        if root_bone is None:
            raise RuntimeError("Missing generated root bone {}.".format(root_name))
        root_head_world = armature.matrix_world @ root_bone.head_local
        root_tail_world = armature.matrix_world @ root_bone.tail_local
        root_head_hand = hand_world_inv @ root_head_world
        root_tail_hand = hand_world_inv @ root_tail_world

        # Convert distances through the hand frame's world linear transform;
        # armature and GLB units are not assumed to be metres.
        hand_linear = hand_world.to_3x3()
        head_to_group_centroid = (hand_linear @ (root_head_hand - centroid_hand)).length
        pivot_distances = sorted(
            (hand_linear @ (root_head_hand - point)).length
            for point in points_hand
        )
        nearest_vertex_distance = pivot_distances[0]
        def pivot_percentile(pct):
            index = min(len(pivot_distances) - 1, int(round((len(pivot_distances) - 1) * pct)))
            return pivot_distances[index]
        root_bone_length = (root_tail_world - root_head_world).length
        # Independently measure whether the mapped bone segments actually
        # pass through target hand geometry. This is separate from the nearest
        # source-vertex weight transfer and is useful for judging a capsule-paint
        # fallback before creating any additional weights.
        hand_vertices_near_segments = []
        thresholds = (0.01, 0.02, 0.03)
        for segment in (1, 2, 3):
            segment_name = side + "Hand" + digit + str(segment)
            segment_bone = armature.data.bones.get(segment_name)
            if segment_bone is None:
                continue
            head_world = armature.matrix_world @ segment_bone.head_local
            tail_world = armature.matrix_world @ segment_bone.tail_local
            head_hand = hand_world_inv @ head_world
            tail_hand = hand_world_inv @ tail_world
            axis = tail_hand - head_hand
            axis_length_squared = max(1.0e-10, axis.length_squared)
            distances = []
            for point in target_hand_points:
                amount = max(0.0, min(1.0, (point - head_hand).dot(axis) / axis_length_squared))
                closest = head_hand + axis * amount
                distances.append((hand_linear @ (point - closest)).length)
            distances.sort()
            hand_vertices_near_segments.append({
                "segment": segment,
                "bone": segment_name,
                "segmentLengthMetres": (tail_world - head_world).length,
                "targetHandVerticesWithin1cm": sum(value <= thresholds[0] for value in distances),
                "targetHandVerticesWithin2cm": sum(value <= thresholds[1] for value in distances),
                "targetHandVerticesWithin3cm": sum(value <= thresholds[2] for value in distances),
                "nearestTargetVertexMetres": distances[0] if distances else None,
            })
        rows.append({
            "digit": digit,
            "rootBone": root_name,
            "assignedVertices": len(vertex_indices),
            "rootBoneLengthMetres": root_bone_length,
            "rootHeadToAssignedRegionCentroidMetres": head_to_group_centroid,
            "rootHeadToNearestAssignedVertexMetres": nearest_vertex_distance,
            "rootHeadToAssignedVerticesDistanceMetres": {
                "p50": pivot_percentile(0.50),
                "p95": pivot_percentile(0.95),
                "p99": pivot_percentile(0.99),
                "max": pivot_distances[-1],
            },
            "segmentSurfaceCoverage": hand_vertices_near_segments,
            "rootHeadHandLocal": [round(value, 5) for value in root_head_hand],
            "rootTailHandLocal": [round(value, 5) for value in root_tail_hand],
            "assignedRegionCentroidHandLocal": [round(value, 5) for value in centroid_hand],
        })
    return rows


def collect_weight_sums(mesh):
    return [sum(assignment.weight for assignment in vertex.groups) for vertex in mesh.data.vertices]


def evaluated_world_vertices(mesh):
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = mesh.evaluated_get(depsgraph)
    mesh_data = evaluated.to_mesh()
    try:
        matrix_world = evaluated.matrix_world.copy()
        return [matrix_world @ vertex.co for vertex in mesh_data.vertices]
    finally:
        evaluated.to_mesh_clear()


def test_finger_deformation(mesh, armature, finger_names):
    rest_positions = evaluated_world_vertices(mesh)
    tests = []
    for side in SIDES:
        for digit in ("Thumb", "Index", "Middle", "Ring", "Pinky"):
            bone_name = side + "Hand" + digit + "1"
            if bone_name not in finger_names:
                raise RuntimeError("Missing finger root bone {}.".format(bone_name))
            pose_bone = armature.pose.bones.get(bone_name)
            if pose_bone is None:
                raise RuntimeError("Generated pose bone {} is missing.".format(bone_name))

            # Measure only the vertices assigned to this digit chain. Whole-mesh
            # displacement can otherwise be dominated by unrelated skinned regions.
            digit_groups = [
                mesh.vertex_groups.get(side + "Hand" + digit + str(segment))
                for segment in (1, 2, 3)
            ]
            digit_groups = [group for group in digit_groups if group is not None]
            if not digit_groups:
                raise RuntimeError("No weighted vertex groups were created for {}.".format(bone_name))
            digit_group_indices = {group.index for group in digit_groups}
            digit_vertex_indices = [
                vertex.index for vertex in mesh.data.vertices
                if any(
                    assignment.group in digit_group_indices and assignment.weight > 0.0001
                    for assignment in vertex.groups
                )
            ]
            if len(digit_vertex_indices) < MIN_DEFORMED_VERTICES:
                raise RuntimeError(
                    "{} has only {} assigned vertices.".format(bone_name, len(digit_vertex_indices))
                )

            pose_bone.rotation_mode = "XYZ"
            bpy.context.view_layer.update()
            digit_pose_names = [
                side + "Hand" + digit + str(segment)
                for segment in (1, 2, 3)
            ]
            pose_bones = {
                name: armature.pose.bones.get(name)
                for name in digit_pose_names
            }
            if any(value is None for value in pose_bones.values()):
                raise RuntimeError("Incomplete pose-bone chain for {}.".format(bone_name))

            def pose_endpoints(pose):
                matrix = armature.matrix_world @ pose.matrix
                return (
                    matrix @ Vector((0.0, 0.0, 0.0)),
                    matrix @ Vector((0.0, pose.bone.length, 0.0)),
                    matrix,
                )

            endpoints_before = {
                name: pose_endpoints(pose) for name, pose in pose_bones.items()
            }
            pose_matrix_before = endpoints_before[bone_name][2]
            head_before, tail_before = endpoints_before[bone_name][0:2]
            initial_rotation = tuple(pose_bone.rotation_euler)

            pose_bone.rotation_euler = (DEFORMATION_TEST_ANGLE, 0.0, 0.0)
            bpy.context.view_layer.update()
            endpoints_after = {
                name: pose_endpoints(pose) for name, pose in pose_bones.items()
            }
            head_after, tail_after = endpoints_after[bone_name][0:2]
            pivot_head_displacement = (head_after - head_before).length
            pivot_tail_displacement = (tail_after - tail_before).length

            chain_motion = []
            for name in digit_pose_names:
                before_head, before_tail, _ = endpoints_before[name]
                after_head, after_tail, _ = endpoints_after[name]
                head_radius = (before_head - head_before).length
                tail_radius = (before_tail - head_before).length
                chain_motion.append({
                    "bone": name,
                    "headDisplacementMetres": (after_head - before_head).length,
                    "expectedHeadArcDisplacementMetres": 2.0 * head_radius * math.sin(DEFORMATION_TEST_ANGLE / 2.0),
                    "tailDisplacementMetres": (after_tail - before_tail).length,
                    "expectedTailArcDisplacementMetres": 2.0 * tail_radius * math.sin(DEFORMATION_TEST_ANGLE / 2.0),
                })
            moved_positions = evaluated_world_vertices(mesh)

            moved = 0
            max_delta = 0.0
            total_delta = 0.0
            for vertex_index in digit_vertex_indices:
                delta = (moved_positions[vertex_index] - rest_positions[vertex_index]).length
                if delta > 0.0001:
                    moved += 1
                max_delta = max(max_delta, delta)
                total_delta += delta

            pose_bone.rotation_euler = initial_rotation
            bpy.context.view_layer.update()
            tests.append({
                "side": side,
                "digit": digit,
                "bone": bone_name,
                "rotationRadians": DEFORMATION_TEST_ANGLE,
                "assignedDigitVertices": len(digit_vertex_indices),
                "initialPoseEulerRadians": list(initial_rotation),
                "boneLengthMetres": (tail_before - head_before).length,
                "posePivotHeadDisplacementMetres": pivot_head_displacement,
                "posePivotTailDisplacementMetres": pivot_tail_displacement,
                "expectedRigidTailArcDisplacementMetres": 2.0 * (tail_before - head_before).length * math.sin(DEFORMATION_TEST_ANGLE / 2.0),
                "childChainMotion": chain_motion,
                "movedVertices": moved,
                "maxVertexDisplacementMetres": max_delta,
                "meanMovedRegionDisplacementMetres": total_delta / max(1, len(digit_vertex_indices)),
                "movementDetected": (
                    moved >= MIN_DEFORMED_VERTICES
                    and max_delta >= MIN_DEFORMATION_METRES
                ),
                "deformationWithinBounds": (
                    max_delta <= MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES
                    and total_delta / max(1, len(digit_vertex_indices))
                    <= MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES
                    and pivot_head_displacement <= 0.002
                    and pivot_tail_displacement <= 0.08
                ),
                "passed": (
                    moved >= MIN_DEFORMED_VERTICES
                    and max_delta >= MIN_DEFORMATION_METRES
                    and max_delta <= MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES
                    and total_delta / max(1, len(digit_vertex_indices))
                    <= MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES
                    and pivot_head_displacement <= 0.002
                    and pivot_tail_displacement <= 0.08
                ),
            })
    return tests


def parse_exported_glb_skin(filepath):
    with open(filepath, "rb") as source:
        header = source.read(12)
        if len(header) != 12:
            raise RuntimeError("Exported GLB is truncated.")
        magic, version, declared_length = struct.unpack("<4sII", header)
        if magic != b"glTF" or version != 2 or declared_length != os.path.getsize(filepath):
            raise RuntimeError("Exported GLB header is invalid.")
        json_chunk = None
        while True:
            chunk_header = source.read(8)
            if len(chunk_header) != 8:
                break
            length, chunk_type = struct.unpack("<II", chunk_header)
            chunk = source.read(length)
            if len(chunk) != length:
                raise RuntimeError("Exported GLB chunk is truncated.")
            if chunk_type == 0x4E4F534A:
                json_chunk = json.loads(chunk.decode("utf-8").rstrip("\x00 \t\r\n"))
                break
        if json_chunk is None:
            raise RuntimeError("Exported GLB has no JSON chunk.")

    nodes = json_chunk.get("nodes", [])
    skins = json_chunk.get("skins", [])
    if not skins:
        raise RuntimeError("Finger experiment export contains no skin.")
    joint_names = set()
    for skin in skins:
        for node_index in skin.get("joints", []):
            if 0 <= node_index < len(nodes):
                joint_names.add(nodes[node_index].get("name", ""))
    exported_fingers = sorted(name for name in joint_names if FINGER_PATTERN.match(name))
    if len(exported_fingers) < 30:
        raise RuntimeError(
            "Exported GLB contains only {} finger joints; expected at least 30.".format(
                len(exported_fingers)
            )
        )
    return {
        "exportedSkinCount": len(skins),
        "exportedJointCount": sum(len(skin.get("joints", [])) for skin in skins),
        "exportedFingerJointCount": len(exported_fingers),
        "exportedFingerJointNames": exported_fingers,
        "exportedMeshCount": len(json_chunk.get("meshes", [])),
    }


def write_report(report):
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with open(REPORT_JSON, "w", encoding="utf-8") as output:
        json.dump(report, output, indent=2)
        output.write("\n")


def save_manual_paint_workspace(target_objects, target_armature, target_mesh,
                                original_weight_mesh, reference_objects, report):
    """
    Save an editable Blender hand-painting workspace only when automatic
    weighting fails its quality gate. This is a working file, not an export.
    It keeps the original alternative weights and the legacy bone reference
    available in hidden collections, while opening on the seeded target mesh.
    """
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    scene = bpy.context.scene

    def make_collection(name):
        collection = bpy.data.collections.new(name)
        scene.collection.children.link(collection)
        return collection

    work_collection = make_collection("TRC FINGER PAINT - TARGET")
    backup_collection = make_collection("REFERENCE - ORIGINAL ALTERNATIVE WEIGHTS")
    legacy_collection = make_collection("REFERENCE - LEGACY FINGER RIG")

    def move_to_collection(obj, collection):
        for previous in list(obj.users_collection):
            previous.objects.unlink(obj)
        collection.objects.link(obj)

    for obj in target_objects:
        if obj.name in bpy.data.objects:
            move_to_collection(obj, work_collection)
    if original_weight_mesh and original_weight_mesh.name in bpy.data.objects:
        move_to_collection(original_weight_mesh, backup_collection)
        original_weight_mesh.hide_set(True)
        original_weight_mesh.hide_render = True

    for obj in reference_objects:
        if obj.name in bpy.data.objects:
            move_to_collection(obj, legacy_collection)
            obj.hide_set(True)
            obj.hide_render = True

    backup_collection.hide_viewport = True
    backup_collection.hide_render = True
    legacy_collection.hide_viewport = True
    legacy_collection.hide_render = True

    target_armature.show_in_front = True
    target_armature.data.show_names = True
    target_mesh.show_wire = False
    target_mesh.data.use_paint_mask_vertex = True

    # Choose the first finger group as the initial active paint group, but keep
    # all 30 generated groups individually selectable in the vertex-group list.
    initial_group = target_mesh.vertex_groups.get("LeftHandThumb1")
    if initial_group is not None:
        target_mesh.vertex_groups.active_index = initial_group.index

    bpy.ops.object.select_all(action="DESELECT")
    target_armature.select_set(True)
    target_mesh.select_set(True)
    bpy.context.view_layer.objects.active = target_mesh
    bpy.context.view_layer.update()

    readme = bpy.data.texts.get("TRC_FINGER_WEIGHT_PAINT_README")
    if readme is None:
        readme = bpy.data.texts.new("TRC_FINGER_WEIGHT_PAINT_README")
    else:
        readme.clear()
    readme.write(
        "TRC BOXING - ALTERNATIVE FINGER WEIGHT PAINT WORKSPACE\n"
        "======================================================\n\n"
        "This is an isolated artist handoff, not a production asset.\n"
        "The automatic capsule-weighting attempt failed the deformation/fit gate.\n\n"
        "SCENE COLLECTIONS\n"
        "- TRC FINGER PAINT - TARGET: high-detail boxer and experimental finger bones.\n"
        "- REFERENCE - ORIGINAL ALTERNATIVE WEIGHTS: hidden duplicate with original hand weights.\n"
        "- REFERENCE - LEGACY FINGER RIG: hidden legacy model used only for joint placement.\n\n"
        "PAINTING GUIDANCE\n"
        "1. Work on the target mesh in Weight Paint mode.\n"
        "2. Paint each digit separately: Thumb, Index, Middle, Ring and Pinky.\n"
        "3. Keep finger weights local to their own surface; do not spread weights over palm or neighbouring digits.\n"
        "4. Blend adjacent phalanges smoothly around each joint.\n"
        "5. Preserve a hand/wrist influence on the palm and wrist.\n"
        "6. Keep skin influence sums normalized and preferably within four influences per vertex.\n"
        "7. Test curl, open-hand, fist and glove-on deformation before exporting a review GLB.\n\n"
        "POST-PAINT VALIDATION AND REVIEW EXPORT\n"
        "After manual painting, run from the repository root:\n"
        "blender --background artifacts/boxer-finger-weight-paint-workspace.blend --python-exit-code 1 --python blender/boxing/validate_manual_finger_weights.py\n"
        "The validator checks all 30 painted groups, per-hand coverage, normalized skin weights,\n"
        "the four-influence limit and bounded movement across all 10 finger roots. It writes a\n"
        "JSON report and exports a separate review GLB only when every gate passes. It never\n"
        "overwrites an existing review GLB or either source GLB. Custom paths can be supplied\n"
        "after -- using --output and --report. A no-go report is not an exportable character.\n\n"
        "QUALITY GATE\n"
        "The previous automated capsule transfer did not meet the 3 cm fit, 3 cm mean-motion,\n"
        "6 cm maximum-motion and 30 percent hand-coverage thresholds. The generated weights\n"
        "are diagnostic seeds only and must be reviewed/painted before any export.\n\n"
        "INPUT FILES ON DISK ARE UNCHANGED. PRODUCTION REMAINS ON AR A3D.\n"
    )

    # Weight paint mode is deliberately selected when the file opens.
    try:
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    except Exception:
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.wm.save_as_mainfile(filepath=OUTPUT_BLEND, compress=True)

    report["manualPaintWorkspace"] = {
        "path": os.path.relpath(OUTPUT_BLEND, ROOT),
        "bytes": os.path.getsize(OUTPUT_BLEND),
        "containsOriginalHandWeightBackup": True,
        "containsHiddenLegacyRigReference": True,
        "opensWithTargetInWeightPaintMode": target_mesh.mode == "WEIGHT_PAINT",
        "isReviewWorkspaceOnly": True,
    }
    report["reviewGuidance"].append(
        "A separate Blender weight-paint workspace was saved with the target mesh, original-hand-weight backup and hidden legacy-rig reference."
    )


def main():
    ensure_gltf_io()
    if not os.path.exists(TARGET_GLB) or not os.path.exists(REFERENCE_GLB):
        raise RuntimeError("The target or legacy finger-rig reference GLB is missing.")
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    target_objects, target_armature, target_mesh = import_asset(TARGET_GLB)
    reference_objects, reference_armature, reference_mesh = import_asset(REFERENCE_GLB)

    # Keep a separate, hidden copy of the alternative's original hand weights
    # so artists can compare them with any experimental finger-paint seeds.
    original_weight_mesh = target_mesh.copy()
    original_weight_mesh.data = target_mesh.data.copy()
    original_weight_mesh.name = "boxer-rigged - ORIGINAL HAND WEIGHTS BACKUP"
    original_weight_mesh.data.name = "boxer-rigged - ORIGINAL HAND WEIGHTS BACKUP MESH"
    bpy.context.scene.collection.objects.link(original_weight_mesh)
    original_weight_mesh.parent = target_mesh.parent
    original_weight_mesh.matrix_parent_inverse = target_mesh.matrix_parent_inverse.copy()
    original_weight_mesh.matrix_world = target_mesh.matrix_world.copy()
    original_weight_mesh.hide_set(True)
    original_weight_mesh.hide_render = True

    # Match the character A/B lab's clone-only normalization: remove the
    # alternative export's redundant 0.01 Armature scale, then normalize its
    # displayed height to 1.82m. This is a visual comparison scale, not a claim
    # about the source model's real-world scale. Neither input GLB is rewritten.
    source_target_scale = list(target_armature.scale)
    if all(abs(component - 0.01) < 0.0002 for component in target_armature.scale):
        target_armature.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    def measure_target_world_height():
        world_points = evaluated_world_vertices(target_mesh)
        return max(point.y for point in world_points) - min(point.y for point in world_points)

    height_after_armature_scale_fix = measure_target_world_height()
    if not math.isfinite(height_after_armature_scale_fix) or height_after_armature_scale_fix < 0.001:
        raise RuntimeError("Alternative mesh height after armature-scale fix is invalid.")
    display_scale = 1.82 / height_after_armature_scale_fix
    target_armature.scale = tuple(component * display_scale for component in target_armature.scale)
    bpy.context.view_layer.update()
    target_height = measure_target_world_height()

    target_scale = list(target_armature.scale)
    reference_scale = list(reference_armature.scale)
    report = {
        "status": "started",
        "inputs": {
            "target": os.path.relpath(TARGET_GLB, ROOT),
            "reference": os.path.relpath(REFERENCE_GLB, ROOT),
        },
        "normalization": {
            "sourceAlternativeArmatureScale": source_target_scale,
            "alternativeArmatureScaleAfterDisplayNormalization": target_scale,
            "legacyArmatureScale": reference_scale,
            "heightAfterRemovingRedundantScaleMetres": height_after_armature_scale_fix,
            "displayScaleApplied": display_scale,
            "alternativeDisplayedHeightMetres": target_height,
            "displayHeightIsForVisualComparisonOnly": True,
            "sourceFilesModified": False,
        },
        "hands": [],
        "deformationTests": [],
        "export": None,
        "reviewGuidance": [
            "This is a separate experimental GLB and is not used by production.",
            "The alternative is normalized to 1.82m for visual comparison; this is not a claim about its real-world scale.",
            "Legacy finger weights were transferred to the alternative mesh by nearest-surface matching in wrist-local space.",
            "Nearest-surface distance is a fit diagnostic, not proof that every anatomical vertex correspondence is correct.",
            "Review both hands in the comparison lab before considering the generated rig for any release.",
        ],
    }

    if not math.isfinite(target_height) or target_height < 1.75 or target_height > 1.90:
        raise RuntimeError(
            "Alternative mesh display normalization produced {:.3f}m, not 1.82m.".format(target_height)
        )

    all_finger_names = []
    side_context = {}
    for side in SIDES:
        source_points, source_weights, source_groups, weighted_source_names, source_hand_world = collect_hand_points(
            reference_mesh, reference_armature, side, include_fingers=True
        )
        target_group, target_indices, target_points, target_weights, target_hand_world = (
            target_hand_vertices(target_mesh, target_armature, side)
        )
        source_bounds = point_bounds(source_points)
        target_bounds = point_bounds(target_points)
        mapper, vector_mapper, scale, registration = make_surface_mapper(source_points, target_points)

        source_groups_for_side = [
            name for name in source_groups
            if name.startswith(side + "Hand")
        ]
        created_names = add_finger_bones(
            target_armature,
            reference_armature,
            side,
            mapper,
            vector_mapper,
            target_hand_world,
            weighted_source_names,
        )
        result, transferred_names = transfer_hand_weights(
            target_mesh,
            target_armature,
            side,
            weighted_source_names,
            target_group,
            target_indices,
            target_points,
            target_weights,
            target_hand_world,
        )
        result["referenceGroupCount"] = len(source_groups_for_side)
        result["axisScaleReferenceToAlternative"] = [round(value, 4) for value in scale]
        result["surfaceRegistration"] = registration
        result["sourceHandBounds"] = {
            "min": [round(value, 5) for value in source_bounds[0]],
            "max": [round(value, 5) for value in source_bounds[1]],
        }
        result["targetHandBounds"] = {
            "min": [round(value, 5) for value in target_bounds[0]],
            "max": [round(value, 5) for value in target_bounds[1]],
        }
        result["createdFingerBones"] = created_names
        result["digitBoneAlignment"] = inspect_digit_bone_alignment(
            target_mesh, target_armature, side, target_hand_world, target_indices, target_points
        )
        report["hands"].append(result)
        all_finger_names.extend(transferred_names)

    # Verify that distributing the old hand-bone weights into hand/finger
    # groups has not altered each vertex's total skin influence.
    bpy.context.view_layer.update()
    total_sums = collect_weight_sums(target_mesh)
    weight_min = min(total_sums) if total_sums else 0.0
    weight_max = max(total_sums) if total_sums else 0.0
    weight_errors = [
        index for index, value in enumerate(total_sums)
        if abs(value - 1.0) > 0.025
    ]
    report["weightIntegrity"] = {
        "vertices": len(target_mesh.data.vertices),
        "minimumInfluenceSum": weight_min,
        "maximumInfluenceSum": weight_max,
        "verticesOutsideTolerance": len(weight_errors),
        "tolerance": 0.025,
    }
    if weight_errors:
        raise RuntimeError(
            "Weight transfer changed normalization on {} vertices.".format(len(weight_errors))
        )

    # Finger-by-finger test: require meaningful but anatomically bounded
    # movement on the alternative's own mesh after a controlled pose rotation.
    report["deformationTests"] = test_finger_deformation(
        target_mesh, target_armature, all_finger_names
    )

    deformation_failures = [
        test for test in report["deformationTests"] if not test["passed"]
    ]
    fit_failures = [
        hand for hand in report["hands"]
        if (
            hand["fingerTransferCoverage"] < MIN_ACCEPTABLE_FINGER_TRANSFER_COVERAGE
            or hand["nearestFingerCapsuleDistanceMetres"]["p95"] > 0.030
        )
    ]
    report["qualityGate"] = {
        "maximumAcceptedFingerVertexDisplacementMetres": MAX_ACCEPTABLE_FINGER_MAX_VERTEX_DISPLACEMENT_METRES,
        "maximumAcceptedMeanFingerVertexDisplacementMetres": MAX_ACCEPTABLE_FINGER_MEAN_VERTEX_DISPLACEMENT_METRES,
        "minimumAcceptedFingerTransferCoverage": MIN_ACCEPTABLE_FINGER_TRANSFER_COVERAGE,
        "maximumAcceptedFingerCapsuleDistanceP95Metres": 0.030,
        "deformationFailureCount": len(deformation_failures),
        "spatialFitFailureSides": [hand["side"] for hand in fit_failures],
    }

    if deformation_failures or fit_failures:
        # Never publish a GLB that deforms a finger region outside the limits.
        # Keep the diagnostic JSON so the engineering team can review the
        # failure measurements and proceed with manual Blender weight painting.
        if os.path.exists(OUTPUT_GLB):
            os.remove(OUTPUT_GLB)
        report["status"] = "no_go_requires_manual_blender_weight_paint"
        report["qualityFailures"] = {
            "deformation": deformation_failures,
            "spatialFit": fit_failures,
        }
        save_manual_paint_workspace(
            target_objects, target_armature, target_mesh,
            original_weight_mesh, reference_objects, report
        )
        report["acceptance"] = {
            "allTenFingerRootsMoveVertices": all(test["movementDetected"] for test in report["deformationTests"]),
            "deformationWithinAnatomicalBounds": False,
            "skinWeightsRemainNormalized": True,
            "spatialFitAccepted": False,
            "reviewGlbExported": False,
            "productionAssetModified": False,
            "productionResolverModified": False,
        }
        report["reviewGuidance"].append(
            "Automatic capsule weighting did not meet the spatial-fit/deformation gate. Do not use this result as a boxer asset; manual hand-weight painting on the high-detail target mesh is required."
        )
        write_report(report)
        print(json.dumps(report, indent=2))
        return

    # Remove the imported legacy reference from the scene; only the alternative
    # character is exported. The input GLB on disk is never overwritten.
    for obj in list(reference_objects):
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    for obj in target_objects:
        if obj.name in bpy.data.objects:
            obj.select_set(True)
    bpy.context.view_layer.objects.active = target_armature
    bpy.context.view_layer.update()

    bpy.ops.export_scene.gltf(
        filepath=OUTPUT_GLB,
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
    if not os.path.exists(OUTPUT_GLB) or os.path.getsize(OUTPUT_GLB) < 100000:
        raise RuntimeError("Finger experiment GLB export is missing or unexpectedly small.")

    report["export"] = {
        "path": os.path.relpath(OUTPUT_GLB, ROOT),
        "bytes": os.path.getsize(OUTPUT_GLB),
    }
    report["export"].update(parse_exported_glb_skin(OUTPUT_GLB))
    report["status"] = "passed_automated_checks_requires_visual_review"
    report["acceptance"] = {
        "allTenFingerRootsDeformWithinBounds": all(test["passed"] for test in report["deformationTests"]),
        "skinWeightsRemainNormalized": True,
        "atLeastThirtyFingerJointsExported": report["export"]["exportedFingerJointCount"] >= 30,
        "spatialFitRequiresHumanReview": True,
        "productionAssetModified": False,
        "productionResolverModified": False,
    }
    write_report(report)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        failure = {
            "status": "failed",
            "error": str(error),
            "traceback": traceback.format_exc(),
            "sourceFilesModified": False,
            "productionAssetModified": False,
        }
        try:
            write_report(failure)
        except Exception:
            pass
        print(json.dumps(failure, indent=2))
        sys.exit(1)

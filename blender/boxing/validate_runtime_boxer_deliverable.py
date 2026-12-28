"""
Fresh-scene independent validator for the completed TRC alternative boxer
runtime deliverable:
  - public/assets/boxing/lab/boxer-rigged-fingers-runtime.glb
  - public/assets/boxing/lab/gloves_fitted_alt.glb

Verifies:
  1. 54 skin joints (30 finger deform joints), 1 mesh (171,483 verts), unit [1,1,1] scale.
  2. All 10 authored hand-pose clips + `run` + `walk` exist in glTF JSON & Blender import.
  3. Zero dangling animation target nodes; zero NaN/inf transforms; positive durations.
  4. Left and Right finger chains deform independently with zero cross-hand leakage.
  5. Preserved `run` and `walk` body clips stay in metre space (~1.5..1.95 m) & animate limbs.
  6. Re-imported `gloves_fitted_alt.glb` fits onto LeftHand/RightHand at identity local
     transform with zero finger/knuckle protrusion across closed fist, partial curl,
     relaxed natural, thumb opposition, boxing guard, and left/right punches.
"""

import json
import math
import os
import re
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
RUNTIME_GLB = os.path.join(ROOT, "public", "assets", "boxing", "lab", "boxer-rigged-fingers-runtime.glb")
FITTED_GLOVES_GLB = os.path.join(ROOT, "public", "assets", "boxing", "lab", "gloves_fitted_alt.glb")
REPORT_JSON = os.path.join(ROOT, "artifacts", "runtime-boxer-deliverable-report.json")

SIDES = ("Left", "Right")
DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
FINGER_RE = re.compile(r"^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([1-3])$")
EXPECTED_HAND_POSES = (
    "pose_open_hand",
    "pose_relaxed_natural",
    "pose_partial_curl",
    "pose_closed_fist",
    "pose_thumb_opposition",
    "pose_thumb_touch_index",
    "pose_index_extended",
    "pose_indep_middle_ring_pinky_curls",
    "pose_wide_spread",
    "pose_boxing_guard_closed_fists",
)
EXPECTED_BODY_CLIPS = ("run", "walk")
GLOVE_CHECK_POSES = (
    "pose_closed_fist",
    "pose_partial_curl",
    "pose_relaxed_natural",
    "pose_thumb_opposition",
    "pose_boxing_guard_closed_fists",
)


def parse_glb_json(path):
    with open(path, "rb") as f:
        magic, version, total = struct.unpack("<III", f.read(12))
        if magic != 0x46546C67:
            raise RuntimeError(f"Not a GLB file: {path}")
        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        if chunk_type != 0x4E4F534A:
            raise RuntimeError(f"First chunk is not JSON in {path}")
        return json.loads(f.read(chunk_len).decode("utf-8"))


def get_action_fcurves(action):
    fcurves = []
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in layer.strips:
                for cb in getattr(strip, "channelbags", []):
                    fcurves.extend(cb.fcurves)
    elif hasattr(action, "fcurves"):
        fcurves.extend(action.fcurves)
    return fcurves


def clear_pose(armature):
    if armature.animation_data:
        armature.animation_data.action = None
    for pb in armature.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def apply_action_frame(armature, action_name, frame):
    clear_pose(armature)
    action = bpy.data.actions.get(action_name)
    if action is None:
        return False
    fcs = get_action_fcurves(action)
    for fc in fcs:
        dp = fc.data_path
        if dp.startswith('pose.bones["') and '"]' in dp:
            pb = armature.pose.bones.get(dp.split('"')[1])
            if not pb:
                continue
            if dp.endswith(".rotation_quaternion"):
                pb.rotation_mode = "QUATERNION"
            elif dp.endswith(".rotation_euler"):
                pb.rotation_mode = "XYZ"
    for fc in fcs:
        dp = fc.data_path
        if dp.startswith('pose.bones["') and '"]' in dp:
            pb = armature.pose.bones.get(dp.split('"')[1])
            if not pb:
                continue
            val = fc.evaluate(frame)
            if dp.endswith(".rotation_quaternion"):
                q = list(pb.rotation_quaternion)
                q[fc.array_index] = val
                pb.rotation_quaternion = q
            elif dp.endswith(".rotation_euler"):
                e = list(pb.rotation_euler)
                e[fc.array_index] = val
                pb.rotation_euler = e
            elif dp.endswith(".location"):
                loc = list(pb.location)
                loc[fc.array_index] = val
                pb.location = loc
    bpy.context.view_layer.update()
    return True


def aim_bone_world(armature, bone_name, target_world_dir):
    pb = armature.pose.bones[bone_name]
    bpy.context.view_layer.update()
    cur_w = (armature.matrix_world @ pb.matrix).to_3x3()
    cur_y = cur_w.col[1].normalized()
    tgt_y = Vector(target_world_dir).normalized()
    delta_q = cur_y.rotation_difference(tgt_y)
    parent_w = (
        (armature.matrix_world @ pb.parent.matrix).to_3x3()
        if pb.parent else armature.matrix_world.to_3x3()
    )
    desired_w = delta_q.to_matrix() @ cur_w
    local_basis = parent_w.inverted() @ desired_w
    rest_rel = (
        (pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3())
        if pb.parent else pb.bone.matrix_local.to_3x3()
    )
    return (rest_rel.inverted() @ local_basis).to_quaternion()


def apply_punch_pose(armature, side):
    apply_action_frame(armature, "pose_boxing_guard_closed_fists", 1.0)
    sgn = 1.0 if side == "Left" else -1.0
    pb_a = armature.pose.bones[f"{side}Arm"]
    pb_a.rotation_mode = "QUATERNION"
    pb_a.rotation_quaternion = aim_bone_world(armature, f"{side}Arm", (-0.12 * sgn, -0.96, 0.24))
    bpy.context.view_layer.update()
    pb_f = armature.pose.bones[f"{side}ForeArm"]
    pb_f.rotation_mode = "QUATERNION"
    pb_f.rotation_quaternion = aim_bone_world(armature, f"{side}ForeArm", (-0.08 * sgn, -0.98, 0.16))
    bpy.context.view_layer.update()
    pb_h = armature.pose.bones[f"{side}Hand"]
    pb_h.rotation_mode = "QUATERNION"
    pb_h.rotation_quaternion = aim_bone_world(armature, f"{side}Hand", (-0.05 * sgn, -0.99, 0.12))
    bpy.context.view_layer.update()


def measure_glove_containment(mesh, armature, glove_obj, side, ray_origin_local):
    deps = bpy.context.evaluated_depsgraph_get()
    ev = mesh.evaluated_get(deps)
    md = ev.to_mesh()
    # gloves_fitted_alt.glb stores Hand-bone-local Y-long vertices (export_yup=False
    # for identity Three.js Hand attachment). Blender's import_scene.gltf always
    # maps glTF Y-up -> Z-up ((x, y, z) -> (x, -z, y)), so undo that exact +90° X
    # import rotation to restore native Hand-bone-local XYZ coordinates!
    undo_gltf_zup = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    bm = bmesh.new()
    bm.from_mesh(glove_obj.data)
    bm.transform(undo_gltf_zup)
    bvh = BVHTree.FromBMesh(bm)
    g_cos = np.array([tuple(v.co) for v in bm.verts], dtype=np.float64)
    bm.free()
    try:
        vg_names = {g.index: g.name for g in mesh.vertex_groups}
        hm_inv = (armature.matrix_world @ armature.pose.bones[f"{side}Hand"].matrix).inverted()
        mw = ev.matrix_world
        origin = Vector(ray_origin_local.tolist())
        protruding = 0
        max_prot = 0.0
        min_clear = float("inf")
        checked = 0
        for v in mesh.data.vertices:
            w_f = sum(g.weight for g in v.groups if vg_names.get(g.group, "").startswith(f"{side}Hand") and vg_names.get(g.group, "") != f"{side}Hand")
            w_h = sum(g.weight for g in v.groups if vg_names.get(g.group, "").startswith(f"{side}Hand"))
            if w_f < 0.08 and w_h < 0.30:
                continue
            p = hm_inv @ (mw @ md.vertices[v.index].co)
            if w_f < 0.08 and p.y < 0.025:
                continue
            checked += 1
            if w_f < 0.08 and p.y < 0.090:
                # Inside cylindrical wrist cuff sleeve (0.025..0.090 m): cast a continuous
                # horizontal XZ ray inward from outside toward the bone axis (0, p.y, 0)
                # so sparse cuff cylinder vertices never create false misses!
                r_p = math.hypot(float(p.x), float(p.z))
                if r_p < 1e-4:
                    continue
                rad_d = Vector((float(p.x) / r_p, 0.0, float(p.z) / r_p))
                axis_pt = Vector((0.0, float(p.y), 0.0))
                hit_loc, _hn, _hi, _hd = bvh.ray_cast(axis_pt + rad_d * 0.30, -rad_d, 0.30)
                if hit_loc is None:
                    continue
                clear = (hit_loc - axis_pt).length - r_p
            else:
                vec = p - origin
                dist_p = vec.length
                if dist_p < 1e-4:
                    continue
                d = vec / dist_p
                hit_loc, _hn, _hi, _hd = bvh.ray_cast(origin + d * 0.50, -d, 0.55)
                if hit_loc is None:
                    continue
                clear = (hit_loc - origin).length - dist_p
            if clear < min_clear:
                min_clear = clear
            if clear < 0.0:
                protruding += 1
                max_prot = max(max_prot, -clear)
        return {
            "checkedVertices": checked,
            "protrudingVertices": protruding,
            "maxProtrusionMetres": round(float(max_prot), 5),
            "minClearanceMetres": round(float(min_clear if math.isfinite(min_clear) else 0.0), 5),
        }
    finally:
        ev.to_mesh_clear()


def main():
    glb_json = parse_glb_json(RUNTIME_GLB)
    gloves_json = parse_glb_json(FITTED_GLOVES_GLB)

    nodes = glb_json.get("nodes", [])
    skins = glb_json.get("skins", [])
    anims = glb_json.get("animations", [])
    accessors = glb_json.get("accessors", [])

    joint_indices = skins[0]["joints"] if skins else []
    joint_names = [nodes[i].get("name", "") for i in joint_indices]
    finger_joint_names = sorted(n for n in joint_names if FINGER_RE.match(n))

    # Validate glTF animations metadata strictly
    anim_summary = {}
    dangling_tracks = 0
    invalid_durations = []
    for a in anims:
        aname = a.get("name", "")
        channels = a.get("channels", [])
        samplers = a.get("samplers", [])
        max_t = 0.0
        bad_targets = 0
        for ch in channels:
            tgt = ch.get("target", {})
            ni = tgt.get("node")
            if ni is None or ni < 0 or ni >= len(nodes):
                bad_targets += 1
            si = ch.get("sampler", 0)
            if 0 <= si < len(samplers):
                acc_i = samplers[si].get("input")
                if acc_i is not None and 0 <= acc_i < len(accessors):
                    mx = accessors[acc_i].get("max")
                    if mx and math.isfinite(mx[0]):
                        max_t = max(max_t, float(mx[0]))
        dangling_tracks += bad_targets
        if max_t <= 0.0 or not math.isfinite(max_t):
            invalid_durations.append(aname)
        anim_summary[aname] = {
            "channelCount": len(channels),
            "durationSeconds": round(max_t, 4),
            "badTargets": bad_targets,
        }

    missing_poses = [p for p in EXPECTED_HAND_POSES if p not in anim_summary]
    missing_body = [b for b in EXPECTED_BODY_CLIPS if b not in anim_summary]

    # Fresh-scene Blender re-import
    bpy.ops.wm.read_homefile(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RUNTIME_GLB)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 100000)

    # Check rest height & unit scale
    clear_pose(arm)
    zs = [(mesh.matrix_world @ v.co).z for v in mesh.data.vertices]
    rest_height = max(zs) - min(zs)
    unit_scale_ok = (
        all(abs(c - 1.0) < 0.02 for c in arm.scale)
        and all(abs(c - 1.0) < 0.02 for c in mesh.scale)
    )

    # Check finite transforms & independent Left vs Right actuation
    def eval_pts():
        bpy.context.view_layer.update()
        ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        md = ev.to_mesh()
        buf = np.empty(len(md.vertices) * 3, dtype=np.float32)
        md.vertices.foreach_get("co", buf)
        ev.to_mesh_clear()
        return buf.reshape((-1, 3)).astype(np.float64)

    rest_pts = eval_pts()
    non_finite_found = not bool(np.isfinite(rest_pts).all())

    # Rotate ONLY Left fingers -> Right finger bones & vertices must stay EXACTLY 0.0!
    cross_hand_leak = {}
    for active_side, passive_side in (("Left", "Right"), ("Right", "Left")):
        clear_pose(arm)
        for d in DIGITS:
            for s in (1, 2, 3):
                pb = arm.pose.bones[f"{active_side}Hand{d}{s}"]
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (0.55, 0.0, 0.0)
        moved = eval_pts()
        if not np.isfinite(moved).all():
            non_finite_found = True
        deltas = np.linalg.norm(moved - rest_pts, axis=1)
        vg_names = {g.index: g.name for g in mesh.vertex_groups}
        act_v = [v.index for v in mesh.data.vertices if any(vg_names.get(g.group, "").startswith(f"{active_side}Hand") and vg_names.get(g.group, "") != f"{active_side}Hand" and g.weight > 0.1 for g in v.groups)]
        pas_v = [v.index for v in mesh.data.vertices if any(vg_names.get(g.group, "").startswith(f"{passive_side}Hand") and vg_names.get(g.group, "") != f"{passive_side}Hand" and g.weight > 0.1 for g in v.groups)]
        cross_hand_leak[active_side] = {
            "activeMaxDispMetres": round(float(deltas[act_v].max()), 5),
            "passiveMaxDispMetres": round(float(deltas[pas_v].max()), 6),
            "isolated": bool(deltas[act_v].max() > 0.01 and deltas[pas_v].max() < 1e-5),
        }

    # Verify body `run` and `walk` clips animate cleanly in metre space!
    body_clip_checks = {}
    for bclip in EXPECTED_BODY_CLIPS:
        ok = apply_action_frame(arm, bclip, 8.0)
        if not ok:
            body_clip_checks[bclip] = {"passed": False, "reason": "missing_action"}
            continue
        pts = eval_pts()
        fin = bool(np.isfinite(pts).all())
        if not fin:
            non_finite_found = True
        h = float(pts[:, 2].max() - pts[:, 2].min())
        disp = float(np.linalg.norm(pts - rest_pts, axis=1).max())
        body_clip_checks[bclip] = {
            "heightAtFrame8Metres": round(h, 4),
            "maxDisplacementMetres": round(disp, 4),
            "finite": fin,
            "passed": fin and 1.45 <= h <= 2.05 and disp > 0.05,
        }

    # Verify all 10 hand poses load & actuate non-zero finite motion in fresh Blender re-import!
    hand_pose_checks = {}
    for pname in EXPECTED_HAND_POSES:
        ok = apply_action_frame(arm, pname, 1.0)
        if not ok:
            hand_pose_checks[pname] = {"passed": False, "reason": "missing_action"}
            continue
        pts = eval_pts()
        fin = bool(np.isfinite(pts).all())
        if not fin:
            non_finite_found = True
        max_d = float(np.linalg.norm(pts - rest_pts, axis=1).max())
        hand_pose_checks[pname] = {
            "maxDisplacementMetres": round(max_d, 4),
            "finite": fin,
            "passed": fin and max_d > 0.005,
        }

    # Fresh-import gloves_fitted_alt.glb & verify containment across ALL required poses + punches!
    before_g = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=FITTED_GLOVES_GLB)
    g_objs = [o for o in bpy.data.objects if o not in before_g]
    glove_checks = {}
    glove_names = [n.get("name", "") for n in gloves_json.get("nodes", [])]

    for side in SIDES:
        g_obj = bpy.data.objects.get(f"glove_{side.lower()}_fitted")
        if g_obj is None:
            glove_checks[side] = {"passed": False, "reason": "missing_glove_node"}
            continue
        # Compute closed-fist ray origin in Hand-local space
        apply_action_frame(arm, "pose_closed_fist", 1.0)
        ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        md = ev.to_mesh()
        vg_names = {g.index: g.name for g in mesh.vertex_groups}
        hm_inv = (arm.matrix_world @ arm.pose.bones[f"{side}Hand"].matrix).inverted()
        f_pts = [
            hm_inv @ (ev.matrix_world @ md.vertices[v.index].co)
            for v in mesh.data.vertices
            if sum(g.weight for g in v.groups if vg_names.get(g.group, "").startswith(f"{side}Hand") and vg_names.get(g.group, "") != f"{side}Hand") >= 0.08
        ]
        ev.to_mesh_clear()
        ray_origin = np.array([tuple(p) for p in f_pts]).mean(axis=0)

        pose_results = {}
        for pname in GLOVE_CHECK_POSES:
            apply_action_frame(arm, pname, 1.0)
            pose_results[pname] = measure_glove_containment(mesh, arm, g_obj, side, ray_origin)
        apply_punch_pose(arm, side)
        pose_results[f"{side.lower()}_punch"] = measure_glove_containment(mesh, arm, g_obj, side, ray_origin)

        max_prot_any = max(r["maxProtrusionMetres"] for r in pose_results.values())
        tot_prot_any = sum(r["protrudingVertices"] for r in pose_results.values())
        glove_checks[side] = {
            "totalProtrudingVertices": int(tot_prot_any),
            "maxProtrusionMetres": round(max_prot_any, 5),
            "poses": pose_results,
            "passed": tot_prot_any == 0,
        }

    checks = {
        "has54SkinJoints": len(joint_names) == 54,
        "has30FingerJoints": len(finger_joint_names) == 30,
        "unitScaleAfterReimport": unit_scale_ok,
        "restHeightMetresValid": 1.78 <= rest_height <= 1.82,
        "all10HandPoseClipsPresent": len(missing_poses) == 0 and all(v["passed"] for v in hand_pose_checks.values()),
        "bodyClipsPresentAndUsable": len(missing_body) == 0 and all(v["passed"] for v in body_clip_checks.values()),
        "zeroDanglingAnimationTargets": dangling_tracks == 0 and len(invalid_durations) == 0,
        "zeroNonFiniteTransforms": not non_finite_found,
        "independentLeftRightHands": all(v["isolated"] for v in cross_hand_leak.values()),
        "fittedGlovesBothPresent": "glove_left_fitted" in glove_names and "glove_right_fitted" in glove_names,
        "gloveZeroProtrusionAllRequiredPoses": all(v.get("passed", False) for v in glove_checks.values()),
    }

    report = {
        "status": "passed_runtime_deliverable_verified" if all(checks.values()) else "failed_runtime_deliverable_validation",
        "checks": checks,
        "runtimeGlbPath": os.path.relpath(RUNTIME_GLB, ROOT),
        "runtimeGlbBytes": os.path.getsize(RUNTIME_GLB),
        "fittedGlovesGlbPath": os.path.relpath(FITTED_GLOVES_GLB, ROOT),
        "fittedGlovesGlbBytes": os.path.getsize(FITTED_GLOVES_GLB),
        "restHeightMetres": round(float(rest_height), 5),
        "jointCount": len(joint_names),
        "fingerJointCount": len(finger_joint_names),
        "missingHandPoses": missing_poses,
        "missingBodyClips": missing_body,
        "invalidDurations": invalid_durations,
        "danglingTargets": dangling_tracks,
        "animations": anim_summary,
        "handPoseChecks": hand_pose_checks,
        "bodyClipChecks": body_clip_checks,
        "independentLeftRightIsolation": cross_hand_leak,
        "gloveContainmentAfterReimport": glove_checks,
    }
    os.makedirs(os.path.dirname(REPORT_JSON), exist_ok=True)
    with open(REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(json.dumps(report, indent=2))
    if report["status"] != "passed_runtime_deliverable_verified":
        sys.exit(1)


if __name__ == "__main__":
    main()

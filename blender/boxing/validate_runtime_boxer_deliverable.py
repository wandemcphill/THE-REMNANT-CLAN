"""
Fresh-scene independent validator for the completed V7 experimental TRC
alternative boxer deliverable:
  - public/assets/boxing/lab/boxer-rigged-fingers-runtime.glb (57 joints, 17 clips,
    `char1` + glossy eyeball spheres `char1_eyes` + oral cavity/teeth/tongue `char1_mouth`)
  - public/assets/boxing/lab/gloves_fitted_alt.glb (2 finger-skinned glove meshes,
    0.42 dome / 0.50 thumb MCP-biased flexion)
"""

import json
import math
import os
import re
import struct
import sys

import bpy
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
RUNTIME_GLB = os.path.join(ROOT, "public", "assets", "boxing", "lab", "boxer-rigged-fingers-runtime.glb")
SKINNED_GLOVES_GLB = os.path.join(ROOT, "public", "assets", "boxing", "lab", "gloves_fitted_alt.glb")
MMA_GLOVES_GLB = os.path.join(ROOT, "public", "assets", "boxing", "lab", "gloves_mma_alt.glb")
REPORT_JSON = os.path.join(ROOT, "artifacts", "runtime-boxer-deliverable-report.json")

DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
FACIAL_BONES = ("Jaw", "LeftEye", "RightEye")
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
EXPECTED_FACE_CLIPS = (
    "face_neutral",
    "face_jaw_open",
    "face_jaw_clench",
    "face_eyes_left_right",
    "face_eyes_up_down",
)
EXPECTED_BODY_CLIPS = ("run", "walk")


def parse_glb_json(path):
    with open(path, "rb") as f:
        magic, _version, _total = struct.unpack("<III", f.read(12))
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


def eval_pts(obj):
    bpy.context.view_layer.update()
    ev = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    md = ev.to_mesh()
    buf = np.empty(len(md.vertices) * 3, dtype=np.float32)
    md.vertices.foreach_get("co", buf)
    ev.to_mesh_clear()
    return buf.reshape((-1, 3)).astype(np.float64)


def main():
    glb_json = parse_glb_json(RUNTIME_GLB)
    gloves_json = parse_glb_json(SKINNED_GLOVES_GLB)
    mma_json = parse_glb_json(MMA_GLOVES_GLB)

    nodes = glb_json.get("nodes", [])
    skins = glb_json.get("skins", [])
    anims = glb_json.get("animations", [])
    accessors = glb_json.get("accessors", [])

    joint_names = [nodes[i].get("name", "") for i in (skins[0]["joints"] if skins else [])]
    finger_joint_names = sorted(n for n in joint_names if FINGER_RE.match(n))
    facial_joint_names = sorted(n for n in joint_names if n in FACIAL_BONES)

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
            ni = ch.get("target", {}).get("node")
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
    missing_face = [f for f in EXPECTED_FACE_CLIPS if f not in anim_summary]
    missing_body = [b for b in EXPECTED_BODY_CLIPS if b not in anim_summary]

    # Fresh-scene Blender re-import of runtime 57-joint boxer (body + eyes + mouth!)
    bpy.ops.wm.read_homefile(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RUNTIME_GLB)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 100000)
    eyes_obj = next((o for o in bpy.data.objects if o.type == "MESH" and "eye" in o.name.lower()), None)
    mouth_obj = next((o for o in bpy.data.objects if o.type == "MESH" and "mouth" in o.name.lower()), None)
    has_eye_mouth_meshes = bool(eyes_obj is not None and mouth_obj is not None and len(eyes_obj.data.vertices) >= 500 and len(mouth_obj.data.vertices) >= 500)

    clear_pose(arm)
    rest_pts = eval_pts(mesh)
    non_finite_found = not bool(np.isfinite(rest_pts).all())
    zs = [(mesh.matrix_world @ v.co).z for v in mesh.data.vertices]
    rest_height = max(zs) - min(zs)
    unit_scale_ok = (
        all(abs(c - 1.0) < 0.02 for c in arm.scale)
        and all(abs(c - 1.0) < 0.02 for c in mesh.scale)
    )

    # Independent Left vs Right finger actuation
    vg_names = {g.index: g.name for g in mesh.vertex_groups}
    cross_hand_leak = {}
    for active_side, passive_side in (("Left", "Right"), ("Right", "Left")):
        clear_pose(arm)
        for d in DIGITS:
            for s in (1, 2, 3):
                pb = arm.pose.bones[f"{active_side}Hand{d}{s}"]
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (0.55, 0.0, 0.0)
        moved = eval_pts(mesh)
        if not np.isfinite(moved).all():
            non_finite_found = True
        deltas = np.linalg.norm(moved - rest_pts, axis=1)
        act_v = [v.index for v in mesh.data.vertices if any(vg_names.get(g.group, "").startswith(f"{active_side}Hand") and vg_names.get(g.group, "") != f"{active_side}Hand" and g.weight > 0.1 for g in v.groups)]
        pas_v = [v.index for v in mesh.data.vertices if any(vg_names.get(g.group, "").startswith(f"{passive_side}Hand") and vg_names.get(g.group, "") != f"{passive_side}Hand" and g.weight > 0.1 for g in v.groups)]
        cross_hand_leak[active_side] = {
            "activeMaxDispMetres": round(float(deltas[act_v].max()), 5),
            "passiveMaxDispMetres": round(float(deltas[pas_v].max()), 6),
            "isolated": bool(deltas[act_v].max() > 0.01 and deltas[pas_v].max() < 1e-5),
        }

    # Independent facial bone deformation (`Jaw` on char1+char1_mouth; `LeftEye`/`RightEye` on char1_eyes!)
    facial_tests = {}
    clear_pose(arm)
    eye_rest = eval_pts(eyes_obj) if eyes_obj is not None else None
    mouth_rest = eval_pts(mouth_obj) if mouth_obj is not None else None
    for fname, rot, tgt_obj, tgt_rest in (
        ("Jaw", (0.28, 0.0, 0.0), mesh, rest_pts),
        ("LeftEye", (0.0, 0.0, 0.32), eyes_obj, eye_rest),
        ("RightEye", (0.0, 0.0, 0.32), eyes_obj, eye_rest),
    ):
        clear_pose(arm)
        pb = arm.pose.bones.get(fname)
        if pb is None or tgt_obj is None or tgt_rest is None:
            facial_tests[fname] = {"passed": False, "reason": "missing_bone_or_mesh"}
            continue
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = rot
        moved = eval_pts(tgt_obj)
        body_moved = eval_pts(mesh) if tgt_obj is not mesh else moved
        if not np.isfinite(moved).all():
            non_finite_found = True
        deltas = np.linalg.norm(moved - tgt_rest, axis=1)
        vg = tgt_obj.vertex_groups.get(fname)
        vidxs = [v.index for v in tgt_obj.data.vertices if vg and any(g.group == vg.index and g.weight > 0.05 for g in v.groups)]
        max_d = float(deltas[vidxs].max()) if vidxs else 0.0
        moved_cnt = int((deltas[vidxs] > 0.0005).sum()) if vidxs else 0
        body_v = [v.index for v in mesh.data.vertices if v.co.z < 1.35]
        body_leak = float(np.linalg.norm(body_moved[body_v] - rest_pts[body_v], axis=1).max())
        extra = {}
        if fname == "Jaw" and mouth_obj is not None and mouth_rest is not None:
            md = np.linalg.norm(eval_pts(mouth_obj) - mouth_rest, axis=1)
            extra["mouthTeethMovedVerts"] = int((md > 0.002).sum())
            extra["mouthTeethMaxDispMetres"] = round(float(md.max()), 5)
        facial_tests[fname] = {
            "targetMesh": tgt_obj.name,
            "weightedVertices": len(vidxs),
            "movedVertices": moved_cnt,
            "maxDisplacementMetres": round(max_d, 5),
            "bodyLeakMetres": round(body_leak, 6),
            **extra,
            "passed": len(vidxs) >= 30 and moved_cnt >= 20 and max_d > 0.0025 and body_leak < 1e-5,
        }

    # Verify wide face clip ranges (`face_jaw_open` >= 0.015 m chin drop; `face_eyes_left_right` >= 0.003 m cornea travel!)
    clear_pose(arm)
    apply_action_frame(arm, "face_jaw_open", 1.0)
    jaw_open_disp = float(np.linalg.norm(eval_pts(mesh) - rest_pts, axis=1).max())
    apply_action_frame(arm, "face_eyes_left_right", 7.0)
    eye_lr_disp = float(np.linalg.norm(eval_pts(eyes_obj) - eye_rest, axis=1).max()) if (eyes_obj and eye_rest is not None) else 0.0
    wide_face_ok = jaw_open_disp >= 0.015 and eye_lr_disp >= 0.003

    # Verify all 10 hand poses + 5 face clips + 2 body clips animate cleanly
    hand_pose_checks = {}
    for pname in EXPECTED_HAND_POSES:
        ok = apply_action_frame(arm, pname, 1.0)
        pts = eval_pts(mesh)
        fin = bool(np.isfinite(pts).all())
        max_d = float(np.linalg.norm(pts - rest_pts, axis=1).max())
        hand_pose_checks[pname] = {"maxDisplacementMetres": round(max_d, 4), "finite": fin, "passed": ok and fin and max_d > 0.005}

    face_clip_checks = {}
    for fname in EXPECTED_FACE_CLIPS:
        ok = apply_action_frame(arm, fname, 7.0 if "eyes" in fname else 1.0)
        tgt = eyes_obj if ("eyes" in fname and eyes_obj is not None) else mesh
        tgt_r = eye_rest if ("eyes" in fname and eye_rest is not None) else rest_pts
        pts = eval_pts(tgt)
        fin = bool(np.isfinite(pts).all())
        max_d = float(np.linalg.norm(pts - tgt_r, axis=1).max())
        min_expected = 0.0 if fname == "face_neutral" else 0.0015
        face_clip_checks[fname] = {"targetMesh": tgt.name, "maxDisplacementMetres": round(max_d, 5), "finite": fin, "passed": ok and fin and max_d >= min_expected}

    body_clip_checks = {}
    for bclip in EXPECTED_BODY_CLIPS:
        ok = apply_action_frame(arm, bclip, 8.0)
        pts = eval_pts(mesh)
        fin = bool(np.isfinite(pts).all())
        h = float(pts[:, 2].max() - pts[:, 2].min())
        disp = float(np.linalg.norm(pts - rest_pts, axis=1).max())
        body_clip_checks[bclip] = {"heightAtFrame8Metres": round(h, 4), "maxDisplacementMetres": round(disp, 4), "finite": fin, "passed": ok and fin and 1.45 <= h <= 2.05 and disp > 0.05}

    # Verify skinned gloves GLB in a fresh scene!
    bpy.ops.wm.read_homefile(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SKINNED_GLOVES_GLB)
    g_skins = gloves_json.get("skins", [])
    g_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    g_meshes = {o.name: o for o in bpy.data.objects if o.type == "MESH"}
    glove_skin_checks = {}
    for side in ("Left", "Right"):
        gm = g_meshes.get(f"glove_{side.lower()}_skinned")
        if gm is None or g_arm is None:
            glove_skin_checks[side] = {"passed": False, "reason": "missing_skinned_glove_or_armature"}
            continue
        clear_pose(g_arm)
        g_rest = eval_pts(gm)
        # Curl all 15 fingers on `side` -> padded dome & thumb must visibly deform!
        for d in DIGITS:
            for s in (1, 2, 3):
                pb = g_arm.pose.bones[f"{side}Hand{d}{s}"]
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (1.1, 0.0, 0.0)
        g_curled = eval_pts(gm)
        g_deltas = np.linalg.norm(g_curled - g_rest, axis=1)
        g_moved = int((g_deltas > 0.002).sum())
        max_gd = float(g_deltas.max())
        active_vgs = sum(1 for g in gm.vertex_groups if any(any(a.group == g.index and a.weight > 0.01 for a in v.groups) for v in gm.data.vertices))
        # Ensure max influences <= 4
        max_inf = max(sum(1 for a in v.groups if a.weight > 1e-4) for v in gm.data.vertices)
        glove_skin_checks[side] = {
            "vertexCount": len(gm.data.vertices),
            "activeVertexGroups": int(active_vgs),
            "maxInfluences": int(max_inf),
            "movedVerticesOnCurl": g_moved,
            "maxDisplacementOnCurlMetres": round(max_gd, 5),
            "finite": bool(np.isfinite(g_curled).all()),
            "passed": active_vgs >= 12 and max_inf <= 4 and g_moved >= 150 and max_gd > 0.008 and bool(np.isfinite(g_curled).all()),
        }

    # Verify open-finger finger-skinned MMA gloves GLB in a fresh scene!
    bpy.ops.wm.read_homefile(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=MMA_GLOVES_GLB)
    m_skins = mma_json.get("skins", [])
    m_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    m_meshes = {o.name: o for o in bpy.data.objects if o.type == "MESH"}
    mma_glove_checks = {}
    for side in ("Left", "Right"):
        mm = m_meshes.get(f"mma_glove_{side.lower()}_skinned")
        if mm is None or m_arm is None:
            mma_glove_checks[side] = {"passed": False, "reason": "missing_mma_glove_or_armature"}
            continue
        clear_pose(m_arm)
        m_rest = eval_pts(mm)
        # Rotate ONLY Index1 to prove independent individual finger-stall deformation!
        pb_idx = m_arm.pose.bones[f"{side}HandIndex1"]
        pb_idx.rotation_mode = "XYZ"
        pb_idx.rotation_euler = (0.95, 0.0, 0.25)
        m_moved = eval_pts(mm)
        m_deltas = np.linalg.norm(m_moved - m_rest, axis=1)
        idx_vg = mm.vertex_groups.get(f"{side}HandIndex1")
        pnk_vg = mm.vertex_groups.get(f"{side}HandPinky1")
        idx_v = [v.index for v in mm.data.vertices if idx_vg and any(a.group == idx_vg.index and a.weight > 0.5 for a in v.groups)]
        pnk_v = [v.index for v in mm.data.vertices if pnk_vg and any(a.group == pnk_vg.index and a.weight > 0.9 for a in v.groups)]
        idx_max = float(m_deltas[idx_v].max()) if idx_v else 0.0
        pnk_leak = float(m_deltas[pnk_v].max()) if pnk_v else 0.0
        active_vgs = sum(1 for g in mm.vertex_groups if any(any(a.group == g.index and a.weight > 0.01 for a in v.groups) for v in mm.data.vertices))
        max_inf = max(sum(1 for a in v.groups if a.weight > 1e-4) for v in mm.data.vertices)
        mma_glove_checks[side] = {
            "vertexCount": len(mm.data.vertices),
            "activeVertexGroups": int(active_vgs),
            "maxInfluences": int(max_inf),
            "indexStallMaxDispMetres": round(idx_max, 5),
            "pinkyStallLeakMetres": round(pnk_leak, 6),
            "finite": bool(np.isfinite(m_moved).all()),
            "passed": active_vgs >= 6 and max_inf <= 4 and idx_max > 0.015 and pnk_leak < 1e-5 and bool(np.isfinite(m_moved).all()),
        }

    checks = {
        "has57SkinJoints": len(joint_names) == 57,
        "has30FingerJoints": len(finger_joint_names) == 30,
        "has3FacialJoints": facial_joint_names == ["Jaw", "LeftEye", "RightEye"],
        "hasEyeballAndMouthMeshes": has_eye_mouth_meshes,
        "wideFaceArticulationValid": wide_face_ok,
        "unitScaleAfterReimport": unit_scale_ok,
        "restHeightMetresValid": 1.78 <= rest_height <= 1.82,
        "all10HandPoseClipsPresent": len(missing_poses) == 0 and all(v["passed"] for v in hand_pose_checks.values()),
        "all5FacialClipsPresent": len(missing_face) == 0 and all(v["passed"] for v in face_clip_checks.values()),
        "bodyClipsPresentAndUsable": len(missing_body) == 0 and all(v["passed"] for v in body_clip_checks.values()),
        "zeroDanglingAnimationTargets": dangling_tracks == 0 and len(invalid_durations) == 0,
        "zeroNonFiniteTransforms": not non_finite_found,
        "independentLeftRightHands": all(v["isolated"] for v in cross_hand_leak.values()),
        "facialBonesDeformIndependently": all(v["passed"] for v in facial_tests.values()),
        "skinnedGlovesValidAndDeform": len(g_skins) >= 1 and all(v.get("passed", False) for v in glove_skin_checks.values()),
        "mmaGlovesValidAndIndependentFingers": len(m_skins) >= 1 and all(v.get("passed", False) for v in mma_glove_checks.values()),
    }

    report = {
        "status": "passed_v8_deliverable_verified" if all(checks.values()) else "failed_v8_deliverable_validation",
        "checks": checks,
        "wideFaceDispMetres": {"jawOpen": round(jaw_open_disp, 5), "eyesLeftRight": round(eye_lr_disp, 5)},
        "runtimeGlbPath": os.path.relpath(RUNTIME_GLB, ROOT),
        "runtimeGlbBytes": os.path.getsize(RUNTIME_GLB),
        "skinnedGlovesGlbPath": os.path.relpath(SKINNED_GLOVES_GLB, ROOT),
        "skinnedGlovesGlbBytes": os.path.getsize(SKINNED_GLOVES_GLB),
        "mmaGlovesGlbPath": os.path.relpath(MMA_GLOVES_GLB, ROOT),
        "mmaGlovesGlbBytes": os.path.getsize(MMA_GLOVES_GLB),
        "restHeightMetres": round(float(rest_height), 5),
        "jointCount": len(joint_names),
        "fingerJointCount": len(finger_joint_names),
        "facialJointNames": facial_joint_names,
        "missingHandPoses": missing_poses,
        "missingFaceClips": missing_face,
        "missingBodyClips": missing_body,
        "invalidDurations": invalid_durations,
        "danglingTargets": dangling_tracks,
        "animations": anim_summary,
        "handPoseChecks": hand_pose_checks,
        "faceClipChecks": face_clip_checks,
        "facialBoneTests": facial_tests,
        "bodyClipChecks": body_clip_checks,
        "independentLeftRightIsolation": cross_hand_leak,
        "skinnedGlovesChecks": glove_skin_checks,
        "mmaGlovesChecks": mma_glove_checks,
    }
    os.makedirs(os.path.dirname(REPORT_JSON), exist_ok=True)
    with open(REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(json.dumps(report, indent=2))
    if report["status"] != "passed_v8_deliverable_verified":
        sys.exit(1)


if __name__ == "__main__":
    main()

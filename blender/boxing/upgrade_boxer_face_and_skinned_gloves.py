"""
Upgrade the V5 experimental TRC alternative boxer (54 joints, rigid fitted gloves)
to the complete V6 experimental rig (57 joints + finger-skinned gloves):
  1. Preserves all 30 V4 manual finger bones & weights bit-for-bit.
  2. Adds Ara3D-named facial bones `Jaw`, `LeftEye`, and `RightEye` under `Head`,
     with smooth UV-seam-welded weights painted strictly from `Head`'s share
     (leaving neck, body, hands, and all 30 finger groups untouched).
  3. Authors 5 facial animation clips (`face_neutral`, `face_jaw_open`,
     `face_jaw_clench`, `face_eyes_left_right`, `face_eyes_up_down`).
  4. Replaces the rigid gloves output (`public/assets/boxing/lab/gloves_fitted_alt.glb`)
     with a true **finger-skinned** glove pair (`glove_left_skinned`,
     `glove_right_skinned`) bound to the exact 57-joint Armature:
       - wrist cuff & Velcro band stay 100% locked to LeftHand/RightHand,
       - thumb lobe follows Thumb1..3,
       - padded palm/knuckle dome follows Index/Middle/Ring/Pinky 1..3 smoothly
         so the leather glove flexes live across open_hand, wide_spread,
         relaxed_natural, partial_curl, closed_fist, thumb_opposition, guard,
         and left/right punches!
  5. Exports `public/assets/boxing/lab/boxer-rigged-fingers-runtime.glb` with
     57 joints and all 17 clips (10 hand + 5 face + run + walk).

Never modifies Ara3D, production assets, or any of the three protected source GLBs.
"""

import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
ARTIFACTS = os.path.join(ROOT, "artifacts")
COMPLETE_BLEND = os.path.join(ARTIFACTS, "boxer-finger-weight-paint-complete.blend")
SOURCE_GLOVES_GLB = os.path.join(ROOT, "public", "assets", "boxing", "cosmetics", "gloves_pack.glb")
LAB_OUT_DIR = os.path.join(ROOT, "public", "assets", "boxing", "lab")
RUNTIME_BOXER_GLB = os.path.join(LAB_OUT_DIR, "boxer-rigged-fingers-runtime.glb")
SKINNED_GLOVES_GLB = os.path.join(LAB_OUT_DIR, "gloves_fitted_alt.glb")
V6_REPORT_JSON = os.path.join(ARTIFACTS, "v6-face-and-skinned-gloves-report.json")
VISUAL_DIR = os.path.join(ARTIFACTS, "v6-renders")

SIDES = ("Left", "Right")
FOUR_FINGERS = ("Index", "Middle", "Ring", "Pinky")
DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
SEGMENTS = (1, 2, 3)

HAND_POSE_ACTIONS = (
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
FACE_ACTIONS = (
    "face_neutral",
    "face_jaw_open",
    "face_jaw_clench",
    "face_eyes_left_right",
    "face_eyes_up_down",
)
BODY_ACTIONS = ("run", "walk")

# Anatomically measured facial landmarks on the 1.800 m metre-space mesh (Z-up, facing -Y)
JAW_HEAD = Vector((0.0, 0.015, 1.635))
JAW_TAIL = Vector((0.0, -0.098, 1.560))
LEFT_EYE_CENTER = Vector((0.0317, -0.0750, 1.6820))
RIGHT_EYE_CENTER = Vector((-0.0351, -0.0750, 1.6832))
LEFT_EYE_SURFACE = Vector((0.0317, -0.0878, 1.6820))
RIGHT_EYE_SURFACE = Vector((-0.0351, -0.0882, 1.6832))


def smoothstep(e0, e1, x):
    if e1 <= e0:
        return 1.0 if x >= e1 else 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def clear_pose(armature):
    if armature.animation_data:
        armature.animation_data.action = None
    for pb in armature.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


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


def apply_action(armature, action_name, frame=1.0):
    clear_pose(armature)
    action = bpy.data.actions.get(action_name)
    if action is None:
        raise RuntimeError("Missing action: " + action_name)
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


def apply_overlay_action(armature, action_name, frame=1.0):
    """Apply only facial/hand bones without clearing existing arm/body pose."""
    action = bpy.data.actions.get(action_name)
    fcs = get_action_fcurves(action)
    for fc in fcs:
        dp = fc.data_path
        if dp.startswith('pose.bones["') and '"]' in dp:
            pb = armature.pose.bones.get(dp.split('"')[1])
            if not pb:
                continue
            if dp.endswith(".rotation_euler"):
                pb.rotation_mode = "XYZ"
                e = list(pb.rotation_euler)
                e[fc.array_index] = fc.evaluate(frame)
                pb.rotation_euler = e
    bpy.context.view_layer.update()


def add_facial_bones(armature):
    """Add exact Ara3D-named `Jaw`, `LeftEye`, and `RightEye` bones under `Head`."""
    clear_pose(armature)
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    created = {}
    try:
        ebones = armature.data.edit_bones
        head_eb = ebones.get("Head")
        if head_eb is None:
            raise RuntimeError("Missing Head bone.")

        for nm in ("Jaw", "LeftEye", "RightEye"):
            old = ebones.get(nm)
            if old is not None:
                ebones.remove(old)

        # Jaw: TMJ -> chin tip, aligned so +rotation_euler.x swings chin DOWNWARD (-Z)!
        jaw = ebones.new("Jaw")
        jaw.head = JAW_HEAD
        jaw.tail = JAW_TAIL
        jaw.use_deform = True
        jaw.use_connect = False
        jaw.parent = head_eb
        # Positive local X moves tail (+Y local) toward local +Z.
        # Set jaw +Z toward (+0, -0.55, -0.84) -> downward & forward? Wait: chin opens DOWNWARD & BACK (+Y, -Z)!
        jaw.align_roll(Vector((0.0, 0.55, -0.84)).normalized())
        created["Jaw"] = {
            "head": [round(float(c), 4) for c in jaw.head],
            "tail": [round(float(c), 4) for c in jaw.tail],
            "lengthMetres": round(float((jaw.tail - jaw.head).length), 4),
        }

        # Eyes: eyeball center -> forward corneal surface (-Y), aligned so:
        #   local +Z points UP (+Z world) => +rotation_euler.z turns gaze LEFT/RIGHT cleanly!
        #   local +X points LEFT (+X world) => +rotation_euler.x tilts gaze UP/DOWN cleanly!
        for ename, e_ctr in (("LeftEye", LEFT_EYE_CENTER), ("RightEye", RIGHT_EYE_CENTER)):
            eb = ebones.new(ename)
            eb.head = e_ctr
            eb.tail = e_ctr + Vector((0.0, -0.024, 0.0))
            eb.use_deform = True
            eb.use_connect = False
            eb.parent = head_eb
            eb.align_roll(Vector((0.0, 0.0, 1.0)))
            created[ename] = {
                "head": [round(float(c), 4) for c in eb.head],
                "tail": [round(float(c), 4) for c in eb.tail],
                "lengthMetres": round(float((eb.tail - eb.head).length), 4),
            }
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    return created


def build_seam_groups(mesh, indices):
    buckets = {}
    for vi in indices:
        co = mesh.data.vertices[vi].co
        key = (int(round(co.x * 20000.0)), int(round(co.y * 20000.0)), int(round(co.z * 20000.0)))
        buckets.setdefault(key, []).append(vi)
    return buckets


def paint_facial_weights(mesh):
    """
    Split `Head` weight share cleanly into `Jaw`, `LeftEye`, and `RightEye` on the
    fused photogrammetry head skin shell (strictly preserving all neck, body,
    hand, and 30 finger weights, <= 4 influences, 1.0 normalized, 0.0 seam diff).
    """
    head_vg = mesh.vertex_groups.get("Head")
    if head_vg is None:
        raise RuntimeError("Mesh missing Head vertex group.")
    vg_by_name = {g.name: g for g in mesh.vertex_groups}
    for nm in ("Jaw", "LeftEye", "RightEye"):
        vg = mesh.vertex_groups.get(nm)
        if vg is None:
            vg = mesh.vertex_groups.new(name=nm)
        else:
            vg.remove(list(range(len(mesh.data.vertices))))
        vg_by_name[nm] = vg

    idx_to_name = {g.index: g.name for g in mesh.vertex_groups}
    backup = bpy.data.objects.get("boxer-rigged - ORIGINAL HAND WEIGHTS BACKUP")
    b_idx_to_name = {g.index: g.name for g in backup.vertex_groups} if backup else {}
    head_indices = []
    vertex_final = {}

    for v in mesh.data.vertices:
        if v.co.z < 1.525:
            continue
        # Read clean original head weights from protected backup so repeated runs stay 100% idempotent!
        if backup is not None:
            orig = {b_idx_to_name[g.group]: float(g.weight) for g in backup.data.vertices[v.index].groups if g.weight > 1e-6}
        else:
            orig = {idx_to_name[g.group]: float(g.weight) for g in v.groups if g.weight > 1e-6 and idx_to_name.get(g.group) not in ("Jaw", "LeftEye", "RightEye")}
        head_share = orig.get("Head", 0.0)
        if head_share <= 0.05:
            continue
        head_indices.append(v.index)
        x, y, z = float(v.co.x), float(v.co.y), float(v.co.z)

        # 1. Eye gaze weights: tight oval strictly over visible iris/sclera surface (zero eyebrow/cheek bleed!)
        w_le = 0.0
        w_re = 0.0
        if y < -0.078:
            for ename, surf in (("LeftEye", LEFT_EYE_SURFACE), ("RightEye", RIGHT_EYE_SURFACE)):
                dx = (x - surf.x) / 0.0115
                dz = (z - surf.z) / 0.0062
                r2 = dx * dx + dz * dz
                if r2 < 1.0:
                    val = 0.85 * (1.0 - r2) ** 1.4
                    if ename == "LeftEye":
                        w_le = val
                    else:
                        w_re = val

        # 2. Jaw weights: lower lip, chin, underside of jaw (zero upper lip/nose/cheek/ear distortion!)
        w_jaw = 0.0
        if y < 0.012 and 1.540 <= z < 1.610:
            # Smooth vertical drop strictly below mouth crease (z = 1.604) to keep upper lip firm
            v_top = 1.0 - smoothstep(1.584, 1.606, z)
            # Taper cleanly out above neck base
            v_bot = smoothstep(1.540, 1.558, z)
            # Taper gently across lateral jaw corners (ear/TMJ stays anchored to Head!)
            v_lat = 1.0 - smoothstep(0.032, 0.068, abs(x))
            # Fade gently posteriorly toward TMJ hinge
            v_ant = 1.0 - smoothstep(-0.045, 0.012, y)
            w_jaw = 0.90 * v_top * v_bot * v_lat * v_ant

        total_facial = w_le + w_re + w_jaw
        if total_facial <= 1e-4:
            vertex_final[v.index] = orig
            continue

        total_facial = min(0.95, total_facial)
        scale_f = total_facial / (w_le + w_re + w_jaw)
        new_w = {k: val for k, val in orig.items() if k != "Head"}
        new_w["Head"] = head_share * (1.0 - total_facial)
        if w_jaw > 1e-4:
            new_w["Jaw"] = head_share * w_jaw * scale_f
        if w_le > 1e-4:
            new_w["LeftEye"] = head_share * w_le * scale_f
        if w_re > 1e-4:
            new_w["RightEye"] = head_share * w_re * scale_f

        # Enforce <= 4 influences & exact 1.0 sum
        top4 = sorted(new_w.items(), key=lambda kv: kv[1], reverse=True)[:4]
        tot = sum(val for _, val in top4)
        vertex_final[v.index] = {k: val / tot for k, val in top4}

    # Weld coincident UV seams across the head region to exact 0.0 weight diff!
    seams = build_seam_groups(mesh, head_indices)
    for verts in seams.values():
        if len(verts) <= 1:
            continue
        avg = {}
        for vi in verts:
            for gn, val in vertex_final[vi].items():
                avg[gn] = avg.get(gn, 0.0) + val
        top4 = sorted(avg.items(), key=lambda kv: kv[1], reverse=True)[:4]
        tot = sum(val for _, val in top4)
        normed = {k: val / tot for k, val in top4}
        for vi in verts:
            vertex_final[vi] = normed

    # Write back strictly to head_indices
    touched = {"Head", "Jaw", "LeftEye", "RightEye"}
    for vi in head_indices:
        touched.update(vertex_final[vi].keys())
    for gn in touched:
        vg = vg_by_name.get(gn)
        if vg is not None:
            vg.remove(head_indices)

    group_pairs = {}
    for vi in head_indices:
        for gn, val in vertex_final[vi].items():
            group_pairs.setdefault(gn, []).append((vi, val))
    for gn, pairs in group_pairs.items():
        vg = vg_by_name.get(gn)
        if vg is None:
            continue
        buckets = {}
        for vi, val in pairs:
            rw = round(max(0.0, min(1.0, val)), 5)
            if rw > 1e-5:
                buckets.setdefault(rw, []).append(vi)
        for rw, idxs in buckets.items():
            vg.add(idxs, rw, "REPLACE")

    return {nm: len(group_pairs.get(nm, [])) for nm in ("Jaw", "LeftEye", "RightEye")}


def create_face_actions(armature):
    """Author 5 clean reproducible facial animation clips (24 fps)."""
    bpy.context.scene.render.fps = 24
    specs = {
        "face_neutral": [
            (1, {"Jaw": (0, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"Jaw": (0, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_jaw_open": [
            (1, {"Jaw": (0.11, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"Jaw": (0.11, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_jaw_clench": [
            (1, {"Jaw": (-0.045, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"Jaw": (-0.045, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_eyes_left_right": [
            (1, {"LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"LeftEye": (0, 0, -0.14), "RightEye": (0, 0, -0.14)}),
            (13, {"LeftEye": (0, 0, 0.14), "RightEye": (0, 0, 0.14)}),
            (19, {"LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_eyes_up_down": [
            (1, {"LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"LeftEye": (0.10, 0, 0), "RightEye": (0.10, 0, 0)}),
            (13, {"LeftEye": (-0.10, 0, 0), "RightEye": (-0.10, 0, 0)}),
            (19, {"LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
    }
    created = []
    for aname, keys in specs.items():
        old = bpy.data.actions.get(aname)
        if old is not None:
            bpy.data.actions.remove(old)
        action = bpy.data.actions.new(name=aname)
        action.use_fake_user = True
        clear_pose(armature)
        armature.animation_data_create()
        armature.animation_data.action = action
        for frame, pose in keys:
            for bname, rot_xyz in pose.items():
                pb = armature.pose.bones.get(bname)
                if pb is None:
                    continue
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = rot_xyz
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        for fc in get_action_fcurves(action):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
            fc.update()
        try:
            action.asset_mark()
        except Exception:
            pass
        created.append(aname)
    clear_pose(armature)
    return created


def build_skinned_glove_pair(armature):
    """
    Take the verified V5 fitted glove geometry (`glove_left_fitted` / `glove_right_fitted`
    stored in Hand-bone-local XYZ metre space inside `TRC FITTED GLOVES`), place each
    glove at its exact REST-pose Hand bone world matrix, bind it to the 57-joint Armature,
    and paint anatomically smooth mitt weights:
      - Wrist cuff + Velcro band (`y_local < 0.095 m`): 100% `{side}Hand`
      - Thumb lobe connected island: smooth `{side}Hand -> Thumb1 -> Thumb2 -> Thumb3`
      - Palm/knuckle/fingers dome: smooth `{side}Hand` (40%) + blended 4-finger chains
        (`Index/Middle/Ring/Pinky 1..3`, 60%) so the padded glove flexes cleanly open,
        spread, curled, and clenched with ZERO tearing or donut over-curl!
    """
    clear_pose(armature)
    created = []
    stats = {}

    for old in list(bpy.data.objects):
        if old.name in ("glove_left_skinned", "glove_right_skinned"):
            bpy.data.objects.remove(old, do_unlink=True)

    for side in SIDES:
        src = bpy.data.objects.get(f"glove_{side.lower()}_fitted")
        if src is None:
            raise RuntimeError(f"Missing V5 fitted glove object: glove_{side.lower()}_fitted")

        g = src.copy()
        g.data = src.data.copy()
        g.name = f"glove_{side.lower()}_skinned"
        bpy.context.scene.collection.objects.link(g)
        g.parent = None
        g.parent_type = "OBJECT"
        g.parent_bone = ""
        g.matrix_parent_inverse = Matrix.Identity(4)

        hand_bone = armature.data.bones[f"{side}Hand"]
        hand_w = armature.matrix_world @ hand_bone.matrix_local
        hand_w_inv = hand_w.inverted()

        # Transform Hand-bone-local glove vertices directly into Armature world REST space!
        # Keep raw local copy first so island & cuff classification stay crystal-clear!
        local_pts = np.array([tuple(v.co) for v in g.data.vertices], dtype=np.float64)

        # Detect the thumb-lobe connected mesh island AND any buried dorsal trim
        # bar (`y > 0.105` with material `trim`, whose outer corners poked ~2 mm
        # through the V5 expanded white leather dome).
        bm = bmesh.new()
        bm.from_mesh(g.data)
        bm.verts.ensure_lookup_table()
        seen = set()
        thumb_island_verts = set()
        dorsal_trim_verts = set()
        cuff_mat_idx = next((i for i, m in enumerate(g.data.materials) if m and "cuff" in m.name.lower()), None)
        trim_mat_idx = next((i for i, m in enumerate(g.data.materials) if m and "trim" in m.name.lower()), None)
        leather_mat_idx = next((i for i, m in enumerate(g.data.materials) if m and "leather" in m.name.lower()), None)
        cuff_verts = set()
        trim_verts = set()
        leather_verts = set()
        for poly in g.data.polygons:
            if poly.material_index == cuff_mat_idx:
                cuff_verts.update(poly.vertices)
            elif poly.material_index == trim_mat_idx:
                trim_verts.update(poly.vertices)
            elif poly.material_index == leather_mat_idx:
                leather_verts.update(poly.vertices)

        # Compute dome centerline in Hand-local XZ so the buried dorsal trim bar
        # tucks cleanly ~10 mm inside the white leather back and deforms in lockstep!
        dome_pts = local_pts[[vi for vi in leather_verts if local_pts[vi, 1] > 0.105]]
        dome_cx = float(dome_pts[:, 0].mean()) if len(dome_pts) else 0.0
        dome_cz = float(dome_pts[:, 2].mean()) if len(dome_pts) else 0.0

        # Thumb lobe island has centroid near Thumb1/Thumb2 (y_local ~ 0.10..0.16, away from dome center!)
        thumb1_l = hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}HandThumb1"].head_local)
        thumb2_l = hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}HandThumb2"].head_local)
        thumb3_l = hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}HandThumb3"].tail_local)
        thumb_mid = (thumb1_l + thumb2_l) * 0.5

        for v in bm.verts:
            if v.index in seen:
                continue
            stack = [v]
            seen.add(v.index)
            comp = []
            while stack:
                cur = stack.pop()
                comp.append(cur.index)
                for e in cur.link_edges:
                    nb = e.other_vert(cur)
                    if nb.index not in seen:
                        seen.add(nb.index)
                        stack.append(nb)
            ctr = Vector(local_pts[comp].mean(axis=0).tolist())
            if all(vi in trim_verts for vi in comp) and ctr.y > 0.105:
                dorsal_trim_verts.update(comp)
            elif 50 <= len(comp) <= 180 and ctr.y > 0.09 and (ctr - thumb_mid).length < 0.095:
                if (ctr.x * thumb1_l.x > 0 or ctr.z * thumb1_l.z > 0) and (ctr - thumb_mid).length < 0.085:
                    thumb_island_verts.update(comp)
        bm.free()

        # Tuck buried dorsal trim bar safely inside the white leather dome before world transform
        for vi in dorsal_trim_verts:
            local_pts[vi, 0] = dome_cx + (local_pts[vi, 0] - dome_cx) * 0.65
            local_pts[vi, 2] = dome_cz + (local_pts[vi, 2] - dome_cz) * 0.65
            g.data.vertices[vi].co = Vector(local_pts[vi].tolist())
        g.data.update()

        cuff_or_trim = cuff_verts | (trim_verts - dorsal_trim_verts)

        g.data.transform(hand_w)
        g.data.update()
        g.matrix_world = Matrix.Identity(4)

        # Precompute chain projections in Hand-local space for Thumb + 4 fingers!
        chains_local = {}
        for d in DIGITS:
            pts_c = [
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}1"].head_local),
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}2"].head_local),
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}3"].head_local),
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}3"].tail_local),
            ]
            chains_local[d] = pts_c

        def project_s(p_vec, joints):
            segs = [joints[i + 1] - joints[i] for i in range(3)]
            lens = [max(1e-6, sg.length) for sg in segs]
            tot = sum(lens)
            best_d, best_arc, cum = float("inf"), 0.0, 0.0
            for idx_sg, (sg, sl) in enumerate(zip(segs, lens)):
                t = max(0.0, min(1.0, (p_vec - joints[idx_sg]).dot(sg) / (sl * sl)))
                cl = joints[idx_sg] + sg * t
                dd = (p_vec - cl).length
                if dd < best_d:
                    best_d = dd
                    best_arc = cum + t * sl
                cum += sl
            return best_arc / tot, lens[0] / tot, (lens[0] + lens[1]) / tot, best_d

        # Create clean vertex groups on the skinned glove (strictly Hand + 15 fingers on `side`)
        vgroups = {}
        for gn in [f"{side}Hand"] + [f"{side}Hand{d}{s}" for d in DIGITS for s in SEGMENTS]:
            vg = g.vertex_groups.get(gn) or g.vertex_groups.new(name=gn)
            vgroups[gn] = vg

        pairs = {}
        thumb_weighted_n = 0
        dome_weighted_n = 0

        for vi, p_arr in enumerate(local_pts):
            p = Vector(p_arr.tolist())
            # Wrist cuff collar & Velcro strap stay 100% locked to the wrist bone!
            if vi in cuff_or_trim or p.y < 0.095:
                pairs.setdefault(f"{side}Hand", []).append((vi, 1.0))
                continue

            if vi in thumb_island_verts:
                s, t1, t2, _ = project_s(p, chains_local["Thumb"])
                # Authentic padded-glove thumb flexion (35% max at tip so thumb lobe tracks cleanly without creasing!)
                flex = 0.35 * smoothstep(0.05, 0.45, s)
                b12 = smoothstep(t1 - 0.16, t1 + 0.16, s)
                b23 = smoothstep(t2 - 0.16, t2 + 0.16, s)
                w_dict = {
                    f"{side}Hand": 1.0 - flex,
                    f"{side}HandThumb1": flex * (1.0 - b12),
                    f"{side}HandThumb2": flex * b12 * (1.0 - b23),
                    f"{side}HandThumb3": flex * b23,
                }
                thumb_weighted_n += 1
            else:
                # Padded leather palm/knuckle dome: soft unified boxing-mitt flexion across 4 fingers!
                # Gentle 28% peak keeps thick 14oz foam leather plump with ZERO donut over-curl or knuckle peek!
                s_mid, t1, t2, _ = project_s(p, chains_local["Middle"])
                y_ramp = smoothstep(0.095, 0.185, p.y)
                flex = 0.28 * y_ramp
                b12 = smoothstep(t1 - 0.16, t1 + 0.16, s_mid)
                b23 = smoothstep(t2 - 0.16, t2 + 0.16, s_mid)
                seg1 = 1.0 - b12
                seg2 = b12 * (1.0 - b23)
                seg3 = b23

                # Blend softly between Index (thumb-side) and Pinky (outer) laterally!
                # Use lateral Z coordinate of the 4 knuckles in Hand-local space
                idx_z = chains_local["Index"][0].z
                pnk_z = chains_local["Pinky"][0].z
                t_lat = max(0.0, min(1.0, (p.z - idx_z) / (pnk_z - idx_z))) if abs(pnk_z - idx_z) > 1e-4 else 0.5
                # Dominant finger gets smooth primary + adjacent pair (strictly <= 4 influences!)
                if t_lat < 0.35:
                    f_a, f_b, mix = "Index", "Middle", smoothstep(0.0, 0.35, t_lat) * 0.45
                elif t_lat < 0.65:
                    f_a, f_b, mix = "Middle", "Ring", smoothstep(0.35, 0.65, t_lat) * 0.45
                else:
                    f_a, f_b, mix = "Ring", "Pinky", smoothstep(0.65, 1.0, t_lat) * 0.65

                # Cap at 4 influences cleanly: Hand + top 3 phalanx influences on f_a / f_b!
                raw_w = {
                    f"{side}Hand": 1.0 - flex,
                    f"{side}Hand{f_a}1": flex * (1.0 - mix) * seg1,
                    f"{side}Hand{f_a}2": flex * (1.0 - mix) * seg2,
                    f"{side}Hand{f_a}3": flex * (1.0 - mix) * seg3,
                    f"{side}Hand{f_b}1": flex * mix * seg1,
                    f"{side}Hand{f_b}2": flex * mix * seg2,
                }
                top4 = sorted(raw_w.items(), key=lambda kv: kv[1], reverse=True)[:4]
                tot = sum(val for _, val in top4)
                w_dict = {k: val / tot for k, val in top4 if val > 1e-4}
                dome_weighted_n += 1

            # Normalize exact 1.0
            tot = sum(w_dict.values())
            for k, val in w_dict.items():
                pairs.setdefault(k, []).append((vi, val / tot))

        for gn, plist in pairs.items():
            vg = vgroups[gn]
            buckets = {}
            for vi, val in plist:
                rw = round(max(0.0, min(1.0, val)), 5)
                if rw > 1e-5:
                    buckets.setdefault(rw, []).append(vi)
            for rw, idxs in buckets.items():
                vg.add(idxs, rw, "REPLACE")

        # Parent to 57-joint Armature with ARMATURE modifier (true SkinnedMesh!)
        g.parent = armature
        mod = g.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = armature
        g.hide_viewport = False
        g.hide_render = False
        created.append(g)
        stats[side] = {
            "nodeName": g.name,
            "totalVertices": len(g.data.vertices),
            "thumbIslandVertices": int(len(thumb_island_verts)),
            "thumbWeightedVertices": int(thumb_weighted_n),
            "domeWeightedVertices": int(dome_weighted_n),
            "vertexGroupsWithWeights": sum(1 for k, v in pairs.items() if len(v) > 0),
        }

    return created, stats


def export_glb_with_actions(objects_to_export, filepath, with_animations=True):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects_to_export:
        obj.hide_viewport = False
        obj.hide_render = False
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects_to_export[0]
    bpy.context.view_layer.update()

    rna_props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kwargs = {
        "filepath": filepath,
        "export_format": "GLB",
        "use_selection": True,
        "export_skins": True,
        "export_animations": with_animations,
        "export_texcoords": True,
        "export_normals": True,
        "export_materials": "EXPORT",
        "export_image_format": "AUTO",
        "export_apply": False,
    }
    if with_animations:
        kwargs["export_force_sampling"] = True
        kwargs["export_frame_range"] = False
        if "export_animation_mode" in rna_props:
            kwargs["export_animation_mode"] = "ACTIONS"
        if "export_nla_strips" in rna_props:
            kwargs["export_nla_strips"] = False
        if "export_bake_animation" in rna_props:
            kwargs["export_bake_animation"] = True
        if "export_def_bones" in rna_props:
            kwargs["export_def_bones"] = False
    bpy.ops.export_scene.gltf(**kwargs)
    return os.path.getsize(filepath)


def render_v6_evidence(armature, mesh, skinned_gloves):
    os.makedirs(VISUAL_DIR, exist_ok=True)
    scene = bpy.context.scene
    for o in bpy.data.objects:
        if "icosphere" in o.name.lower() or "BACKUP" in o.name or "LEGACY" in o.name or o.name.endswith("_fitted"):
            o.hide_render = True
            o.hide_viewport = True
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 10
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.image_settings.file_format = "PNG"
    cam = bpy.data.objects.get("_V6Cam") or bpy.data.objects.new("_V6Cam", bpy.data.cameras.new("_V6Cam"))
    if cam.name not in scene.collection.objects:
        scene.collection.objects.link(cam)
    scene.camera = cam

    def shot(name, loc, tgt, lens=55.0):
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        cam.data.clip_start = 0.01
        scene.render.filepath = os.path.join(VISUAL_DIR, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        return f"{name}.png"

    rendered = []

    # 1. Face rig close-ups (neutral, jaw open, eyes left, eyes right)
    for g in skinned_gloves:
        g.hide_render = True
    apply_action(armature, "face_neutral", 1.0)
    rendered.append(shot("face_neutral", (0.0, -0.58, 1.635), (0.0, -0.02, 1.635), 82))
    apply_action(armature, "face_jaw_open", 1.0)
    rendered.append(shot("face_jaw_open", (0.0, -0.58, 1.635), (0.0, -0.02, 1.635), 82))
    rendered.append(shot("face_jaw_open_side", (0.58, -0.08, 1.635), (0.0, -0.02, 1.635), 82))
    apply_action(armature, "face_eyes_left_right", 7.0)
    rendered.append(shot("face_eyes_right", (0.0, -0.44, 1.682), (0.0, -0.08, 1.682), 95))
    apply_action(armature, "face_eyes_left_right", 13.0)
    rendered.append(shot("face_eyes_left", (0.0, -0.44, 1.682), (0.0, -0.08, 1.682), 95))

    # 2. Finger-skinned gloves flexing live across closed fist, open hand, wide spread, thumb opp, and guard!
    for g in skinned_gloves:
        g.hide_render = False
    clear_pose(armature)
    lh = (armature.matrix_world @ armature.pose.bones["LeftHand"].matrix).translation
    for pose_name, shot_name in [
        ("pose_closed_fist", "skinned_glove_L_closed_fist"),
        ("pose_open_hand", "skinned_glove_L_open_hand"),
        ("pose_thumb_opposition", "skinned_glove_L_thumb_opp"),
        ("pose_wide_spread", "skinned_glove_L_wide_spread"),
    ]:
        apply_action(armature, pose_name, 1.0)
        rendered.append(shot(shot_name, (lh.x + 0.36, lh.y - 0.28, lh.z - 0.08), (lh.x + 0.04, lh.y - 0.02, lh.z - 0.12), 55))

    apply_action(armature, "pose_boxing_guard_closed_fists", 1.0)
    apply_overlay_action(armature, "face_jaw_open", 1.0)
    rendered.append(shot("skinned_glove_guard_front", (0.28, -2.05, 1.48), (0.0, -0.10, 1.32), 50))
    rendered.append(shot("skinned_glove_guard_side", (1.65, -0.85, 1.46), (0.0, -0.12, 1.34), 50))
    clear_pose(armature)
    return rendered


def main():
    if not os.path.isfile(COMPLETE_BLEND):
        raise RuntimeError("Missing V5 workspace: " + COMPLETE_BLEND)
    bpy.ops.wm.open_mainfile(filepath=COMPLETE_BLEND)
    armature = bpy.data.objects["Armature"]
    mesh = bpy.data.objects["char1"]
    clear_pose(armature)

    # 1. Add facial bones (`Jaw`, `LeftEye`, `RightEye`) -> 57 joints total!
    facial_bones = add_facial_bones(armature)

    # 2. Paint smooth, seam-welded facial weights strictly from `Head`
    facial_vg_counts = paint_facial_weights(mesh)

    # 3. Author 5 reproducible facial animation clips
    face_actions = create_face_actions(armature)

    # 4. Ensure all 10 hand pose actions & run/walk retain Blender 5.x action slots
    armature.animation_data_create()
    for aname in HAND_POSE_ACTIONS + FACE_ACTIONS + BODY_ACTIONS:
        act = bpy.data.actions.get(aname)
        if act is not None:
            act.use_fake_user = True
            if hasattr(act, "slots") and len(act.slots) == 0:
                try:
                    slot = act.slots.new(id_type="OBJECT", name=armature.name)
                    if hasattr(act, "layers") and act.layers:
                        for strip in act.layers[0].strips:
                            if hasattr(strip, "channelbags") and strip.channelbags:
                                strip.channelbags[0].slot = slot
                except Exception:
                    pass

    # 5. Build true finger-skinned boxing gloves bound to the 57-joint Armature
    skinned_gloves, glove_stats = build_skinned_glove_pair(armature)
    skin_col = bpy.data.collections.get("TRC SKINNED GLOVES") or bpy.data.collections.new("TRC SKINNED GLOVES")
    if skin_col.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(skin_col)
    for g in skinned_gloves:
        for c in list(g.users_collection):
            c.objects.unlink(g)
        skin_col.objects.link(g)

    # 6. Export runtime 57-joint boxer GLB (10 hand + 5 face + run + walk = 17 clips!)
    runtime_bytes = export_glb_with_actions([armature, mesh], RUNTIME_BOXER_GLB, with_animations=True)

    # 7. Export finger-skinned gloves GLB (57-joint Armature + glove_left_skinned + glove_right_skinned)
    gloves_bytes = export_glb_with_actions([armature] + skinned_gloves, SKINNED_GLOVES_GLB, with_animations=False)

    # 8. Render visual proofs (unless --skip-renders)
    rendered = [] if "--skip-renders" in sys.argv else render_v6_evidence(armature, mesh, skinned_gloves)

    # 9. Save updated editable workspace (hide gloves by default so bare mesh stays clear)
    for g in skinned_gloves:
        g.hide_viewport = True
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.wm.save_as_mainfile(filepath=COMPLETE_BLEND, compress=True)

    report = {
        "status": "v6_exported",
        "jointCount": len(armature.data.bones),
        "facialBonesAdded": facial_bones,
        "facialVertexGroupCounts": facial_vg_counts,
        "faceActionsCreated": face_actions,
        "runtimeBoxerGlb": {"path": os.path.relpath(RUNTIME_BOXER_GLB, ROOT), "bytes": int(runtime_bytes)},
        "skinnedGlovesGlb": {"path": os.path.relpath(SKINNED_GLOVES_GLB, ROOT), "bytes": int(gloves_bytes)},
        "skinnedGlovesStats": glove_stats,
        "renderedEvidence": rendered,
    }
    os.makedirs(ARTIFACTS, exist_ok=True)
    with open(V6_REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

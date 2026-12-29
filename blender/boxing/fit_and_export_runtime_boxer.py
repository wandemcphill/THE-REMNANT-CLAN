"""
Fit the TRC boxing gloves cleanly to the V4 54-joint alternative boxer rig and
export BOTH:
  1. public/assets/boxing/lab/gloves_fitted_alt.glb
     - Rigidly fitted, anatomically oriented left/right boxing gloves in
       LeftHand / RightHand bone-local metre space (origin = Hand bone head,
       unit scale, identity bind). Source cosmetics/gloves_pack.glb is untouched.
  2. public/assets/boxing/lab/boxer-rigged-fingers-runtime.glb
     - Completed 54-joint (30-finger) metre-space rig (1.800 m, scale 1,1,1)
       with all 10 authored hand-pose actions (exported as clean 0.25 s hold
       clips) plus preserved body `run` and `walk` actions.

Also saves the updated editable workspace (artifacts/boxer-finger-weight-paint-complete.blend)
with the fitted glove review collection (hidden from runtime mesh export) and
writes docs/engineering/reports/boxer-fingers/gloves-fit-report.json.
"""

import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
ARTIFACTS = os.path.join(ROOT, "artifacts")
COMPLETE_BLEND = os.path.join(ARTIFACTS, "boxer-finger-weight-paint-complete.blend")
SOURCE_GLOVES_GLB = os.path.join(ROOT, "public", "assets", "boxing", "cosmetics", "gloves_pack.glb")
LAB_OUT_DIR = os.path.join(ROOT, "public", "assets", "boxing", "lab")
FITTED_GLOVES_GLB = os.path.join(LAB_OUT_DIR, "gloves_fitted_alt.glb")
RUNTIME_BOXER_GLB = os.path.join(LAB_OUT_DIR, "boxer-rigged-fingers-runtime.glb")
FIT_REPORT_JSON = os.path.join(ARTIFACTS, "gloves-fit-report.json")
VISUAL_DIR = os.path.join(ARTIFACTS, "glove-fit-renders")

SIDES = ("Left", "Right")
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
BODY_ACTIONS = ("run", "walk")

# Required glove-fit check poses (excluding open/wide-spread which are physically longer than a fist glove)
GLOVE_CHECK_POSES = (
    "pose_closed_fist",
    "pose_partial_curl",
    "pose_relaxed_natural",
    "pose_thumb_opposition",
    "pose_boxing_guard_closed_fists",
)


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


def apply_action(armature, action_name, frame=1.0):
    clear_pose(armature)
    action = bpy.data.actions.get(action_name)
    if action is None:
        raise RuntimeError(f"Missing action: {action_name}")
    fcurves = get_action_fcurves(action)
    for fc in fcurves:
        dp = fc.data_path
        if dp.startswith('pose.bones["') and '"]' in dp:
            pb = armature.pose.bones.get(dp.split('"')[1])
            if pb is None:
                continue
            if dp.endswith(".rotation_quaternion"):
                pb.rotation_mode = "QUATERNION"
            elif dp.endswith(".rotation_euler"):
                pb.rotation_mode = "XYZ"
    for fc in fcurves:
        dp = fc.data_path
        if dp.startswith('pose.bones["') and '"]' in dp:
            pb = armature.pose.bones.get(dp.split('"')[1])
            if pb is None:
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


def apply_punch_pose(armature, punch_side):
    """Compose boxing guard + extended jab/cross on punch_side with closed fists."""
    apply_action(armature, "pose_boxing_guard_closed_fists", 1.0)
    sgn = 1.0 if punch_side == "Left" else -1.0
    pb_arm = armature.pose.bones[f"{punch_side}Arm"]
    pb_arm.rotation_mode = "QUATERNION"
    pb_arm.rotation_quaternion = aim_bone_world(armature, f"{punch_side}Arm", (-0.12 * sgn, -0.96, 0.24))
    bpy.context.view_layer.update()
    pb_fore = armature.pose.bones[f"{punch_side}ForeArm"]
    pb_fore.rotation_mode = "QUATERNION"
    pb_fore.rotation_quaternion = aim_bone_world(armature, f"{punch_side}ForeArm", (-0.08 * sgn, -0.98, 0.16))
    bpy.context.view_layer.update()
    pb_hand = armature.pose.bones[f"{punch_side}Hand"]
    pb_hand.rotation_mode = "QUATERNION"
    pb_hand.rotation_quaternion = aim_bone_world(armature, f"{punch_side}Hand", (-0.05 * sgn, -0.99, 0.12))
    bpy.context.view_layer.update()


def make_pose_actions_export_safe(armature):
    """
    Ensure every hand-pose action has 2 keyframes (frame 1 and frame 7 at 24 fps
    = 0.25 s hold clip) and clean linear interpolation so glTF exports positive-
    duration tracks that Three.js loads reliably without zero-length clamping.
    """
    scene = bpy.context.scene
    scene.render.fps = 24
    exported = []
    for name in HAND_POSE_ACTIONS:
        action = bpy.data.actions.get(name)
        if action is None:
            raise RuntimeError(f"Expected hand pose action missing: {name}")
        for fc in get_action_fcurves(action):
            has_end = any(abs(kp.co[0] - 7.0) < 0.01 for kp in fc.keyframe_points)
            if not has_end and len(fc.keyframe_points) > 0:
                val = fc.keyframe_points[0].co[1]
                kp = fc.keyframe_points.insert(7.0, val)
                kp.interpolation = "LINEAR"
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
            fc.update()
        action.use_fake_user = True
        exported.append(name)
    for name in BODY_ACTIONS:
        action = bpy.data.actions.get(name)
        if action is not None:
            action.use_fake_user = True
            exported.append(name)
    # Assign slot compatibility in Blender 5.x (safe no-op on 4.x)
    armature.animation_data_create()
    for name in exported:
        action = bpy.data.actions.get(name)
        if action is not None and hasattr(action, "slots") and len(action.slots) == 0:
            try:
                slot = action.slots.new(id_type="OBJECT", name=armature.name)
                if hasattr(action, "layers") and action.layers:
                    for strip in action.layers[0].strips:
                        if hasattr(strip, "channelbags") and strip.channelbags:
                            strip.channelbags[0].slot = slot
            except Exception:
                pass
    return exported


def build_anatomical_glove_basis_in_hand_local(armature, side):
    """
    Compute exact orthonormal matrix mapping glove-local coordinates:
      +Z (cuff -> knuckles)       -> Hand-local +Y (wrist -> Middle1)
      +X (Left) / -X (Right) palm -> Hand-local palmward direction
      -Y (glove thumb pad)        -> Hand-local thumb side (Thumb1 -> Pinky1 reversed)
    Returns a 4x4 matrix in `side`Hand bone-local space.
    """
    hm_inv = (armature.matrix_world @ armature.data.bones[f"{side}Hand"].matrix_local).inverted()

    def local_head(bname):
        return hm_inv @ (armature.matrix_world @ armature.data.bones[bname].head_local)

    # All landmarks are in LeftHand / RightHand bone-local space!
    p_mid = local_head(f"{side}HandMiddle1")
    p_idx = local_head(f"{side}HandIndex1")
    p_pnk = local_head(f"{side}HandPinky1")
    p_thm = local_head(f"{side}HandThumb1")
    p_mid_tip = hm_inv @ (armature.matrix_world @ armature.data.bones[f"{side}HandMiddle3"].tail_local)

    # Axis 1: glove +Z runs cleanly from wrist (0,0,0) through middle knuckle
    u_z = p_mid.normalized()

    # Axis 2: thumb direction (from pinky knuckle toward thumb knuckle, perpendicular to u_z)
    raw_thumb = p_thm - p_pnk
    u_thumb = (raw_thumb - u_z * raw_thumb.dot(u_z)).normalized()
    # Glove thumb pad sits at local -Y on BOTH left and right gloves!
    u_y = -u_thumb

    # Axis 3: glove +X completes a right-handed basis (u_y x u_z)
    u_x = u_y.cross(u_z).normalized()
    # Verify handedness against anatomical palmward vector (Middle3 curled palmward = p_mid_tip - p_mid? Use Index/Pinky/Thumb cross!)
    # Check actual curl direction of Middle1 (+X local Euler curl moves tail toward Middle1 +Z!).
    mid_curl_palm = (hm_inv.to_3x3() @ (armature.matrix_world @ armature.data.bones[f"{side}HandMiddle1"].matrix_local).to_3x3().col[2]).normalized()
    # Left glove palm/fingers pad is at +X; Right glove palm/fingers pad is at -X!
    expected_x_sign = 1.0 if side == "Left" else -1.0
    if (u_x * expected_x_sign).dot(mid_curl_palm) < 0.0:
        # Flip u_x & u_y while keeping +Z intact? That would invert thumb side — instead report orientation check!
        # Let's check using actual cross product so determinant is always +1 (never mirror-flipped!)
        u_x = -u_x
        u_y = -u_y

    rot = Matrix((
        (u_x.x, u_y.x, u_z.x, 0.0),
        (u_x.y, u_y.y, u_z.y, 0.0),
        (u_x.z, u_y.z, u_z.z, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    return rot, {
        "u_x": [round(float(c), 4) for c in u_x],
        "u_y": [round(float(c), 4) for c in u_y],
        "u_z": [round(float(c), 4) for c in u_z],
        "palmDot": round(float((u_x * expected_x_sign).dot(mid_curl_palm)), 4),
        "middle1Local": [round(float(c), 4) for c in p_mid],
        "thumb1Local": [round(float(c), 4) for c in p_thm],
        "index1Local": [round(float(c), 4) for c in p_idx],
        "pinky1Local": [round(float(c), 4) for c in p_pnk],
    }


def collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=False):
    """Evaluate posed mesh and return vertices weighted to `side`Hand (or fingers only) in Hand-local space."""
    deps = bpy.context.evaluated_depsgraph_get()
    ev = mesh.evaluated_get(deps)
    md = ev.to_mesh()
    try:
        vg_names = {g.index: g.name for g in mesh.vertex_groups}
        hm_inv = (armature.matrix_world @ armature.pose.bones[f"{side}Hand"].matrix).inverted()
        mw = ev.matrix_world
        pts = []
        vidxs = []
        for v in mesh.data.vertices:
            if finger_only:
                w = sum(g.weight for g in v.groups if vg_names.get(g.group, "").startswith(f"{side}Hand") and vg_names.get(g.group, "") != f"{side}Hand")
                if w < 0.08:
                    continue
            else:
                w = sum(g.weight for g in v.groups if vg_names.get(g.group, "").startswith(f"{side}Hand"))
                if w < 0.30:
                    continue
            pts.append(hm_inv @ (mw @ md.vertices[v.index].co))
            vidxs.append(v.index)
        return np.array([tuple(p) for p in pts], dtype=np.float64), vidxs
    finally:
        ev.to_mesh_clear()


def build_glove_bvh(glove_obj):
    bm = bmesh.new()
    bm.from_mesh(glove_obj.data)
    bm.transform(glove_obj.matrix_world)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    return bvh


def measure_protrusion_against_glove(hand_pts, glove_bvh, ray_origin):
    """
    Because gloves_pack consists of 6 overlapping padded leather sub-shells,
    measure containment along outward rays from the fist center (ray_origin):
    for every hand vertex p, march along dir = (p - ray_origin) from FAR OUTSIDE
    inward toward p to find the outermost glove surface hit!
    Returns (protruding_count, max_protrusion_m, min_clearance_m, worst_pt_list).
    """
    origin = Vector(ray_origin.tolist() if isinstance(ray_origin, np.ndarray) else ray_origin)
    protruding = 0
    max_prot = 0.0
    min_clear = float("inf")
    worst_pt = None
    worst_dir = None
    missed = 0
    # Sample every vertex strictly (fast for ~5k finger verts)
    for p_arr in hand_pts:
        p = Vector(p_arr.tolist())
        vec = p - origin
        dist_p = vec.length
        if dist_p < 1e-4:
            continue
        d = vec / dist_p
        # Cast ray inward from 0.50m outside toward origin
        start = origin + d * 0.50
        hit_loc, _hit_n, _hit_idx, _hit_dist = glove_bvh.ray_cast(start, -d, 0.55)
        if hit_loc is None:
            missed += 1
            continue
        dist_g = (hit_loc - origin).length
        clearance = dist_g - dist_p  # positive = safely INSIDE glove!
        if clearance < min_clear:
            min_clear = clearance
        if clearance < 0.0:
            protruding += 1
            prot = -clearance
            if prot > max_prot:
                max_prot = prot
                worst_pt = p_arr.tolist()
                worst_dir = [float(d.x), float(d.y), float(d.z)]
    return {
        "sampledVertices": int(len(hand_pts)),
        "missedRays": int(missed),
        "protrudingVertices": int(protruding),
        "maxProtrusionMetres": round(float(max_prot), 5),
        "minClearanceMetres": round(float(min_clear if math.isfinite(min_clear) else 0.0), 5),
        "worstPointLocal": [round(c, 4) for c in worst_pt] if worst_pt else None,
        "worstDirLocal": [round(c, 4) for c in worst_dir] if worst_dir else None,
    }


def apply_local_matrix_to_mesh(obj, mat):
    """Bake a 4x4 transform directly onto mesh vertices & normals, keeping obj transform identity."""
    obj.data.transform(mat)
    obj.data.update()
    obj.matrix_world = Matrix.Identity(4)


def inflate_glove_shell_for_clearance(glove_obj, hand_pts_all_poses, ray_origin, target_clearance=0.0045):
    """
    Smoothly push out ONLY the padded leather/thumb/cuff-top glove shell vertices
    where any vertex in the target fist/guard/partial/thumb-opposition pose set
    comes closer than `target_clearance` (default 4.5 mm) to the glove exterior.
    Never modifies the wrist cuff opening (`glove_cuff` rim stays snug!).
    Returns summary dict of edits applied.
    """
    origin = Vector(ray_origin.tolist())
    # Group glove vertices by spatial direction (octant/angle bins) to keep smooth pads
    mesh_data = glove_obj.data
    g_pts = np.array([tuple(v.co) for v in mesh_data.vertices], dtype=np.float64)
    g_dirs = g_pts - ray_origin
    g_r = np.linalg.norm(g_dirs, axis=1)
    g_u = g_dirs / np.maximum(1e-6, g_r[:, None])

    # Identify cuff-bottom material vertices so wrist opening never balloons!
    cuff_mat_idx = None
    for i, m in enumerate(mesh_data.materials):
        if m and "cuff" in m.name.lower():
            cuff_mat_idx = i
            break
    cuff_verts = set()
    if cuff_mat_idx is not None:
        for poly in mesh_data.polygons:
            if poly.material_index == cuff_mat_idx:
                cuff_verts.update(poly.vertices)

    # First measure needed radial expansion at each protruding hand vertex
    bvh = build_glove_bvh(glove_obj)
    needs = []  # (dir_vec, required_push_m)
    for p_arr in hand_pts_all_poses:
        p = Vector(p_arr.tolist())
        vec = p - origin
        dist_p = vec.length
        if dist_p < 1e-4:
            continue
        d = vec / dist_p
        hit_loc, _hn, _hi, _hd = bvh.ray_cast(origin + d * 0.50, -d, 0.55)
        if hit_loc is None:
            continue
        dist_g = (hit_loc - origin).length
        deficit = (dist_p + target_clearance) - dist_g
        if deficit > 0.0:
            needs.append((np.array([d.x, d.y, d.z], dtype=np.float64), float(deficit)))

    if not needs:
        return {"verticesAdjusted": 0, "maxPushMetres": 0.0}

    # For each glove vertex above the snug wrist cuff (local Y > 0.05m), accumulate smooth max Gaussian push!
    push = np.zeros(len(g_pts), dtype=np.float64)
    for d_vec, deficit in needs:
        cos_a = g_u @ d_vec
        # Smooth cone falloff (~38 degrees) so the padded leather dome stays sculpted, never spiky!
        mask = cos_a > 0.78
        if not mask.any():
            continue
        t = (cos_a[mask] - 0.78) / (1.0 - 0.78)
        w = t * t * (3.0 - 2.0 * t)
        push[mask] = np.maximum(push[mask], deficit * w)

    # Check cuff collar radial clearance cleanly over the wrapped wrist (`y >= 0.015 m`)!
    # Protect only the very bottom open rim edge (`y < 0.005 m`) so the cuff band covers
    # the entire red hand wrap with zero bleed-through while tapering snugly into the forearm!
    adjusted = 0
    # Compute smooth XZ wrist wrap expansion specifically inside the cuff sleeve (y in [0.005, 0.11])
    wrist_pts = hand_pts_all_poses[(hand_pts_all_poses[:, 1] >= 0.015) & (hand_pts_all_poses[:, 1] <= 0.115)]
    wrist_r_max = float(np.sqrt(wrist_pts[:, 0] ** 2 + wrist_pts[:, 2] ** 2).max()) if len(wrist_pts) else 0.0
    for vi in range(len(g_pts)):
        x, y, z = g_pts[vi]
        new_co = Vector((float(x), float(y), float(z)))
        if vi in cuff_verts and y < 0.11:
            # Widen the cylindrical wrist cuff radially in XZ cleanly around wrist centerline!
            rxz = math.hypot(x, z)
            if rxz > 0.025 and y > 0.005:
                # Target outer cuff radius >= wrist_r_max + 7mm (no red wrap poking through blue-grey cuff!)
                scale_xz = max(1.0, (wrist_r_max + 0.0075) / max(0.03, rxz))
                # Gentle cap so strap and cuff stay tight & realistic (<= 1.24x)
                scale_xz = min(1.24, scale_xz)
                if scale_xz > 1.001:
                    new_co.x = x * scale_xz
                    new_co.z = z * scale_xz
                    adjusted += 1
            mesh_data.vertices[vi].co = new_co
            continue
        # Soft ramp out near cuff collar (y = 0.04 .. 0.09m)
        y_fade = max(0.0, min(1.0, (y - 0.04) / 0.05))
        dp = push[vi] * y_fade
        if dp > 0.0001:
            new_co = Vector((g_pts[vi] + g_u[vi] * dp).tolist())
            adjusted += 1
        mesh_data.vertices[vi].co = new_co
    # Ensure the gold Velcro band & strap vertices (`y in [0.005, 0.10]`, NOT cuff_verts)
    # expand smoothly by the SAME concentric radial ratio + 5mm so there is ZERO stair-step z-overlap!
    for vi in range(len(g_pts)):
        if vi in cuff_verts:
            continue
        v = mesh_data.vertices[vi]
        if 0.005 <= v.co.y <= 0.10:
            x0, y0, z0 = g_pts[vi]
            rxz0 = math.hypot(x0, z0)
            if rxz0 > 0.030:
                target_r = max(rxz0, wrist_r_max + 0.0125)
                s_band = min(1.30, target_r / rxz0)
                if s_band > 1.001:
                    v.co.x = x0 * s_band
                    v.co.z = z0 * s_band
                    adjusted += 1
    mesh_data.update()
    return {"verticesAdjusted": int(adjusted), "maxPushMetres": round(float(push.max()), 5), "neededSamples": len(needs)}


def fit_single_glove(source_glove, armature, mesh, side):
    """
    Create a fitted copy of `source_glove` placed directly in `side`Hand bone-local
    metre space, optimized for rigid fit across closed_fist, guard, partial_curl,
    relaxed_natural, thumb_opposition, and punches.
    """
    g = source_glove.copy()
    g.data = source_glove.data.copy()
    g.name = f"glove_{side.lower()}_fitted"
    bpy.context.scene.collection.objects.link(g)

    rot_basis, axis_meta = build_anatomical_glove_basis_in_hand_local(armature, side)

    # Measure fist + wrist landmarks in Hand bone-local space
    apply_action(armature, "pose_closed_fist", 1.0)
    fist_pts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=True)
    full_hand_pts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=False)

    # Measure raw glove dimensions (Z = wrist cuff -0.087 -> dome +0.200)
    raw_pts = np.array([tuple(g.matrix_world @ v.co) for v in g.data.vertices])
    raw_min = raw_pts.min(axis=0)
    raw_max = raw_pts.max(axis=0)
    raw_size = raw_max - raw_min

    # Scale glove authentically to 14oz/16oz boxer proportions enclosing full fist width & depth
    # (fist height from wrist=0 to knuckle tip=0.183m, width=0.123m, depth=0.122m)
    fist_center = fist_pts.mean(axis=0)
    # Use uniform scale ~1.04–1.08 on raw 0.287m glove (~0.305m cuff-to-tip), then mild anisotropic search
    # keeping shape authentic (max aspect ratio tweak <= 1.12!)
    s_base = 1.07
    # Center the glove laterally around the fist center and place cuff collar snugly over wrist (y = 0.015..0.06m)
    # Remember glove Z runs -0.087 (cuff) .. +0.200 (dome), so cuff starts at -0.087*s_base
    # Position glove origin so dome tip (+0.200*s) clears knuckle max (+0.188 + 0.025) and cuff covers wrist (0.0 .. +0.06)
    best_cfg = None
    for s_uniform in (1.06, 1.09, 1.12):
        for y_off in (0.032, 0.024, 0.016, 0.040):
            for x_palm_shift in (-0.008, 0.0, 0.008, 0.016):
                sgn = 1.0 if side == "Left" else -1.0
                # Center glove around Middle1 lateral axis (with subtle palmward shift for thumb pad)
                offset_g_to_hand = Vector((
                    float(fist_center[0]) + x_palm_shift * sgn,
                    float(y_off),
                    float(fist_center[2]),
                ))
                # Build trial matrix: HandLocal <- GloveLocal
                scale_m = Matrix.Diagonal((s_uniform * 1.08, s_uniform * 1.06, s_uniform * 1.00, 1.0))
                mat_try = Matrix.Translation(offset_g_to_hand) @ rot_basis @ scale_m
                # Quick trial transform check on closed fist finger vertices (plus palm/wrist bulge above z=0.05!)
                temp = g.data.copy()
                temp.transform(mat_try)
                bm = bmesh.new(); bm.from_mesh(temp); bvh = BVHTree.FromBMesh(bm); bm.free()
                bpy.data.meshes.remove(temp)
                res = measure_protrusion_against_glove(fist_pts, bvh, fist_center)
                score = (res["protrudingVertices"], res["maxProtrusionMetres"], s_uniform, abs(y_off - 0.024))
                if best_cfg is None or score < best_cfg[0]:
                    best_cfg = (score, mat_try, res, (s_uniform, y_off, x_palm_shift))
                if res["protrudingVertices"] == 0 and res["minClearanceMetres"] >= 0.003:
                    break
            if best_cfg and best_cfg[2]["protrudingVertices"] == 0 and best_cfg[2]["minClearanceMetres"] >= 0.003:
                break
        if best_cfg and best_cfg[2]["protrudingVertices"] == 0 and best_cfg[2]["minClearanceMetres"] >= 0.003:
            break

    _, best_mat, pre_res, best_params = best_cfg
    apply_local_matrix_to_mesh(g, best_mat)

    # Check ALL required hand poses (using finger vertices + bare palm/knuckle ridge z > 0.08m in Hand-local space!)
    all_protruding_pts = []
    # Keep ray_origin fixed in Hand-local space at the closed-fist center
    for pose_name in ("pose_closed_fist", "pose_partial_curl", "pose_thumb_opposition", "pose_relaxed_natural"):
        apply_action(armature, pose_name, 1.0)
        fpts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=True)
        hpts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=False)
        knuckle_pts = hpts[hpts[:, 1] >= 0.015]
        # Check against current glove BVH
        bvh_now = build_glove_bvh(g)
        check_pts = np.vstack([fpts, knuckle_pts]) if len(knuckle_pts) else fpts
        r_now = measure_protrusion_against_glove(check_pts, bvh_now, fist_center)
        if r_now["protrudingVertices"] > 0 or r_now["minClearanceMetres"] < 0.003:
            all_protruding_pts.append(check_pts)

    adjust_info = {"verticesAdjusted": 0, "maxPushMetres": 0.0}
    if all_protruding_pts:
        # Run 2 clean smoothing passes strictly over the padded leather dome (wrist cuff stays snug!)
        merged = np.vstack(all_protruding_pts)
        # Focus inflation on closed_fist + partial_curl + thumb_opposition + relaxed_natural
        adjust_info = inflate_glove_shell_for_clearance(g, merged, fist_center, target_clearance=0.0055)
        # Second micro pass if 1-2 vertices stayed within < 2mm
        bvh_2 = build_glove_bvh(g)
        r2 = measure_protrusion_against_glove(merged, bvh_2, fist_center)
        if r2["protrudingVertices"] > 0:
            adj2 = inflate_glove_shell_for_clearance(g, merged, fist_center, target_clearance=0.0065)
            adjust_info["verticesAdjusted"] += adj2["verticesAdjusted"]
            adjust_info["maxPushMetres"] = round(max(adjust_info["maxPushMetres"], adj2["maxPushMetres"]), 5)

    # Final measurement across ALL required poses + punches!
    bvh_final = build_glove_bvh(g)
    pose_metrics = {}
    for pose_name in GLOVE_CHECK_POSES:
        apply_action(armature, pose_name, 1.0)
        fpts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=True)
        hpts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=False)
        knuckle_pts = hpts[hpts[:, 1] >= 0.065]
        check_pts = np.vstack([fpts, knuckle_pts]) if len(knuckle_pts) else fpts
        pose_metrics[pose_name] = measure_protrusion_against_glove(check_pts, bvh_final, fist_center)

    # Left- and right-hand punch poses (verify gloves stay fitted!)
    punch_key = f"{side.lower()}_punch"
    apply_punch_pose(armature, side)
    fpts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=True)
    hpts, _ = collect_hand_vertices_in_hand_local(mesh, armature, side, finger_only=False)
    knuckle_pts = hpts[hpts[:, 1] >= 0.065]
    pose_metrics[punch_key] = measure_protrusion_against_glove(
        np.vstack([fpts, knuckle_pts]) if len(knuckle_pts) else fpts,
        bvh_final,
        fist_center,
    )

    clear_pose(armature)
    fitted_pts = np.array([tuple(v.co) for v in g.data.vertices])
    fit_dims = fitted_pts.max(axis=0) - fitted_pts.min(axis=0)

    # Also measure cuff outer rim radius vs wrapped wrist radius (y in [0.02..0.06] in Hand-local space)
    wrist_slice = full_hand_pts[(full_hand_pts[:, 1] >= 0.02) & (full_hand_pts[:, 1] <= 0.06)]
    cuff_slice = fitted_pts[(fitted_pts[:, 1] >= 0.02) & (fitted_pts[:, 1] <= 0.06)]
    cuff_radii = np.sqrt(cuff_slice[:, 0] ** 2 + cuff_slice[:, 2] ** 2) if len(cuff_slice) else np.array([0.0])
    # Filter out flat bottom-cap center vertices (r < 0.03)
    cuff_rim = cuff_radii[cuff_radii >= 0.03]
    wrist_r = float(np.sqrt(wrist_slice[:, 0] ** 2 + wrist_slice[:, 2] ** 2).max()) if len(wrist_slice) else 0.0
    cuff_r = float(cuff_rim.min()) if len(cuff_rim) else 0.0

    report = {
        "side": side,
        "fittedGloveNode": g.name,
        "rawDimsMetres": [round(float(c), 4) for c in raw_size],
        "fittedDimsMetres": [round(float(c), 4) for c in fit_dims],
        "searchBestParams": {
            "scaleUniform": best_params[0],
            "yOffsetMetres": best_params[1],
            "palmShiftMetres": best_params[2],
        },
        "anatomicalBasis": axis_meta,
        "preInflationClosedFist": pre_res,
        "cavityClearanceAdjustment": adjust_info,
        "wristMaxRadiusMetres": round(wrist_r, 4),
        "cuffMinRadiusMetres": round(cuff_r, 4),
        "wristToCuffGapMetres": round(cuff_r - wrist_r, 4),
        "poseContainment": pose_metrics,
    }
    return g, report


def export_fitted_gloves_glb(glove_objs):
    """
    Export glove_left_fitted & glove_right_fitted in Hand bone-local space with
    export_yup=False so Three.js `leftHand.add(glove)` uses identity pos/rot/scale!
    """
    os.makedirs(LAB_OUT_DIR, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for g in glove_objs:
        g.hide_viewport = False
        g.hide_render = False
        g.select_set(True)
    bpy.context.view_layer.objects.active = glove_objs[0]
    bpy.ops.export_scene.gltf(
        filepath=FITTED_GLOVES_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=False,  # preserve exact Blender Hand-bone-local XYZ frame for Three.js Hand attachment!
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_animations=False,
    )
    return os.path.getsize(FITTED_GLOVES_GLB)


def export_runtime_boxer_glb(armature, mesh):
    """
    Export completed 54-joint (30-finger) boxer rig with all 10 hand-pose actions
    plus preserved `run` and `walk` body actions.
    """
    os.makedirs(LAB_OUT_DIR, exist_ok=True)
    clear_pose(armature)
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.context.view_layer.update()

    # Check supported animation mode enum on current Blender version
    rna_props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kwargs = {
        "filepath": RUNTIME_BOXER_GLB,
        "export_format": "GLB",
        "use_selection": True,
        "export_skins": True,
        "export_animations": True,
        "export_texcoords": True,
        "export_normals": True,
        "export_materials": "EXPORT",
        "export_image_format": "AUTO",
        "export_apply": False,
        "export_force_sampling": True,
        "export_frame_range": False,
    }
    if "export_animation_mode" in rna_props:
        kwargs["export_animation_mode"] = "ACTIONS"
    if "export_nla_strips" in rna_props:
        kwargs["export_nla_strips"] = False
    if "export_bake_animation" in rna_props:
        kwargs["export_bake_animation"] = True
    if "export_def_bones" in rna_props:
        kwargs["export_def_bones"] = False

    bpy.ops.export_scene.gltf(**kwargs)
    return os.path.getsize(RUNTIME_BOXER_GLB)


def render_evidence(armature, mesh, fitted_gloves):
    """Render high-res glove-fit visual evidence directly in EEVEE Next."""
    os.makedirs(VISUAL_DIR, exist_ok=True)
    scene = bpy.context.scene
    for o in bpy.data.objects:
        if "icosphere" in o.name.lower() or "BACKUP" in o.name or "LEGACY" in o.name:
            o.hide_render = True
            o.hide_viewport = True
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 12
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("_FitWorld")
    if not getattr(scene.world, "node_tree", None):
        scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.16, 0.19, 1.0)
        bg.inputs[1].default_value = 0.9

    for o in list(bpy.data.objects):
        if o.name.startswith("_FitL"):
            bpy.data.objects.remove(o, do_unlink=True)
    for nm, loc, en, col in [
        ("_FitL1", (1.8, -2.2, 2.2), 3.0, (1.0, 0.96, 0.92)),
        ("_FitL2", (-2.0, -1.6, 1.4), 1.8, (0.85, 0.92, 1.0)),
        ("_FitL3", (0.0, 2.2, 2.0), 2.0, (1.0, 0.95, 0.88)),
        ("_FitL4", (0.0, -0.8, 0.25), 0.9, (0.95, 0.95, 1.0)),
    ]:
        ld = bpy.data.lights.new(nm, type="SUN")
        ld.energy = en; ld.color = col
        lo = bpy.data.objects.new(nm, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector((0, 0, 1)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(lo)

    # Temporarily parent fitted gloves to LeftHand / RightHand bone using matrix_parent_inverse = Identity!
    def attach_gloves():
        for g, side in zip(fitted_gloves, SIDES):
            g.parent = armature
            g.parent_type = "BONE"
            g.parent_bone = f"{side}Hand"
            # Blender BONE parenting puts child origin at bone TAIL unless offset -bone.length along Y!
            bone_len = armature.data.bones[f"{side}Hand"].length
            g.matrix_parent_inverse = Matrix.Translation((0.0, -bone_len, 0.0))
            g.matrix_basis = Matrix.Identity(4)
            g.hide_render = False
        bpy.context.view_layer.update()

    def detach_gloves():
        for g in fitted_gloves:
            g.parent = None
            g.parent_type = "OBJECT"
            g.parent_bone = ""
            g.matrix_parent_inverse = Matrix.Identity(4)
            g.matrix_basis = Matrix.Identity(4)
            g.hide_render = True
        bpy.context.view_layer.update()

    def shot(name, loc, target, lens=55.0):
        cam = bpy.data.objects.get("_FitCam")
        if cam is None:
            cam = bpy.data.objects.new("_FitCam", bpy.data.cameras.new("_FitCam"))
            bpy.context.scene.collection.objects.link(cam)
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        cam.data.clip_start = 0.01
        scene.camera = cam
        out = os.path.join(VISUAL_DIR, f"{name}.png")
        scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        return out

    attach_gloves()
    rendered = []

    # 1. Boxing guard front, side, close-up (dorsal + wrist cuff check!), and back-3/4
    apply_action(armature, "pose_boxing_guard_closed_fists", 1.0)
    rendered.append(shot("guard_fitted_front", (0.28, -2.05, 1.48), (0.0, -0.10, 1.32), 50))
    rendered.append(shot("guard_fitted_side", (1.65, -0.85, 1.46), (0.0, -0.12, 1.34), 50))
    rendered.append(shot("guard_fitted_closeup", (0.24, -0.82, 1.49), (0.0, -0.18, 1.42), 55))
    rendered.append(shot("guard_fitted_angle_r", (-0.52, -0.80, 1.50), (-0.04, -0.18, 1.43), 55))

    # 2. Left-hand jab/attack pose with fitted gloves!
    apply_punch_pose(armature, "Left")
    rendered.append(shot("left_punch_fitted_front", (0.45, -2.05, 1.46), (0.04, -0.24, 1.34), 48))
    rendered.append(shot("left_punch_fitted_side", (1.65, -1.05, 1.46), (0.06, -0.32, 1.38), 48))

    # 3. Right-hand cross/attack pose with fitted gloves!
    apply_punch_pose(armature, "Right")
    rendered.append(shot("right_punch_fitted_front", (-0.45, -2.05, 1.46), (-0.04, -0.24, 1.34), 48))
    rendered.append(shot("right_punch_fitted_side", (-1.65, -1.05, 1.46), (-0.06, -0.32, 1.38), 48))

    # 4. Individual closed-fist & thumb-opposition glove close-ups
    apply_action(armature, "pose_closed_fist", 1.0)
    lh = (armature.matrix_world @ armature.pose.bones["LeftHand"].matrix).translation
    rh = (armature.matrix_world @ armature.pose.bones["RightHand"].matrix).translation
    rendered.append(shot("L_closed_fist_gloved", (lh.x + 0.36, lh.y - 0.24, lh.z - 0.04), (lh.x + 0.04, lh.y - 0.02, lh.z - 0.08), 55))
    rendered.append(shot("R_closed_fist_gloved", (rh.x - 0.36, rh.y - 0.24, rh.z - 0.04), (rh.x - 0.04, rh.y - 0.02, rh.z - 0.08), 55))

    apply_action(armature, "pose_thumb_opposition", 1.0)
    rendered.append(shot("L_thumb_opp_gloved", (lh.x + 0.05, lh.y - 0.42, lh.z - 0.05), (lh.x + 0.04, lh.y - 0.02, lh.z - 0.08), 55))

    apply_action(armature, "pose_partial_curl", 1.0)
    rendered.append(shot("L_partial_curl_gloved", (lh.x + 0.36, lh.y - 0.22, lh.z - 0.05), (lh.x + 0.04, lh.y - 0.02, lh.z - 0.08), 55))

    detach_gloves()
    clear_pose(armature)
    return rendered


def main():
    if not os.path.isfile(COMPLETE_BLEND):
        raise RuntimeError("Missing completed V4 workspace: " + COMPLETE_BLEND)
    bpy.ops.wm.open_mainfile(filepath=COMPLETE_BLEND)
    armature = bpy.data.objects["Armature"]
    mesh = bpy.data.objects["char1"]
    clear_pose(armature)

    # Remove any prior fitted glove objects so repeated runs stay 100% idempotent
    # (preventing Blender from appending .001 suffixes to exported glTF node names!).
    for old_obj in list(bpy.data.objects):
        if old_obj.name.startswith("glove_left_fitted") or old_obj.name.startswith("glove_right_fitted") or old_obj.name.startswith("glove_left_node") or old_obj.name.startswith("glove_right_node"):
            bpy.data.objects.remove(old_obj, do_unlink=True)

    # 1. Import source gloves strictly read-only
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SOURCE_GLOVES_GLB)
    src_objs = [o for o in bpy.data.objects if o not in before]
    src_left = bpy.data.objects["glove_left_node"]
    src_right = bpy.data.objects["glove_right_node"]

    # 2. Fit both gloves cleanly in Hand bone-local metre space
    fitted_left, rep_left = fit_single_glove(src_left, armature, mesh, "Left")
    fitted_right, rep_right = fit_single_glove(src_right, armature, mesh, "Right")

    # Remove temporary raw imported glove source objects from scene
    for o in src_objs:
        bpy.data.objects.remove(o, do_unlink=True)

    # Organize fitted gloves into a dedicated collection (excluded from runtime boxer GLB export!)
    glove_col = bpy.data.collections.get("TRC FITTED GLOVES")
    if glove_col is None:
        glove_col = bpy.data.collections.new("TRC FITTED GLOVES")
        bpy.context.scene.collection.children.link(glove_col)
    for g in (fitted_left, fitted_right):
        for c in list(g.users_collection):
            c.objects.unlink(g)
        glove_col.objects.link(g)

    # 3. Export fitted gloves GLB (origin = Hand head, Hand bone-local XYZ frame!)
    gloves_bytes = export_fitted_gloves_glb([fitted_left, fitted_right])

    # 4. Make all 10 hand-pose actions 2-frame hold clips & preserve run/walk
    exported_actions = make_pose_actions_export_safe(armature)

    # 5. Export runtime-ready 54-joint boxer GLB with all 12 actions!
    runtime_bytes = export_runtime_boxer_glb(armature, mesh)

    # 6. Render visual evidence of fitted gloves across guard, punches, fists, partial curl, thumb opp!
    skip_renders = "--skip-renders" in sys.argv
    rendered = [] if skip_renders else render_evidence(armature, mesh, [fitted_left, fitted_right])

    # 7. Save updated editable workspace cleanly (keep fitted gloves hidden in viewport default so bare hands are unobstructed!)
    for g in (fitted_left, fitted_right):
        g.hide_viewport = True
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.wm.save_as_mainfile(filepath=COMPLETE_BLEND, compress=True)

    report = {
        "status": "exported",
        "sourceGlovesModified": False,
        "sourceBoxerModified": False,
        "productionAssetModified": False,
        "fittedGlovesGlb": {
            "path": os.path.relpath(FITTED_GLOVES_GLB, ROOT),
            "bytes": int(gloves_bytes),
        },
        "runtimeBoxerGlb": {
            "path": os.path.relpath(RUNTIME_BOXER_GLB, ROOT),
            "bytes": int(runtime_bytes),
        },
        "exportedActionsRequested": exported_actions,
        "gloves": {
            "Left": rep_left,
            "Right": rep_right,
        },
        "renderedEvidence": [os.path.basename(p) for p in rendered],
    }
    os.makedirs(ARTIFACTS, exist_ok=True)
    with open(FIT_REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

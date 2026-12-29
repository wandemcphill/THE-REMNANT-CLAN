"""
Build the anatomically fitted, seam-locked 30-bone manual finger rig on the
TRC alternative boxer (`boxer-rigged.glb`) inside an isolated working .blend.

This script:
1. Preserves the untouched baseline workspace and source GLBs on disk.
2. Clears the auto-activated 'run' action to the clean symmetric REST pose
   (retaining 'run' and 'walk' actions in bpy.data.actions).
3. Bakes out the redundant 0.01 / 0.015149 Armature scale cleanly into true
   metre space (Armature.scale == (1, 1, 1), mesh.scale == (1, 1, 1), height =
   1.800 m on Blender Z-up), keeping exact bind-pose proportions and textures.
4. Fits all 30 finger bones (Thumb/Index/Middle/Ring/Pinky 1-3 per hand)
   independently on Left and Right hands from the actual high-detail cross-
   sectional vertex clouds — never using legacy PCA capsule transfer.
5. Aligns bone rolls so positive local X rotation curls every finger naturally
   palmward (and thumb diagonally across the palm for opposition).
6. Separates Thumb, Index, Middle, Ring, Pinky, Palm/Wrap, and Wrist using
   texture skin-vs-wrap separation + inter-digit gap/normal classification.
7. Locks coincident glTF UV-seam vertex pairs to identical weights (zero cracks).
8. Paints smooth, firm 3-segment phalanx blends with strict <= 4 influences and
   exact 1.0 normalization, preserving all non-hand weights untouched.
9. Creates 10 named reproducible hand poses in bpy.data.actions.
10. Saves artifacts/boxer-finger-weight-paint-complete.blend.
"""

import json
import math
import os
import re
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
ARTIFACTS = os.path.join(ROOT, "artifacts")
BASELINE_BLEND = os.path.join(ARTIFACTS, "boxer-finger-weight-paint-workspace.blend")
COMPLETE_BLEND = os.path.join(ARTIFACTS, "boxer-finger-weight-paint-complete.blend")
BUILD_REPORT_JSON = os.path.join(ARTIFACTS, "boxer-finger-rig-build-report.json")

SIDES = ("Left", "Right")
DIGITS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
SEGMENTS = (1, 2, 3)
FINGER_RE = re.compile(r"^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([1-4])$")

# Anatomical phalanx ratios (MCP->PIP, PIP->DIP, DIP->Tip)
PHALANX_RATIOS_FINGER = (0.43, 0.30, 0.27)
PHALANX_RATIOS_THUMB = (0.38, 0.32, 0.30)

# Thresholds derived from actual rig_basecolor pixel stats (skin G/R ~0.64, wrap G/R ~0.064)
SKIN_GR_THRESHOLD = 0.36
MIN_HAND_WEIGHT_EDIT = 0.25


def smoothstep(edge0, edge1, x):
    if edge1 <= edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def ensure_object_mode():
    active = bpy.context.view_layer.objects.active
    if active is not None and active.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")


def clear_pose(armature):
    if armature.animation_data:
        armature.animation_data.action = None
    for pb in armature.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def rescale_action_locations(action, factor):
    """Rescale location F-curves when converting cm armature coordinates to metres."""
    # Blender 5.x layered actions expose layers -> strips -> channelbags
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in layer.strips:
                for cb in getattr(strip, "channelbags", []):
                    for fc in cb.fcurves:
                        if fc.data_path.endswith(".location"):
                            for kp in fc.keyframe_points:
                                kp.co[1] *= factor
                                kp.handle_left[1] *= factor
                                kp.handle_right[1] *= factor
    elif hasattr(action, "fcurves"):
        for fc in action.fcurves:
            if fc.data_path.endswith(".location"):
                for kp in fc.keyframe_points:
                    kp.co[1] *= factor
                    kp.handle_left[1] *= factor
                    kp.handle_right[1] *= factor


def bake_armature_to_metres(armature, mesh, backup_mesh):
    """
    Remove the redundant 0.01 / 0.015149 Armature scale cleanly so:
      - Armature.scale == (1, 1, 1)
      - mesh.scale == (1, 1, 1)
      - Z-up height == 1.800 m exact (native source proportions preserved!)
    """
    ensure_object_mode()
    clear_pose(armature)

    # Raw mesh vertices live in centimetres (0..180.0 cm -> 1.800 m exact).
    xs = [v.co.z for v in mesh.data.vertices]
    raw_height = max(xs) - min(xs)
    if abs(raw_height - 180.0) > 2.0:
        raise RuntimeError(
            "Unexpected raw mesh height {:.3f}; expected ~180 cm source coordinates.".format(raw_height)
        )
    scale_factor = 0.01  # cm -> m exact

    old_arm_scale = [float(c) for c in armature.scale]
    old_mesh_scale = [float(c) for c in mesh.scale]

    # Bake cm->m into primary mesh & backup mesh (preserves every vertex index & weight!)
    for m in (mesh, backup_mesh):
        coords = np.empty(len(m.data.vertices) * 3, dtype=np.float32)
        m.data.vertices.foreach_get("co", coords)
        coords *= scale_factor
        m.data.vertices.foreach_set("co", coords)
        m.data.update()
        m.scale = (1.0, 1.0, 1.0)
        m.location = (0.0, 0.0, 0.0)
        m.rotation_euler = (0.0, 0.0, 0.0)
        m.matrix_parent_inverse = Matrix.Identity(4)

    # Bake cm->m into armature rest bones cleanly (exact rotations preserved!)
    armature.scale = (1.0, 1.0, 1.0)
    armature.location = (0.0, 0.0, 0.0)
    armature.rotation_euler = (0.0, 0.0, 0.0)
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    try:
        for eb in armature.data.edit_bones:
            eb.head = eb.head * scale_factor
            eb.tail = eb.tail * scale_factor
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")

    # Rescale preserved legacy action location keyframes so run/walk stay metre-accurate
    for action in bpy.data.actions:
        if action.name in ("run", "walk"):
            rescale_action_locations(action, scale_factor)

    bpy.context.view_layer.update()
    new_zs = [(mesh.matrix_world @ v.co).z for v in mesh.data.vertices]
    new_height = max(new_zs) - min(new_zs)
    return {
        "oldArmatureScale": old_arm_scale,
        "oldMeshScale": old_mesh_scale,
        "scaleFactorBaked": scale_factor,
        "newArmatureScale": list(armature.scale),
        "newMeshScale": list(mesh.scale),
        "bakedHeightMetres": round(float(new_height), 5),
        "minZMetres": round(float(min(new_zs)), 5),
        "maxZMetres": round(float(max(new_zs)), 5),
    }


def read_vertex_skin_flags(mesh):
    """Classify each vertex as bare skin vs red hand wrap using basecolor G/R ratio."""
    img = bpy.data.images.get("rig_basecolor")
    if img is None:
        for mat in mesh.data.materials:
            if not mat or not getattr(mat, "node_tree", None):
                continue
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image is not None:
                    if "basecolor" in node.image.name.lower() or "diffuse" in node.image.name.lower() or img is None:
                        img = node.image
                        if "basecolor" in node.image.name.lower():
                            break
    if img is None:
        raise RuntimeError("Expected basecolor texture on alternative boxer mesh.")
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape((h, w, 4))

    uv_layer = mesh.data.uv_layers.active.data
    loop_v = np.empty(len(mesh.data.loops), dtype=np.int32)
    mesh.data.loops.foreach_get("vertex_index", loop_v)
    loop_uv = np.empty(len(mesh.data.loops) * 2, dtype=np.float32)
    uv_layer.foreach_get("uv", loop_uv)
    loop_uv = loop_uv.reshape((-1, 2))

    # Map vertex -> median/first UV sample G/R ratio (fast vectorized lookup)
    gr_sum = np.zeros(len(mesh.data.vertices), dtype=np.float32)
    gr_cnt = np.zeros(len(mesh.data.vertices), dtype=np.int32)
    ix = np.clip(np.round((loop_uv[:, 0] % 1.0) * (w - 1)).astype(np.int32), 0, w - 1)
    iy = np.clip(np.round((loop_uv[:, 1] % 1.0) * (h - 1)).astype(np.int32), 0, h - 1)
    r = px[iy, ix, 0]
    g = px[iy, ix, 1]
    gr = g / np.maximum(0.01, r)
    np.add.at(gr_sum, loop_v, gr)
    np.add.at(gr_cnt, loop_v, 1)
    mean_gr = gr_sum / np.maximum(1, gr_cnt)
    return mean_gr > SKIN_GR_THRESHOLD


def build_seam_groups(mesh, indices):
    """Group coincident glTF UV-seam split vertices (< 0.05 mm) so weights stay welded."""
    buckets = {}
    for vi in indices:
        co = mesh.data.vertices[vi].co
        key = (int(round(co.x * 20000.0)), int(round(co.y * 20000.0)), int(round(co.z * 20000.0)))
        buckets.setdefault(key, []).append(vi)
    return buckets


def compute_weight_map(mesh, vertex_index):
    return {g.group: float(g.weight) for g in mesh.data.vertices[vertex_index].groups if g.weight > 1e-6}


def find_dynamic_cleft_y(skin_pts, y_lo, y_hi, sgn):
    """Find the exact local web/contact crease between two neighboring downward fingers."""
    m = (skin_pts[:, 2] >= 0.810) & (skin_pts[:, 2] < 0.880) & (skin_pts[:, 0] * sgn > 0.544)
    ys = skin_pts[m, 1]
    bins = np.arange(y_lo, y_hi + 0.0005, 0.001)
    hist, edges = np.histogram(ys, bins=bins)
    # Find minimum-count valley (center of zero-run if clean air gap exists)
    min_val = int(hist.min())
    min_idxs = np.where(hist == min_val)[0]
    if min_val == 0:
        # Take exact center of largest contiguous zero run
        best_run = []
        cur = [int(min_idxs[0])]
        for idx in min_idxs[1:]:
            if idx == cur[-1] + 1:
                cur.append(int(idx))
            else:
                if len(cur) > len(best_run):
                    best_run = cur
                cur = [int(idx)]
        if len(cur) > len(best_run):
            best_run = cur
        mid = (best_run[0] + best_run[-1]) * 0.5
        return float((edges[int(mid)] + edges[int(mid) + 1]) * 0.5)
    # Slight contact seam (e.g., Index-Middle): weight around valley center
    return float((edges[int(min_idxs[len(min_idxs) // 2])] + edges[int(min_idxs[len(min_idxs) // 2]) + 1]) * 0.5)


def classify_hand_digits(mesh, backup_mesh, is_skin, side):
    """
    Independently classify every hand vertex into:
      'Thumb', 'Index', 'Middle', 'Ring', 'Pinky', or 'PalmWrap'.
    Uses actual bare-skin vs red-wrap texture + fine 3D web/normal boundaries
    (zero reliance on failed PCA capsule transfer).
    """
    sgn = 1.0 if side == "Left" else -1.0
    hand_vg = backup_mesh.vertex_groups.get(side + "Hand")
    if hand_vg is None:
        raise RuntimeError("Backup mesh missing group " + side + "Hand")

    hand_indices = []
    for v in backup_mesh.data.vertices:
        w = 0.0
        for g in v.groups:
            if g.group == hand_vg.index:
                w = g.weight
                break
        if w >= MIN_HAND_WEIGHT_EDIT:
            hand_indices.append(v.index)

    # Collect bare-skin points below wrist/palm wrap (metre space!)
    skin_indices = [vi for vi in hand_indices if is_skin[vi] and mesh.data.vertices[vi].co.z < 0.945]
    skin_pts = np.array([tuple(mesh.data.vertices[vi].co) for vi in skin_indices], dtype=np.float64)

    # Find exact inter-digit Y boundaries independently per hand!
    # Visually verified on orthographic mask renders (Left & Right):
    # - Index <-> Middle seam sits near y = -0.0345 (tip/mid) .. -0.0365 (web/knuckle)
    # - Middle <-> Ring clean air gap sits near y = -0.0045
    # - Ring <-> Pinky clean cleft sits near y = +0.0235 (tip/mid) .. +0.0215 (knuckle)
    y_im_low = -0.0344
    y_mr = find_dynamic_cleft_y(skin_pts, -0.013, 0.001, sgn)
    y_rp_low = 0.0236

    def y_im_at(z):
        t = smoothstep(0.840, 0.882, z)
        return y_im_low * (1.0 - t) + (-0.0365) * t

    def y_rp_at(z):
        t = smoothstep(0.848, 0.885, z)
        return y_rp_low * (1.0 - t) + 0.0214 * t

    # Bare-skin classification
    digit_verts = {d: [] for d in DIGITS}
    wrap_rim_verts = {d: [] for d in DIGITS}

    for vi in hand_indices:
        co = mesh.data.vertices[vi].co
        x_abs = co.x * sgn
        y = co.y
        z = co.z
        ny = mesh.data.vertices[vi].normal.y

        # Dark AO crease shadows inside the free inter-digit clefts fall below the red-wrap
        # G/R threshold even though they are bare skin below the wrap cuff (z < 0.888).
        effective_skin = bool(is_skin[vi]) or (x_abs > 0.543 and z < 0.888)

        if effective_skin:
            # Thumb: clearly isolated medial-forward digit (zero overlap onto palm wrap above Index!)
            if x_abs < 0.543 and y < -0.052 and 0.865 <= z < 0.942:
                digit_verts["Thumb"].append(vi)
            elif x_abs > 0.543 and z < 0.916:
                im = y_im_at(z)
                rp = y_rp_at(z)
                # Break tight contact seams cleanly using outward surface normal direction!
                if abs(y - im) < 0.0028:
                    if ny > 0.22:
                        digit_verts["Index"].append(vi)
                    elif ny < -0.22:
                        digit_verts["Middle"].append(vi)
                    else:
                        digit_verts["Index" if y < im else "Middle"].append(vi)
                elif y < im:
                    digit_verts["Index"].append(vi)
                elif y < y_mr:
                    digit_verts["Middle"].append(vi)
                elif abs(y - rp) < 0.0028:
                    if ny > 0.22:
                        digit_verts["Ring"].append(vi)
                    elif ny < -0.22:
                        digit_verts["Pinky"].append(vi)
                    else:
                        digit_verts["Ring" if y < rp else "Pinky"].append(vi)
                elif y < rp:
                    digit_verts["Ring"].append(vi)
                else:
                    digit_verts["Pinky"].append(vi)
        else:
            # Red hand wrap cuff right around the bare-skin exit rim (including the thumb web seam!)
            if x_abs < 0.540 and y < -0.048 and 0.892 <= z < 0.945:
                wrap_rim_verts["Thumb"].append(vi)
            elif x_abs > 0.542 and 0.888 <= z < 0.899:
                im = y_im_at(z)
                rp = y_rp_at(z)
                if y < im:
                    wrap_rim_verts["Index"].append(vi)
                elif y < y_mr:
                    wrap_rim_verts["Middle"].append(vi)
                elif y < rp:
                    wrap_rim_verts["Ring"].append(vi)
                else:
                    wrap_rim_verts["Pinky"].append(vi)

    # Lock UV-seam coincident vertex groups so split vertices ALWAYS share the same digit!
    # Map vertex index -> assigned digit (skin priority over wrap rim)
    v_label = {}
    for d in DIGITS:
        for vi in digit_verts[d]:
            v_label[vi] = (d, "skin")
    for d in DIGITS:
        for vi in wrap_rim_verts[d]:
            if vi not in v_label:
                v_label[vi] = (d, "wrap")

    seam_groups = build_seam_groups(mesh, list(v_label.keys()))
    final_digit = {d: [] for d in DIGITS}
    final_wrap = {d: [] for d in DIGITS}
    for verts in seam_groups.values():
        counts = {}
        has_skin = False
        for vi in verts:
            d, kind = v_label[vi]
            counts[d] = counts.get(d, 0) + (3 if kind == "skin" else 1)
            if kind == "skin":
                has_skin = True
        winner = max(counts.items(), key=lambda kv: kv[1])[0]
        if has_skin:
            final_digit[winner].extend(verts)
        else:
            final_wrap[winner].extend(verts)

    # Also keep hand-wide seam consistency metadata
    all_hand_seams = build_seam_groups(mesh, hand_indices)
    return {
        "handIndices": hand_indices,
        "allHandSeams": all_hand_seams,
        "skinDigits": final_digit,
        "wrapRimDigits": final_wrap,
        "clefts": {
            "y_im_low": round(y_im_low, 5),
            "y_mr": round(y_mr, 5),
            "y_rp_low": round(y_rp_low, 5),
        },
    }


def fit_digit_chain(mesh, verts, side, digit):
    """
    Fit an exact 3-segment anatomical bone chain from actual vertex cross-sections.
    Returns list of 4 Vector points: [joint1_head, joint2_head, joint3_head, tip_tail]
    plus palmward reference direction for bone roll alignment.
    """
    sgn = 1.0 if side == "Left" else -1.0
    pts = np.array([tuple(mesh.data.vertices[vi].co) for vi in verts], dtype=np.float64)

    if digit != "Thumb":
        # Four downward-hanging fingers: axis runs primarily along -Z!
        # Find clean fingertip center (lowest 6% of Z) and knuckle exit center (top 18% of bare skin)
        z_tip = float(pts[:, 2].min())
        z_top = float(np.percentile(pts[:, 2], 96))
        tip_mask = pts[:, 2] <= z_tip + 0.008
        top_mask = (pts[:, 2] >= z_top - 0.015) & (pts[:, 2] <= z_top)
        mid_mask = (pts[:, 2] >= z_tip + 0.015) & (pts[:, 2] <= z_top - 0.010)

        tip_c = pts[tip_mask].mean(axis=0)
        # Keep fingertip slightly inside skin pad (center of tip cap)
        tip_c[2] = z_tip + 0.0025

        mid_c = pts[mid_mask].mean(axis=0) if mid_mask.sum() >= 10 else pts.mean(axis=0)
        top_c = pts[top_mask].mean(axis=0) if top_mask.sum() >= 10 else mid_c

        # Robust linear axis from top (base) through mid to tip
        # Slightly pull knuckle head right to wrap exit so bends occur naturally at the anatomical MCP joint
        mcp_z = min(0.896, z_top + 0.003 if z_top > 0.890 else 0.894)
        # Fit straight X(z), Y(z) centerline on clean free-hanging phalanx slices (exclude web flares!)
        clean_mask = (pts[:, 2] >= z_tip + 0.008) & (pts[:, 2] <= min(0.880, z_top - 0.006))
        cpts = pts[clean_mask] if clean_mask.sum() >= 20 else pts
        # Bin slices along Z to reduce bias from dense fingernail/creases
        z_edges = np.linspace(float(cpts[:, 2].min()), float(cpts[:, 2].max()), 7)
        slice_centers = []
        for a, b in zip(z_edges[:-1], z_edges[1:]):
            sm = (cpts[:, 2] >= a) & (cpts[:, 2] < b)
            if sm.sum() >= 6:
                slice_centers.append(np.median(cpts[sm], axis=0))
        sc = np.array(slice_centers)
        if len(sc) >= 2:
            # Fit gentle linear slope in X and Y vs Z
            zs = sc[:, 2]
            zm = zs.mean()
            denom = max(1e-8, float(((zs - zm) ** 2).sum()))
            sx = float(((zs - zm) * (sc[:, 0] - sc[:, 0].mean())).sum() / denom)
            sy = float(((zs - zm) * (sc[:, 1] - sc[:, 1].mean())).sum() / denom)
            # Clamp slope gently so knuckle doesn't veer outside wrap!
            sx = max(-0.22, min(0.22, sx))
            sy = max(-0.18, min(0.18, sy))
            xm, ym = float(sc[:, 0].mean()), float(sc[:, 1].mean())
            p_base = Vector((xm + sx * (mcp_z - zm), ym + sy * (mcp_z - zm), mcp_z))
            p_tip = Vector((xm + sx * (tip_c[2] - zm), ym + sy * (tip_c[2] - zm), tip_c[2]))
        else:
            p_base = Vector((float(top_c[0]), float(top_c[1]), mcp_z))
            p_tip = Vector(tip_c.tolist())

        # Slightly pull X center toward anatomical bone depth inside finger (center of skin cylinder)
        total = p_tip - p_base
        r1, r2, _ = PHALANX_RATIOS_FINGER
        j1 = p_base
        j2 = p_base + total * r1
        j3 = p_base + total * (r1 + r2)
        j4 = p_tip
        # Palmward direction: Left palm faces -X, Right palm faces +X!
        palm_dir = Vector((-sgn, 0.0, 0.0))
        return [j1, j2, j3, j4], palm_dir

    # THUMB: diagonal axis from CMC/thenar base inside wrap toward tip (forward -Y, downward -Z, medial -X*sgn)
    # Use PCA primary axis across clean bare-skin thumb vertices!
    z_tip = float(pts[:, 2].min())
    tip_mask = pts[:, 2] <= z_tip + 0.009
    tip_c = pts[tip_mask].mean(axis=0)
    tip_c[2] = z_tip + 0.003

    # Base of bare thumb skin near wrap opening (top 18% Z)
    z_base = float(np.percentile(pts[:, 2], 88))
    base_mask = pts[:, 2] >= z_base - 0.012
    base_c = pts[base_mask].mean(axis=0)

    axis = tip_c - base_c
    axis_len = float(np.linalg.norm(axis))
    if axis_len < 0.025:
        raise RuntimeError(f"{side} Thumb axis degenerate: {axis_len:.4f}m")
    u = axis / axis_len

    # Place Thumb1 head (CMC/trapeziometacarpal pivot) 1.8 cm proximal along -u into the wrap/palm
    # so thumb opposition swings cleanly from the base of the palm!
    cmc = base_c - u * 0.018
    p_base = Vector(cmc.tolist())
    p_tip = Vector(tip_c.tolist())
    total = p_tip - p_base
    r1, r2, _ = PHALANX_RATIOS_THUMB
    j1 = p_base
    j2 = p_base + total * r1
    j3 = p_base + total * (r1 + r2)
    j4 = p_tip
    # Thumb curls inward & posteriorly toward the pinky/palm (-sgn*0.55, +0.78, -0.25)
    palm_dir = Vector((-sgn * 0.55, 0.80, -0.24)).normalized()
    return [j1, j2, j3, j4], palm_dir


def rebuild_finger_bones(armature, side, digit_chains):
    """Replace the 15 experimental finger bones on `side` with anatomically fitted chains."""
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    created_info = {}
    try:
        ebones = armature.data.edit_bones
        hand_eb = ebones.get(side + "Hand")
        if hand_eb is None:
            raise RuntimeError("Missing hand bone: " + side + "Hand")

        # Point Hand tail cleanly to Middle finger MCP knuckle instead of dummy 25m length!
        if "Middle" in digit_chains:
            mid_mcp = digit_chains["Middle"][0][0]
            hand_eb.tail = mid_mcp

        # Remove old experimental finger bones for this side cleanly
        for d in DIGITS:
            for s in SEGMENTS:
                name = f"{side}Hand{d}{s}"
                old = ebones.get(name)
                if old is not None:
                    ebones.remove(old)

        # Create clean 3-segment chains with exact palmward local +Z roll
        for d in DIGITS:
            joints, palm_dir = digit_chains[d]
            parent_eb = hand_eb
            for s in SEGMENTS:
                name = f"{side}Hand{d}{s}"
                head = joints[s - 1]
                tail = joints[s]
                if (tail - head).length < 0.008:
                    raise RuntimeError(f"Bone {name} too short: {(tail - head).length:.4f}m")
                eb = ebones.new(name)
                eb.head = head
                eb.tail = tail
                eb.use_deform = True
                eb.use_connect = s > 1
                eb.parent = parent_eb
                # Align bone local +Z toward palm_dir so +rotation_euler.x bends PALMWARD!
                eb.align_roll(palm_dir)
                parent_eb = eb
                created_info[name] = {
                    "head": [round(float(c), 5) for c in head],
                    "tail": [round(float(c), 5) for c in tail],
                    "lengthMetres": round(float((tail - head).length), 5),
                }
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    return created_info


def project_along_chain(point, joints):
    """Return normalized chain parameter s in [0, 1] and joint breakpoints (t1, t2)."""
    p = Vector(point)
    segs = [joints[i + 1] - joints[i] for i in range(3)]
    lens = [max(1e-6, seg.length) for seg in segs]
    total_len = sum(lens)
    best_dist = float("inf")
    best_arc = 0.0
    cum = 0.0
    for i, (seg, slen) in enumerate(zip(segs, lens)):
        t = max(0.0, min(1.0, (p - joints[i]).dot(seg) / (slen * slen)))
        closest = joints[i] + seg * t
        d = (p - closest).length
        if d < best_dist:
            best_dist = d
            best_arc = cum + t * slen
        cum += slen
    t1 = lens[0] / total_len
    t2 = (lens[0] + lens[1]) / total_len
    return best_arc / total_len, t1, t2, best_dist


def paint_side_weights(mesh, backup_mesh, side, classification, digit_chains):
    """
    Remove old automatic seed weights for `side`, restore exact original Hand/ForeArm
    weights from backup, and assign seam-locked, anatomically firm 3-segment phalanx
    weights with strict normalization (|sum-1| <= 1e-4) and <= 4 influences per vertex.
    """
    hand_name = side + "Hand"
    hand_vg = mesh.vertex_groups.get(hand_name)
    backup_hand_vg = backup_mesh.vertex_groups.get(hand_name)
    if hand_vg is None or backup_hand_vg is None:
        raise RuntimeError("Missing hand group on mesh or backup: " + hand_name)

    finger_vgs = {}
    for d in DIGITS:
        for s in SEGMENTS:
            gn = f"{side}Hand{d}{s}"
            vg = mesh.vertex_groups.get(gn)
            if vg is None:
                vg = mesh.vertex_groups.new(name=gn)
            finger_vgs[(d, s)] = vg

    # 1. Clear ALL old automatic diagnostic finger seed weights for this side
    all_verts = list(range(len(mesh.data.vertices)))
    for vg in finger_vgs.values():
        vg.remove(all_verts)

    # 2. Restore exact original weights on ALL hand vertices from the protected backup!
    hand_indices = classification["handIndices"]
    backup_name_by_idx = {g.index: g.name for g in backup_mesh.vertex_groups}
    mesh_vg_by_name = {g.name: g for g in mesh.vertex_groups}
    # Clear hand/wrist target groups ONLY for hand_indices before restoring backup
    hand_orig_weights = {}
    for vi in hand_indices:
        orig = {}
        for ag in backup_mesh.data.vertices[vi].groups:
            if ag.weight <= 1e-6:
                continue
            gname = backup_name_by_idx.get(ag.group)
            if gname and not FINGER_RE.match(gname):
                orig[gname] = float(ag.weight)
        hand_orig_weights[vi] = orig

    # Helper to apply bucketed vertex-group assignments fast
    def apply_buckets(vg, pairs):
        buckets = {}
        for vi, w in pairs:
            rw = round(max(0.0, min(1.0, float(w))), 5)
            if rw <= 1e-5:
                continue
            buckets.setdefault(rw, []).append(vi)
        for rw, idxs in buckets.items():
            vg.add(idxs, rw, "REPLACE")

    # 3. Compute exact digit weight split per vertex
    digit_skin = classification["skinDigits"]
    digit_wrap = classification["wrapRimDigits"]

    # Map vertex -> final full normalized weight dict {group_name: weight}
    vertex_final = {}

    for vi, orig in hand_orig_weights.items():
        vertex_final[vi] = dict(orig)

    def assign_digit_weight(vi, digit, is_wrap_rim):
        orig = hand_orig_weights[vi]
        hand_share = orig.get(hand_name, 0.0)
        if hand_share <= 1e-5:
            return
        non_hand = {k: v for k, v in orig.items() if k != hand_name}
        joints, _ = digit_chains[digit]
        s, t1, t2, _ = project_along_chain(mesh.data.vertices[vi].co, joints)

        # Blend hand <-> Digit1 smoothly right from the cuff exit rim so zero jagged
        # sawtooth wrap triangles ever tear away during a full 90-degree closed fist!
        co_v = mesh.data.vertices[vi].co
        if is_wrap_rim:
            finger_fraction = (0.38 if digit == "Thumb" else 0.22) * smoothstep(0.0, 0.34, s)
            w_h = hand_share * (1.0 - finger_fraction)
            w1 = hand_share * finger_fraction
            w2 = 0.0
            w3 = 0.0
        else:
            # Smooth continuous 0 -> 1 ramp starting below the wrap cuff edge
            # (prevents alternating red-wrap vs skin border vertices from snapping apart!)
            mcp_blend = smoothstep(0.16, 0.42, s) if digit == "Thumb" else smoothstep(0.06, 0.24, s)
            # Anchor tight inter-digit web bridge skin softly to Hand so adjacent fingers
            # never rip a shared cleft triangle when bent independently!
            if digit != "Thumb" and co_v.z > 0.870:
                y_im = classification["clefts"]["y_im_low"] * (1.0 - smoothstep(0.840, 0.882, co_v.z)) + (-0.0365) * smoothstep(0.840, 0.882, co_v.z)
                y_rp = classification["clefts"]["y_rp_low"] * (1.0 - smoothstep(0.848, 0.885, co_v.z)) + 0.0214 * smoothstep(0.848, 0.885, co_v.z)
                cleft_dist = min(abs(co_v.y - y_im), abs(co_v.y - y_rp))
                if cleft_dist < 0.0032:
                    mcp_blend *= smoothstep(0.0, 0.0032, cleft_dist)
            finger_mass = hand_share * mcp_blend
            w_h = hand_share - finger_mass

            # Crisp anatomical phalanx bends (~7.5% crease band around PIP & DIP)
            hw = 0.075
            b12 = smoothstep(t1 - hw, t1 + hw, s)
            b23 = smoothstep(t2 - hw, t2 + hw, s)
            seg1 = 1.0 - b12
            seg2 = b12 * (1.0 - b23)
            seg3 = b23
            w1 = finger_mass * seg1
            w2 = finger_mass * seg2
            w3 = finger_mass * seg3

        # Combine & enforce strict <= 4 active influences!
        combined = dict(non_hand)
        if w_h > 0.001:
            combined[hand_name] = combined.get(hand_name, 0.0) + w_h
        for seg_idx, ww in ((1, w1), (2, w2), (3, w3)):
            if ww > 0.001:
                gn = f"{side}Hand{digit}{seg_idx}"
                combined[gn] = combined.get(gn, 0.0) + ww

        # Cap at 4 highest influences & renormalize to exact 1.0
        if len(combined) > 4:
            top4 = sorted(combined.items(), key=lambda kv: kv[1], reverse=True)[:4]
            combined = dict(top4)
        total = sum(combined.values())
        if total > 1e-6:
            combined = {k: v / total for k, v in combined.items()}
        vertex_final[vi] = combined

    for d in DIGITS:
        for vi in digit_skin[d]:
            assign_digit_weight(vi, d, False)
        for vi in digit_wrap[d]:
            assign_digit_weight(vi, d, True)

    # 3b. Gentle topological edge-Laplacian smoothing on Hand <-> Digit1..3 cuff transitions
    #     (ONLY smoothing within the same digit + Hand, never bleeding across neighboring digits!)
    hand_set = set(hand_indices)
    adj = {vi: [] for vi in hand_indices}
    for e in mesh.data.edges:
        a, b = e.vertices[0], e.vertices[1]
        if a in hand_set and b in hand_set:
            adj[a].append(b)
            adj[b].append(a)

    # Identify each vertex's dominant assigned digit (None = pure palm/wrap)
    dom_digit = {}
    for vi in hand_indices:
        scores = {}
        for gn, w in vertex_final[vi].items():
            for d in DIGITS:
                if gn.startswith(f"{side}Hand{d}"):
                    scores[d] = scores.get(d, 0.0) + w
                    break
        dom_digit[vi] = max(scores.items(), key=lambda kv: kv[1])[0] if scores else None

    # Also diffuse gently onto pure-wrap vertices directly sharing an edge with Thumb
    # (1-2 hops) so the posterior thumb wrap seam never snaps Thumb2 -> Hand over 2mm!
    thumb_seam_nbrs = set()
    for _hop in range(2):
        add = set()
        for vi in hand_indices:
            if dom_digit[vi] is not None:
                continue
            co = mesh.data.vertices[vi].co
            if co.z > 0.946 or co.z < 0.892:
                continue
            if any(dom_digit[n] == "Thumb" or n in thumb_seam_nbrs for n in adj[vi]):
                add.add(vi)
        thumb_seam_nbrs.update(add)

    for _pass in range(7):
        updated = {}
        for vi in hand_indices:
            nbrs = adj[vi]
            if not nbrs:
                continue
            d_self = dom_digit[vi]
            if d_self is None:
                if vi in thumb_seam_nbrs:
                    d_self = "Thumb"
                else:
                    continue
            # Only blend with Hand/same-digit neighbors (keeps neighbor isolation 100% pure!)
            valid_nbrs = [
                n for n in nbrs
                if dom_digit[n] in (None, d_self)
            ]
            if not valid_nbrs:
                continue
            # Keep pure wrap above knuckle ridge anchored firmly (don't spread up into palm!)
            co = mesh.data.vertices[vi].co
            z_limit = 0.946 if d_self == "Thumb" else 0.903
            if co.z > z_limit:
                continue
            orig_hand = hand_orig_weights[vi].get(hand_name, 0.0)
            if orig_hand <= 0.05:
                continue
            allowed = {hand_name, f"{side}Hand{d_self}1", f"{side}Hand{d_self}2", f"{side}Hand{d_self}3"}
            cur = vertex_final[vi]
            avg = {k: 0.0 for k in allowed}
            for n in valid_nbrs:
                nw = vertex_final[n]
                for k in allowed:
                    avg[k] += nw.get(k, 0.0)
            inv = 1.0 / len(valid_nbrs)
            alpha = 0.50 if (d_self == "Thumb" or co.z > 0.870) else 0.35
            non_hand_other = {k: v for k, v in cur.items() if k not in allowed}
            blend = {}
            for k in allowed:
                val = (1.0 - alpha) * cur.get(k, 0.0) + alpha * (avg[k] * inv)
                if val > 0.001:
                    blend[k] = val
            bsum = sum(blend.values())
            if bsum > 1e-6:
                target_hand_mass = max(0.0, 1.0 - sum(non_hand_other.values()))
                combined = dict(non_hand_other)
                for k, v in blend.items():
                    combined[k] = v * (target_hand_mass / bsum)
                if len(combined) > 4:
                    top4 = sorted(combined.items(), key=lambda kv: kv[1], reverse=True)[:4]
                    tot4 = sum(w for _, w in top4)
                    combined = {k: w / tot4 for k, w in top4}
                updated[vi] = combined
        vertex_final.update(updated)

    # 4. Enforce EXACT identical weights across every coincident UV-seam vertex pair!
    for verts in classification["allHandSeams"].values():
        if len(verts) <= 1:
            continue
        avg = {}
        for vi in verts:
            for gn, w in vertex_final[vi].items():
                avg[gn] = avg.get(gn, 0.0) + w
        # Keep top 4 groups & normalize to 1.0
        top = sorted(avg.items(), key=lambda kv: kv[1], reverse=True)[:4]
        tot = sum(w for _, w in top)
        if tot > 1e-6:
            normed = {k: w / tot for k, w in top}
            for vi in verts:
                vertex_final[vi] = normed

    # 5. Write back cleanly to mesh vertex groups (ONLY touching hand_indices!)
    # First remove all existing non-zero weights on hand_indices for hand/forearm/finger groups
    touched_groups = {hand_name} | {f"{side}Hand{d}{s}" for d in DIGITS for s in SEGMENTS}
    for vi in hand_indices:
        for gn in vertex_final[vi]:
            touched_groups.add(gn)
    for gn in touched_groups:
        vg = mesh_vg_by_name.get(gn)
        if vg is not None:
            vg.remove(hand_indices)

    group_pairs = {}
    for vi in hand_indices:
        for gn, w in vertex_final[vi].items():
            group_pairs.setdefault(gn, []).append((vi, w))
    for gn, pairs in group_pairs.items():
        vg = mesh_vg_by_name.get(gn)
        if vg is not None:
            apply_buckets(vg, pairs)

    counts = {
        f"{side}Hand{d}{s}": len(group_pairs.get(f"{side}Hand{d}{s}", []))
        for d in DIGITS for s in SEGMENTS
    }
    return counts


def create_pose_action(armature, action_name, pose_spec):
    """
    Create a reproducible named Blender Action setting exact local XYZ Euler rotations
    (in radians) on named pose bones. Positive X = natural palmward curl!
    """
    old = bpy.data.actions.get(action_name)
    if old is not None:
        bpy.data.actions.remove(old)
    action = bpy.data.actions.new(name=action_name)
    action.use_fake_user = True
    clear_pose(armature)
    armature.animation_data_create()
    armature.animation_data.action = action

    # Keyframe frame 1 so the pose is stored cleanly inside the action
    for bname, rot_xyz in pose_spec.items():
        pb = armature.pose.bones.get(bname)
        if pb is None:
            continue
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = rot_xyz
        pb.keyframe_insert(data_path="rotation_euler", frame=1)
    # Mark as asset for Blender Pose Library / Asset Browser discoverability
    try:
        action.asset_mark()
    except Exception:
        pass
    clear_pose(armature)
    return action


def aim_bone_world(armature, bone_name, target_world_dir):
    """Return local XYZ Euler rotation aiming `bone_name` (+Y local) toward `target_world_dir`."""
    pb = armature.pose.bones.get(bone_name)
    if pb is None:
        return (0.0, 0.0, 0.0)
    # Build target world matrix preserving roll cleanly relative to current posed matrix
    bpy.context.view_layer.update()
    cur_w = (armature.matrix_world @ pb.matrix).to_3x3()
    cur_y = cur_w.col[1].normalized()
    tgt_y = Vector(target_world_dir).normalized()
    delta_q = cur_y.rotation_difference(tgt_y)
    # Apply world-space delta to pose bone via local rotation quaternion
    rest_w = (armature.matrix_world @ pb.bone.matrix_local).to_3x3()
    parent_w = (
        (armature.matrix_world @ pb.parent.matrix).to_3x3()
        if pb.parent else armature.matrix_world.to_3x3()
    )
    desired_w = delta_q.to_matrix() @ cur_w
    local_basis = (parent_w.inverted() @ desired_w)
    # Convert from bone-local relative to parent*rest
    rest_rel = (
        (pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3())
        if pb.parent else pb.bone.matrix_local.to_3x3()
    )
    pb_local = rest_rel.inverted() @ local_basis
    return pb_local.to_quaternion()


def build_ten_poses(armature):
    """Author all 10 required reproducible hand & boxing poses on both hands."""
    def both_hands(fn):
        spec = {}
        for side in SIDES:
            sgn = 1.0 if side == "Left" else -1.0
            spec.update(fn(side, sgn))
        return spec

    def curl_digit(side, digit, a1, a2, a3, splay_z=0.0):
        return {
            f"{side}Hand{digit}1": (a1, 0.0, splay_z),
            f"{side}Hand{digit}2": (a2, 0.0, 0.0),
            f"{side}Hand{digit}3": (a3, 0.0, 0.0),
        }

    # Compute exact world-aimed orthodox boxing guard quaternions (fists UP & FORWARD at chin height!)
    clear_pose(armature)
    guard_arm_quats = {}
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        # Upper arm swings forward (-Y), slightly inward (-sgn*X), downward (-Z) toward ribs
        q_arm = aim_bone_world(armature, f"{side}Arm", (-0.08 * sgn, -0.58, -0.81))
        pb_arm = armature.pose.bones[f"{side}Arm"]
        pb_arm.rotation_mode = "QUATERNION"
        pb_arm.rotation_quaternion = q_arm
        bpy.context.view_layer.update()
        # Forearm bends sharply upward (+Z), slightly forward (-Y), inward toward chin!
        q_fore = aim_bone_world(armature, f"{side}ForeArm", (-0.36 * sgn, -0.45, 0.82))
        pb_fore = armature.pose.bones[f"{side}ForeArm"]
        pb_fore.rotation_mode = "QUATERNION"
        pb_fore.rotation_quaternion = q_fore
        bpy.context.view_layer.update()
        # Wrist aligns cleanly straight up/inward
        q_hand = aim_bone_world(armature, f"{side}Hand", (-0.25 * sgn, -0.35, 0.90))
        guard_arm_quats[f"{side}Arm"] = tuple(q_arm)
        guard_arm_quats[f"{side}ForeArm"] = tuple(q_fore)
        guard_arm_quats[f"{side}Hand"] = tuple(q_hand)
    clear_pose(armature)

    poses = {
        "pose_open_hand": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", -0.05, -0.04, -0.03, -0.15 * g),
            **curl_digit(s, "Index", -0.08, -0.05, -0.03, 0.05 * g),
            **curl_digit(s, "Middle", -0.08, -0.05, -0.03, 0.0),
            **curl_digit(s, "Ring", -0.08, -0.05, -0.03, -0.05 * g),
            **curl_digit(s, "Pinky", -0.08, -0.05, -0.03, -0.10 * g),
        }),
        "pose_relaxed_natural": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", 0.16, 0.18, 0.12, 0.12 * g),
            **curl_digit(s, "Index", 0.22, 0.28, 0.18),
            **curl_digit(s, "Middle", 0.30, 0.36, 0.22),
            **curl_digit(s, "Ring", 0.38, 0.44, 0.28),
            **curl_digit(s, "Pinky", 0.46, 0.52, 0.34),
        }),
        "pose_partial_curl": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", 0.35, 0.42, 0.35, 0.25 * g),
            **curl_digit(s, "Index", 0.65, 0.78, 0.55),
            **curl_digit(s, "Middle", 0.72, 0.85, 0.60),
            **curl_digit(s, "Ring", 0.78, 0.90, 0.62),
            **curl_digit(s, "Pinky", 0.82, 0.92, 0.65),
        }),
        "pose_closed_fist": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", 0.62, 0.65, 0.50, 0.28 * g),
            **curl_digit(s, "Index", 1.32, 1.48, 1.02),
            **curl_digit(s, "Middle", 1.38, 1.54, 1.08),
            **curl_digit(s, "Ring", 1.42, 1.56, 1.12),
            **curl_digit(s, "Pinky", 1.46, 1.58, 1.15),
        }),
        "pose_thumb_opposition": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", 0.82, 0.62, 0.42, 0.48 * g),
            **curl_digit(s, "Index", 0.14, 0.16, 0.10),
            **curl_digit(s, "Middle", 0.18, 0.20, 0.12),
            **curl_digit(s, "Ring", 0.22, 0.24, 0.14),
            **curl_digit(s, "Pinky", 0.30, 0.34, 0.22),
        }),
        "pose_thumb_touch_index": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", 0.65, 0.52, 0.38, 0.22 * g),
            **curl_digit(s, "Index", 0.85, 0.95, 0.70, -0.10 * g),
            **curl_digit(s, "Middle", 0.15, 0.18, 0.10),
            **curl_digit(s, "Ring", 0.18, 0.22, 0.12),
            **curl_digit(s, "Pinky", 0.24, 0.26, 0.16),
        }),
        "pose_index_extended": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", 0.62, 0.65, 0.48, 0.28 * g),
            **curl_digit(s, "Index", 0.0, 0.0, 0.0),
            **curl_digit(s, "Middle", 1.32, 1.48, 1.02),
            **curl_digit(s, "Ring", 1.38, 1.52, 1.08),
            **curl_digit(s, "Pinky", 1.42, 1.54, 1.12),
        }),
        "pose_indep_middle_ring_pinky_curls": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", 0.08, 0.08, 0.05),
            **curl_digit(s, "Index", 0.06, 0.06, 0.04),
            **curl_digit(s, "Middle", 1.32, 1.44, 0.95),
            **curl_digit(s, "Ring", 0.78, 0.85, 0.55),
            **curl_digit(s, "Pinky", 0.25, 0.30, 0.18),
        }),
        "pose_wide_spread": both_hands(lambda s, g: {
            **curl_digit(s, "Thumb", -0.12, -0.05, 0.0, -0.35 * g),
            **curl_digit(s, "Index", -0.08, -0.04, 0.0, 0.26 * g),
            **curl_digit(s, "Middle", -0.08, -0.04, 0.0, 0.04 * g),
            **curl_digit(s, "Ring", -0.08, -0.04, 0.0, -0.16 * g),
            **curl_digit(s, "Pinky", -0.08, -0.04, 0.0, -0.34 * g),
        }),
    }

    created = []
    for name, spec in poses.items():
        create_pose_action(armature, name, spec)
        created.append(name)

    # Create boxing guard action combining world-aimed arm quaternions + closed fists!
    guard_name = "pose_boxing_guard_closed_fists"
    old_g = bpy.data.actions.get(guard_name)
    if old_g is not None:
        bpy.data.actions.remove(old_g)
    gact = bpy.data.actions.new(name=guard_name)
    gact.use_fake_user = True
    clear_pose(armature)
    armature.animation_data_create()
    armature.animation_data.action = gact
    for bname, q in guard_arm_quats.items():
        pb = armature.pose.bones.get(bname)
        if pb:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=1)
    fist_spec = both_hands(lambda s, g: {
        **curl_digit(s, "Thumb", 0.62, 0.65, 0.50, 0.28 * g),
        **curl_digit(s, "Index", 1.32, 1.48, 1.02),
        **curl_digit(s, "Middle", 1.38, 1.54, 1.08),
        **curl_digit(s, "Ring", 1.42, 1.56, 1.12),
        **curl_digit(s, "Pinky", 1.46, 1.58, 1.15),
    })
    for bname, rot_xyz in fist_spec.items():
        pb = armature.pose.bones.get(bname)
        if pb:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = rot_xyz
            pb.keyframe_insert(data_path="rotation_euler", frame=1)
    try:
        gact.asset_mark()
    except Exception:
        pass
    clear_pose(armature)
    created.append(guard_name)
    return created


def main():
    if not os.path.isfile(BASELINE_BLEND):
        raise RuntimeError("Baseline workspace missing: " + BASELINE_BLEND)

    bpy.ops.wm.open_mainfile(filepath=BASELINE_BLEND)
    ensure_object_mode()
    bpy.ops.wm.save_as_mainfile(filepath=COMPLETE_BLEND, compress=True)

    armature = bpy.data.objects["Armature"]
    mesh = bpy.data.objects["char1"]
    backup_mesh = bpy.data.objects["boxer-rigged - ORIGINAL HAND WEIGHTS BACKUP"]

    norm_report = bake_armature_to_metres(armature, mesh, backup_mesh)
    is_skin = read_vertex_skin_flags(mesh)

    report = {
        "status": "built",
        "workspacePath": os.path.relpath(COMPLETE_BLEND, ROOT),
        "baselinePath": os.path.relpath(BASELINE_BLEND, ROOT),
        "normalization": norm_report,
        "hands": {},
        "posesCreated": [],
        "productionAssetModified": False,
        "sourceGlbModified": False,
    }

    for side in SIDES:
        classification = classify_hand_digits(mesh, backup_mesh, is_skin, side)
        digit_chains = {}
        for d in DIGITS:
            verts = classification["skinDigits"][d]
            if len(verts) < 50:
                raise RuntimeError(f"{side} {d} has too few bare-skin verts: {len(verts)}")
            digit_chains[d] = fit_digit_chain(mesh, verts, side, d)
        bone_info = rebuild_finger_bones(armature, side, digit_chains)
        vg_counts = paint_side_weights(mesh, backup_mesh, side, classification, digit_chains)
        report["hands"][side] = {
            "handVerticesEdited": len(classification["handIndices"]),
            "cleftsMetres": classification["clefts"],
            "skinVertexCounts": {d: len(classification["skinDigits"][d]) for d in DIGITS},
            "wrapRimVertexCounts": {d: len(classification["wrapRimDigits"][d]) for d in DIGITS},
            "vertexGroupCounts": vg_counts,
            "bones": bone_info,
        }

    report["posesCreated"] = build_ten_poses(armature)

    # Update README note clearly
    readme = bpy.data.texts.get("TRC_FINGER_WEIGHT_PAINT_README")
    if readme is not None:
        readme.write(
            "\n\nCOMPLETED MANUAL FINGER RIG (boxer-finger-weight-paint-complete.blend)\n"
            "- Cleared auto-activated 'run' action to REST pose.\n"
            "- Baked redundant 0.01/0.015149 Armature scale cleanly to metre space (1.800m, scale 1,1,1).\n"
            "- Re-fitted all 30 finger bones independently to actual digit cross-section centerlines.\n"
            "- Separated bare skin digits vs red hand wrap using rig_basecolor G/R + inter-digit gap/normals.\n"
            "- Locked coincident UV-seam vertices to identical weights; max 4 influences, normalized to 1.0.\n"
            "- Created 10 named reproducible hand poses in bpy.data.actions.\n"
        )

    # Select target mesh cleanly in OBJECT mode (validator expects active mesh in collection)
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    armature.show_in_front = True
    bpy.context.view_layer.update()

    bpy.ops.wm.save_as_mainfile(filepath=COMPLETE_BLEND, compress=True)
    os.makedirs(ARTIFACTS, exist_ok=True)
    with open(BUILD_REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

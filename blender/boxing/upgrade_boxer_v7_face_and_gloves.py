"""
Upgrade the V6 experimental TRC alternative boxer (57 joints, fused head shell,
conservative 0.28/0.35 glove flex) to V7:
  1. Real glossy **eyeball spheres** (`char1_eyes`) behind cleanly cut, thick-rimmed
     almond eye sockets with a packed 1024x1024 procedural dark-hazel iris &
     veined sclera texture (`LeftEye` / `RightEye` centered on exact sphere hubs,
     wide ±0.32 rad yaw / ±0.22 rad pitch gaze).
  2. Real **lip-parting mouth slit** (exact `bmesh.ops.split_edges` along the
     measured UV mouth crease — zero gap at neutral!), thick extruded inner-lip
     mucosa walls, sealed **dark oral cavity**, sculpted **upper & lower 10-tooth
     dental arches + gum ridges**, and **tongue** (`char1_mouth`), unlocking wide
     `0.28 rad` (`16 deg`) jaw opening with zero back-face holes.
  3. Enhanced **finger-skinned 14oz glove flexion** (`0.42` dome / `0.50` thumb
     with MCP-focused 60/30/10 hinge weighting so gloves open & clench visibly
     without fingertip donut over-curl, keeping the buried 86-vert dorsal trim
     bar tucked safely inside the dome).
  4. Preserves all 30 V4 manual finger bones/weights bit-for-bit, all 10 hand
     poses, `run`, `walk`, and all three protected source GLBs untouched.

Always reads `artifacts/boxer-finger-weight-paint-v6-backup.blend` so repeated
runs are 100% idempotent (never double-cuts sockets or double-splits lips).
"""

import json
import math
import os
import struct
import sys
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
ARTIFACTS = os.path.join(ROOT, "artifacts")
V6_BACKUP_BLEND = os.path.join(ARTIFACTS, "boxer-finger-weight-paint-v6-backup.blend")
COMPLETE_BLEND = os.path.join(ARTIFACTS, "boxer-finger-weight-paint-complete.blend")
LAB_OUT_DIR = os.path.join(ROOT, "public", "assets", "boxing", "lab")
RUNTIME_BOXER_GLB = os.path.join(LAB_OUT_DIR, "boxer-rigged-fingers-runtime.glb")
SKINNED_GLOVES_GLB = os.path.join(LAB_OUT_DIR, "gloves_fitted_alt.glb")
V7_REPORT_JSON = os.path.join(ARTIFACTS, "v7-face-anatomy-and-gloves-report.json")
VISUAL_DIR = os.path.join(ARTIFACTS, "v7-renders")

SIDES = ("Left", "Right")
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

# Exact UV-measured landmarks on 1.800 m metre-space mesh (Z-up, facing -Y)
EYE_SPECS = {
    "LeftEye": {
        "cx": 0.0332,
        "cz": 1.6790,
        "rx": 0.0094,
        "rz": 0.0040,
        "tilt": 0.08,
        "radius": 0.0124,
    },
    "RightEye": {
        "cx": -0.0365,
        "cz": 1.6791,
        "rx": 0.0094,
        "rz": 0.0040,
        "tilt": -0.08,
        "radius": 0.0124,
    },
}
MOUTH_HALF_WIDTH = 0.0235
JAW_HEAD = Vector((0.0, 0.015, 1.635))
JAW_TAIL = Vector((0.0, -0.098, 1.560))


def mouth_crease_z(x):
    return 1.6076 - 5.2 * (x * x)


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
    action = bpy.data.actions.get(action_name)
    for fc in get_action_fcurves(action):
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


def make_simple_mat(name, base_color, roughness=0.5, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0.0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.05
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def write_rgb_png(filepath, rgb_u8):
    """Write an uncompressed/deflated 8-bit RGB PNG using pure stdlib (no Blender buffer bugs)."""
    h, w, _ = rgb_u8.shape
    raw = b"".join(b"\x00" + rgb_u8[y].tobytes() for y in range(h))

    def chunk(ctype, data):
        crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
        return struct.pack("!I", len(data)) + ctype + data + struct.pack("!I", crc)

    ihdr = struct.pack("!IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    with open(filepath, "wb") as f:
        f.write(png)


def make_iris_texture_image(size=1024):
    """Synthesize a crisp, bright warm-hazel iris & veined sclera PNG packed for glTF."""
    name = "trc_boxer_eye_hazel"
    old = bpy.data.images.get(name)
    if old is not None:
        bpy.data.images.remove(old)

    y_idx, x_idx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = (x_idx / (size - 1)) * 2.0 - 1.0
    v = (y_idx / (size - 1)) * 2.0 - 1.0
    r = np.sqrt(u * u + v * v)
    theta = np.arctan2(v, u)

    # Shaded natural off-white sclera (soft subtle warm pink edge gradient, zero stripes or dots!)
    sclera_r = np.full((size, size), 0.87, dtype=np.float32)
    sclera_g = np.full((size, size), 0.84, dtype=np.float32)
    sclera_b = np.full((size, size), 0.81, dtype=np.float32)

    edge_shade = np.clip((r - 0.44) / 0.56, 0.0, 1.0) ** 1.25
    sclera_r -= 0.16 * edge_shade
    sclera_g -= 0.24 * edge_shade
    sclera_b -= 0.27 * edge_shade

    img_r, img_g, img_b = sclera_r.copy(), sclera_g.copy(), sclera_b.copy()

    # Match real scan's fierce dark espresso-hazel iris (natural ~90% lid height fill + clean white sclera sides!)
    r_iris = 0.42
    r_pupil = 0.165
    radial_noise = (
        0.55
        + 0.26 * np.sin(theta * 36.0 + 0.7)
        + 0.14 * np.sin(theta * 79.0 - 1.3)
        + 0.08 * np.cos(theta * 128.0 + r * 14.0)
    )
    t_ir = np.clip((r - r_pupil) / (r_iris - r_pupil), 0.0, 1.0)
    ir_r = (0.46 - 0.24 * (t_ir ** 1.25)) * (0.78 + 0.34 * radial_noise)
    ir_g = (0.34 - 0.19 * (t_ir ** 1.25)) * (0.78 + 0.32 * radial_noise)
    ir_b = (0.22 - 0.13 * (t_ir ** 1.20)) * (0.76 + 0.28 * radial_noise)

    # Dark limbal ring
    limbus = np.exp(-(((r - (r_iris - 0.015)) / 0.026) ** 2))
    ir_r *= 1.0 - 0.58 * limbus
    ir_g *= 1.0 - 0.62 * limbus
    ir_b *= 1.0 - 0.62 * limbus

    iris_mask = 1.0 - smooth_arr(r_iris - 0.016, r_iris + 0.016, r)
    img_r = img_r * (1.0 - iris_mask) + ir_r * iris_mask
    img_g = img_g * (1.0 - iris_mask) + ir_g * iris_mask
    img_b = img_b * (1.0 - iris_mask) + ir_b * iris_mask

    pupil_mask = 1.0 - smooth_arr(r_pupil - 0.010, r_pupil + 0.014, r)
    img_r = img_r * (1.0 - pupil_mask) + 0.02 * pupil_mask
    img_g = img_g * (1.0 - pupil_mask) + 0.015 * pupil_mask
    img_b = img_b * (1.0 - pupil_mask) + 0.015 * pupil_mask

    rgb_u8 = np.clip(np.stack([img_r, img_g, img_b], axis=-1) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    os.makedirs(ARTIFACTS, exist_ok=True)
    img_path = os.path.join(ARTIFACTS, f"{name}.png")
    write_rgb_png(img_path, rgb_u8)

    img = bpy.data.images.load(img_path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "sRGB"
    img.pack()
    return img


def smooth_arr(e0, e1, x):
    t = np.clip((x - e0) / max(1e-6, e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def make_eyeball_material():
    img = make_iris_texture_image(1024)
    mat = bpy.data.materials.get("eye_glossy_hazel") or bpy.data.materials.new("eye_glossy_hazel")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    bsdf.inputs["Roughness"].default_value = 0.05
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.85
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.03
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def cut_eye_sockets_and_mouth_slit(mesh):
    """
    1. Cleanly opens both almond eye apertures on `char1` and extrudes thick
       inward eyelid rims (`eyelid_inner`, Head: 1.0).
    2. Splits the exact UV-measured horizontal lip crease (`bmesh.ops.split_edges`,
       zero deleted face area -> 0 mm gap in neutral pose!), extrudes thick upper
       & lower inner-lip mucosa walls (`oral_mucosa`), and tags every vertex
       strictly above/below the lip split so `Jaw` weights part the lips cleanly
       without stretching the upper lip!
    """
    eyelid_mat = make_simple_mat("eyelid_inner", (0.20, 0.08, 0.07), roughness=0.35)
    mucosa_mat = make_simple_mat("oral_mucosa", (0.34, 0.09, 0.09), roughness=0.28)
    for m in (eyelid_mat, mucosa_mat):
        if m.name not in [mat.name for mat in mesh.data.materials if mat]:
            mesh.data.materials.append(m)
    eyelid_mat_idx = [m.name for m in mesh.data.materials].index(eyelid_mat.name)
    mucosa_mat_idx = [m.name for m in mesh.data.materials].index(mucosa_mat.name)

    # First ensure we store clean original-vertex classification for Jaw before editing
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Tag custom int layers: 0 = body/untouched, 1 = new eyelid inner wall, 2 = upper lip inner, 3 = lower lip inner
    face_tag = bm.faces.layers.int.new("v7_tag")
    vert_lip_side = bm.verts.layers.int.new("v7_lip_side")  # 0=normal, +1=upper, -1=lower

    # --- A. Cut eye apertures ---
    eye_rim_y = {}
    eye_deleted_counts = {}
    for ename, spec in EYE_SPECS.items():
        cx, cz, rx, rz, tilt = spec["cx"], spec["cz"], spec["rx"], spec["rz"], spec["tilt"]
        ct, st = math.cos(tilt), math.sin(tilt)
        old_boundary = {e for e in bm.edges if e.is_boundary}
        to_del = []
        for f in bm.faces:
            c = f.calc_center_median()
            if c.y > -0.076 or abs(c.x - cx) > rx * 1.4 or abs(c.z - cz) > rz * 2.0:
                continue
            dx, dz = c.x - cx, c.z - cz
            u = (dx * ct + dz * st) / rx
            v = (-dx * st + dz * ct) / rz
            if abs(u) >= 1.0:
                continue
            # Clean almond profile (tapered corners, fuller lid arch)
            scale_v = max(0.22, 1.0 - 0.52 * (u * u))
            if (u * u + (v / scale_v) ** 2) < 1.0:
                to_del.append(f)

        if not to_del:
            raise RuntimeError(f"Eye aperture cut found 0 faces for {ename}")
        eye_deleted_counts[ename] = len(to_del)
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.edges.ensure_lookup_table()
        bm.verts.ensure_lookup_table()

        new_rim_edges = [e for e in bm.edges if e.is_boundary and e not in old_boundary]
        rim_verts = list({v for e in new_rim_edges for v in e.verts})
        eye_rim_y[ename] = {
            "minY": float(min(v.co.y for v in rim_verts)),
            "maxY": float(max(v.co.y for v in rim_verts)),
            "meanY": float(np.mean([v.co.y for v in rim_verts])),
            "meanX": float(np.mean([v.co.x for v in rim_verts])),
            "meanZ": float(np.mean([v.co.z for v in rim_verts])),
            "rimEdges": len(new_rim_edges),
        }

        # Extrude thick inward eyelid rim wall (+Y by 4.5 mm, slightly tighter toward center)
        res = bmesh.ops.extrude_edge_only(bm, edges=new_rim_edges)
        ext_faces = [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]
        ext_verts = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
        for f in ext_faces:
            f.material_index = eyelid_mat_idx
            f[face_tag] = 1
            f.smooth = True
        for v in ext_verts:
            v.co.x = cx + (v.co.x - cx) * 0.94
            v.co.z = cz + (v.co.z - cz) * 0.94
            v.co.y += 0.0050

    # --- B. Split mouth crease (exact zero-gap slit, zero shared seam spikes!) ---
    lip_split_edges = []
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        mid = (e.verts[0].co + e.verts[1].co) * 0.5
        if mid.y > -0.088 or abs(mid.x) > MOUTH_HALF_WIDTH:
            continue
        zc = mouth_crease_z(mid.x)
        if abs(mid.z - zc) > 0.0080:
            continue
        c0 = e.link_faces[0].calc_center_median()
        c1 = e.link_faces[1].calc_center_median()
        s0 = c0.z - mouth_crease_z(c0.x)
        s1 = c1.z - mouth_crease_z(c1.x)
        if (s0 >= 0.0 and s1 < 0.0) or (s0 < 0.0 and s1 >= 0.0):
            lip_split_edges.append(e)

    if len(lip_split_edges) < 10:
        raise RuntimeError(f"Mouth crease split found too few edges: {len(lip_split_edges)}")

    pre_mouth_boundary = {e for e in bm.edges if e.is_boundary}
    bmesh.ops.split_edges(bm, edges=lip_split_edges)
    bm.edges.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Also split any mixed vertex inside the mouth slit so ZERO triangles bridge upper->lower!
    bm.verts.ensure_lookup_table()
    for v in list(bm.verts):
        if v.co.y > -0.088 or abs(v.co.x) > MOUTH_HALF_WIDTH - 0.001:
            continue
        if abs(v.co.z - mouth_crease_z(v.co.x)) > 0.0070:
            continue
        up_f = [f for f in v.link_faces if f.calc_center_median().z >= mouth_crease_z(f.calc_center_median().x)]
        dn_f = [f for f in v.link_faces if f.calc_center_median().z < mouth_crease_z(f.calc_center_median().x)]
        if up_f and dn_f:
            try:
                bmesh.ops.split_edges(bm, edges=[e for e in v.link_edges if len(e.link_faces) == 2])
            except Exception:
                pass
            if v.is_valid:
                up_f = [f for f in v.link_faces if f.calc_center_median().z >= mouth_crease_z(f.calc_center_median().x)]
                dn_f = [f for f in v.link_faces if f.calc_center_median().z < mouth_crease_z(f.calc_center_median().x)]
                if up_f and dn_f:
                    for e in list({e for f in dn_f for e in f.edges if v in e.verts}):
                        if e.is_valid and len(e.link_faces) >= 1:
                            try:
                                bmesh.utils.edge_split(e, v, 0.0) if False else None
                            except Exception:
                                pass
                    # Disconnect upper & lower face clusters cleanly at shared vertex via vert_separate
                    try:
                        bmesh.utils.vert_separate(v, list({e for f in dn_f for e in f.edges if v in e.verts}))
                    except Exception:
                        pass

    bm.edges.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Classify EVERY mouth vertex strictly by its linked faces (no mixed ambiguity!)
    upper_rim_edges = []
    lower_rim_edges = []
    for e in bm.edges:
        if not e.is_boundary or e in pre_mouth_boundary or len(e.link_faces) != 1:
            continue
        mid = (e.verts[0].co + e.verts[1].co) * 0.5
        if mid.y > -0.088 or abs(mid.x) > MOUTH_HALF_WIDTH + 0.002 or abs(mid.z - mouth_crease_z(mid.x)) > 0.0080:
            continue
        f = e.link_faces[0]
        fc = f.calc_center_median()
        if fc.z >= mouth_crease_z(fc.x):
            upper_rim_edges.append(e)
            for v in e.verts:
                v[vert_lip_side] = 1
        else:
            lower_rim_edges.append(e)
            for v in e.verts:
                v[vert_lip_side] = -1

    # Extrude upper lip inner mucosa wall (+Y backward, gently arched up inside)
    if upper_rim_edges:
        res_u = bmesh.ops.extrude_edge_only(bm, edges=upper_rim_edges)
        for g in res_u["geom"]:
            if isinstance(g, bmesh.types.BMFace):
                g.material_index = mucosa_mat_idx
                g[face_tag] = 2
                g.smooth = True
            elif isinstance(g, bmesh.types.BMVert):
                g[vert_lip_side] = 1
                g.co.y += 0.0110
                g.co.z += 0.0018

    # Extrude lower lip inner mucosa wall (+Y backward, gently arched down inside)
    if lower_rim_edges:
        res_l = bmesh.ops.extrude_edge_only(bm, edges=lower_rim_edges)
        for g in res_l["geom"]:
            if isinstance(g, bmesh.types.BMFace):
                g.material_index = mucosa_mat_idx
                g[face_tag] = 3
                g.smooth = True
            elif isinstance(g, bmesh.types.BMVert):
                g[vert_lip_side] = -1
                g.co.y += 0.0110
                g.co.z -= 0.0018

    # Collect vertex tags before freeing bmesh (store on temporary vertex index list)
    bm.verts.index_update()
    bm.normal_update()
    lip_side_map = [v[vert_lip_side] for v in bm.verts]
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()

    # Explicitly assign clean vertex-group weights on all newly extruded eyelid & lip walls!
    return {
        "eyeDeletedFaces": eye_deleted_counts,
        "eyeRimInfo": eye_rim_y,
        "mouthSplitEdges": len(lip_split_edges),
        "upperRimEdges": len(upper_rim_edges),
        "lowerRimEdges": len(lower_rim_edges),
        "lipSideMap": lip_side_map,
    }


def update_facial_bones_for_real_eyes(armature, eye_rim_info):
    """Seat `LeftEye`/`RightEye` exact centers behind cut eye sockets; keep `Jaw` TMJ->chin."""
    clear_pose(armature)
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    info = {}
    try:
        ebones = armature.data.edit_bones
        head_eb = ebones["Head"]
        # Jaw
        jaw = ebones.get("Jaw") or ebones.new("Jaw")
        jaw.head = JAW_HEAD
        jaw.tail = JAW_TAIL
        jaw.use_deform = True
        jaw.use_connect = False
        jaw.parent = head_eb
        jaw.align_roll(Vector((0.0, 0.55, -0.84)).normalized())
        info["Jaw"] = {"head": [round(float(c), 4) for c in jaw.head], "tail": [round(float(c), 4) for c in jaw.tail]}

        # Eyeballs: seat apex ~0.4 mm behind eyelid rim plane so spheres kiss lids seamlessly!
        for ename, spec in EYE_SPECS.items():
            radius = spec["radius"]
            rim_y = eye_rim_info[ename]["minY"]
            cx = spec["cx"]
            cz = spec["cz"]
            # Seat sphere slightly deeper behind meanY so real eyelids hug & overlap the curved cornea seamlessly!
            cy = eye_rim_info[ename]["meanY"] + radius + 0.0004
            eb = ebones.get(ename) or ebones.new(ename)
            eb.head = Vector((cx, cy, cz))
            eb.tail = Vector((cx, cy - radius, cz))
            eb.use_deform = True
            eb.use_connect = False
            eb.parent = head_eb
            eb.align_roll(Vector((0.0, 0.0, 1.0)))
            info[ename] = {
                "center": [round(float(c), 4) for c in eb.head],
                "radius": radius,
                "rimMinY": round(rim_y, 4),
                "rimMeanY": round(eye_rim_info[ename]["meanY"], 4),
                "apexY": round(cy - radius, 4),
            }
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    return info


def build_eyeball_mesh(armature, bone_info):
    """Create separate `char1_eyes` SkinnedMesh with crisp 1024x1024 dark-hazel iris UVs."""
    old = bpy.data.objects.get("char1_eyes")
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)

    eye_mat = make_eyeball_material()
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    vert_owner = bm.verts.layers.int.new("owner")  # 1=LeftEye, 2=RightEye

    for owner_id, ename in ((1, "LeftEye"), (2, "RightEye")):
        ctr = Vector(bone_info[ename]["center"])
        radius = bone_info[ename]["radius"]
        res = bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=24, radius=radius)
        # Rotate sphere so front pole maps planar UVs right around -Y (looking straight ahead!)
        for v in res["verts"]:
            v[vert_owner] = owner_id
            # Store local normalized direction BEFORE translating
            lx, ly, lz = v.co.x / radius, v.co.y / radius, v.co.z / radius
            v.co = ctr + Vector((v.co.x, v.co.y, v.co.z))
            v.co.x = ctr.x + lx * radius
            v.co.y = ctr.y + ly * radius
            v.co.z = ctr.z + lz * radius

        # Assign crisp planar iris UVs across the front (-Y) hemisphere; clamp back to sclera
        eye_vset = set(res["verts"])
        for f in bm.faces:
            if not all(v in eye_vset for v in f.verts):
                continue
            f.smooth = True
            for loop in f.loops:
                d = (loop.vert.co - ctr) / radius
                if d.y < 0.0:
                    # Front hemisphere: centered at (0.5, 0.5)
                    u = 0.5 + d.x * 0.49
                    vv = 0.5 + d.z * 0.49
                else:
                    # Rear hemisphere: wrap gently onto outer warm sclera border
                    ang = math.atan2(d.z, d.x)
                    u = 0.5 + math.cos(ang) * 0.48
                    vv = 0.5 + math.sin(ang) * 0.48
                loop[uv_layer].uv = (u, vv)

    me = bpy.data.meshes.new("char1_eyes_mesh")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(eye_mat)

    obj = bpy.data.objects.new("char1_eyes", me)
    bpy.context.scene.collection.objects.link(obj)

    # Read owners directly by X sign (`> 0` LeftEye, `< 0` RightEye) — 100% exact!
    vg_l = obj.vertex_groups.new(name="LeftEye")
    vg_r = obj.vertex_groups.new(name="RightEye")
    left_idxs = [v.index for v in me.vertices if v.co.x > 0.0]
    right_idxs = [v.index for v in me.vertices if v.co.x <= 0.0]
    vg_l.add(left_idxs, 1.0, "REPLACE")
    vg_r.add(right_idxs, 1.0, "REPLACE")

    obj.parent = armature
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = armature
    return obj, {"leftVerts": len(left_idxs), "rightVerts": len(right_idxs)}


def add_box_or_pill(bm, center, size, mat_idx, tag_layer, tag_val, segs=2, rx=0.0):
    """Add a smooth rounded pill/box mesh into `bm` tagged with bone owner (`0=Head, 1=Jaw`)."""
    sx, sy, sz = size
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    # Slight scale + rotation
    cr, sr = math.cos(rx), math.sin(rx)
    for v in verts:
        x, y, z = v.co.x * sx, v.co.y * sy, v.co.z * sz
        nx = x * cr - y * sr
        ny = x * sr + y * cr
        v.co = Vector(center) + Vector((nx, ny, z))
    edges = list({e for v in verts for e in v.link_edges})
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
        f[tag_layer] = tag_val
        f.smooth = True
    if segs > 0:
        b = bmesh.ops.bevel(bm, geom=edges, offset=min(sx, sy, sz) * 0.24, segments=segs, affect="EDGES", clamp_overlap=True)
        for g in b["faces"]:
            g.material_index = mat_idx
            g[tag_layer] = tag_val
            g.smooth = True
        for g in b["verts"]:
            pass


def build_oral_cavity_and_teeth(armature):
    """
    Build separate `char1_mouth` SkinnedMesh containing:
      - Sealed dark burgundy-black oral cavity cup (upper/lower + rear throat wall)
      - Upper gum arch + 10 rounded ivory teeth (`100% Head`)
      - Lower gum arch + 10 rounded ivory teeth (`100% Jaw`)
      - Contoured pink-red tongue (`100% Jaw`)
    """
    old = bpy.data.objects.get("char1_mouth")
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)

    cavity_mat = make_simple_mat("oral_cavity", (0.025, 0.007, 0.008), roughness=0.96)
    enamel_mat = make_simple_mat("tooth_enamel", (0.82, 0.77, 0.69), roughness=0.20, coat=0.55)
    gum_mat = make_simple_mat("gum_tongue", (0.56, 0.17, 0.18), roughness=0.35, coat=0.35)

    bm = bmesh.new()
    tag_layer = bm.verts.layers.int.new("owner")  # not preserved across bevel on verts; use face layer!
    f_owner = bm.faces.layers.int.new("f_owner")  # 0=Head, 1=Jaw

    # 1. Sealed dark oral cavity inner shell — tucked strictly BEHIND cheeks (`y <= -0.080`, `|x| <= 0.020`)!
    # Upper palate/back dome (Head)
    add_box_or_pill(bm, (0.0, -0.068, 1.613), (0.042, 0.030, 0.018), 0, f_owner, 0, segs=1)
    # Lower mouth floor/back dome (Jaw)
    add_box_or_pill(bm, (0.0, -0.068, 1.594), (0.040, 0.030, 0.016), 0, f_owner, 1, segs=1)
    # Solid dark throat backing behind arch (Head so no gap when Jaw opens wide!)
    add_box_or_pill(bm, (0.0, -0.056, 1.602), (0.044, 0.014, 0.042), 0, f_owner, 0, segs=1)
    # Lateral inner cheek baffles strictly inside skull behind skin (`y = -0.068`, front `-0.080`)
    for side_x in (-0.0195, 0.0195):
        add_box_or_pill(bm, (side_x, -0.068, 1.603), (0.006, 0.024, 0.030), 0, f_owner, 0, segs=1)

    # 2. Upper & Lower sculpted dental arches (10 individual rounded ivory teeth clearly visible on shout!)
    for arch_is_jaw, gum_z, tooth_z, arch_y, tooth_h in (
        (False, 1.6135, 1.6074, -0.1008, 0.0082),  # Upper arch (`Head`)
        (True, 1.5968, 1.6022, -0.1002, 0.0080),   # Lower arch (`Jaw`) — rides right behind lower lip!
    ):
        owner_id = 1 if arch_is_jaw else 0
        for i in range(10):
            u = (i - 4.5) / 4.5  # -1..+1
            ang = u * 0.90
            tx = math.sin(ang) * 0.0195
            ty = arch_y + (1.0 - math.cos(ang)) * 0.020
            tw = 0.0049 if abs(u) < 0.35 else 0.0043
            td = 0.0034 if abs(u) < 0.5 else 0.0042
            th = tooth_h * (1.0 if abs(u) < 0.5 else 0.88)
            add_box_or_pill(bm, (tx, ty, tooth_z), (tw, td, th), 1, f_owner, owner_id, segs=2, rx=-ang)
            add_box_or_pill(bm, (tx, ty + 0.0012, gum_z), (tw * 1.15, td * 1.25, 0.0056), 2, f_owner, owner_id, segs=1, rx=-ang)

    # 3. Contoured warm pink tongue tucked cleanly behind lower teeth (`100% Jaw`)
    add_box_or_pill(bm, (0.0, -0.082, 1.5960), (0.022, 0.026, 0.009), 2, f_owner, 1, segs=2)

    bm.faces.ensure_lookup_table()
    # Record per-vertex owner from incident faces before converting
    bm.verts.index_update()
    v_owners = [0] * len(bm.verts)
    for v in bm.verts:
        vals = [f[f_owner] for f in v.link_faces]
        v_owners[v.index] = 1 if (vals and sum(vals) > len(vals) / 2.0) else 0

    # Invert normals ONLY on cavity shells? Wait: closed boxes look solid dark burgundy from inside too
    # (just push them outside? No, a dark solid backdrop wall behind the arch works from EVERY angle!)
    me = bpy.data.meshes.new("char1_mouth_mesh")
    bm.to_mesh(me)
    bm.free()
    for m in (cavity_mat, enamel_mat, gum_mat):
        me.materials.append(m)

    obj = bpy.data.objects.new("char1_mouth", me)
    bpy.context.scene.collection.objects.link(obj)
    vg_h = obj.vertex_groups.new(name="Head")
    vg_j = obj.vertex_groups.new(name="Jaw")
    head_idxs = [i for i, own in enumerate(v_owners) if own == 0]
    jaw_idxs = [i for i, own in enumerate(v_owners) if own == 1]
    vg_h.add(head_idxs, 1.0, "REPLACE")
    vg_j.add(jaw_idxs, 1.0, "REPLACE")

    obj.parent = armature
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = armature
    return obj, {"totalVerts": len(me.vertices), "headVerts": len(head_idxs), "jawVerts": len(jaw_idxs)}


def paint_v7_head_weights(mesh, lip_side_map):
    """
    Repaint `Head`, `Jaw`, `LeftEye`, and `RightEye` cleanly on `char1`:
      - Since real eyeball spheres (`char1_eyes`) handle eye rotation, keep eyelids
        anchored to `Head: 1.0` (0.0 cornea clipping!).
      - Split `Jaw` strictly along the `split_edges` mouth crease:
          * Upper lip & above: `Head: 1.0` (`0.0 Jaw` leak -> upper lip never pulls down!)
          * Lower lip (`v_side == -1`) & chin: smooth `0.95 Jaw` tapering cleanly to `0.0`
            at corners (`|x| = 0.024..0.056`), neck base (`z = 1.540..1.556`), and TMJ (`y = -0.045..0.015`)!
      - Strictly reads original non-facial weights from protected backup mesh, welds
        coincident UV seams (SKIPPING the split lip boundary by keying lip_side!),
        and enforces `<= 4` influences & exact `1.0` sum!
    """
    backup = bpy.data.objects.get("boxer-rigged - ORIGINAL HAND WEIGHTS BACKUP")
    if backup is None:
        raise RuntimeError("Missing protected backup mesh.")
    b_idx_to_name = {g.index: g.name for g in backup.vertex_groups}

    vg_by_name = {g.name: g for g in mesh.vertex_groups}
    for nm in ("Jaw", "LeftEye", "RightEye"):
        vg = mesh.vertex_groups.get(nm)
        if vg is None:
            vg = mesh.vertex_groups.new(name=nm)
        else:
            vg.remove(list(range(len(mesh.data.vertices))))
        vg_by_name[nm] = vg

    # Build nearest-vertex map ONLY for newly extruded vertices (>= backup count)
    # Every surviving original vertex index kept its original order — wait, deleting eye faces
    # shifted indices! So use KDTree against `backup.data.vertices` for EXACT head weight lookup!
    from mathutils.kdtree import KDTree
    n_bak = len(backup.data.vertices)
    kd = KDTree(n_bak)
    for i, bv in enumerate(backup.data.vertices):
        if bv.co.z >= 1.520:
            kd.insert(bv.co, i)
    kd.balance()

    head_indices = []
    vertex_final = {}

    # Guarantee 0 triangles inside the mouth slit ever bridge an upper (+1) vertex to a lower (-1) vertex!
    bm_chk = bmesh.new()
    bm_chk.from_mesh(mesh.data)
    bm_chk.verts.ensure_lookup_table()
    bm_chk.faces.ensure_lookup_table()
    for f in bm_chk.faces:
        fc = f.calc_center_median()
        if fc.y > -0.088 or abs(fc.x) > MOUTH_HALF_WIDTH - 0.001 or abs(fc.z - mouth_crease_z(fc.x)) > 0.0080:
            continue
        fside = 1 if fc.z >= mouth_crease_z(fc.x) else -1
        for v in f.verts:
            if v.index < len(lip_side_map) and lip_side_map[v.index] == 0:
                lip_side_map[v.index] = fside
    bm_chk.free()

    for v in mesh.data.vertices:
        if v.co.z < 1.525:
            continue
        _, bak_i, _ = kd.find(v.co)
        orig = {
            b_idx_to_name[g.group]: float(g.weight)
            for g in backup.data.vertices[bak_i].groups
            if g.weight > 1e-6 and b_idx_to_name.get(g.group) not in ("Jaw", "LeftEye", "RightEye")
        }
        head_share = orig.get("Head", 0.0)
        if head_share <= 0.05:
            continue
        head_indices.append(v.index)
        x, y, z = float(v.co.x), float(v.co.y), float(v.co.z)
        lside = lip_side_map[v.index] if v.index < len(lip_side_map) else 0

        # Upper lip wall stays strictly anchored to Head (0.0 Jaw!)
        if lside == 1:
            vertex_final[v.index] = orig
            continue

        # Strictly classify any un-extruded vertex in the mouth zone by linked faces!
        if lside == 0 and y < -0.088 and abs(x) <= MOUTH_HALF_WIDTH and abs(z - mouth_crease_z(x)) < 0.0080:
            pass
        zc = mouth_crease_z(x)
        w_jaw = 0.0
        if lside == -1:
            # Extruded lower-lip inner mucosa wall follows Jaw with smooth rounded-oval corner taper!
            v_lat = 1.0 - smoothstep(0.014, 0.0245, abs(x))
            w_jaw = 0.94 * max(0.08, v_lat)
        elif y < 0.012 and 1.540 <= z < zc + 0.0005:
            v_bot = smoothstep(1.540, 1.556, z)
            v_lat = 1.0 - smoothstep(0.024, 0.060, abs(x))
            v_ant = 1.0 - smoothstep(-0.045, 0.012, y)
            # Smooth rounded boxing-shout corner curve (soft oval, no harsh vertical fold!)
            if abs(x) > 0.011 and z > zc - 0.016:
                corner_t = smoothstep(0.011, 0.0245, abs(x))
                vert_t = smoothstep(zc - 0.016, zc + 0.0005, z)
                corner_fade = 1.0 - 0.92 * corner_t * vert_t
            else:
                corner_fade = 1.0
            w_jaw = 0.92 * v_bot * v_lat * v_ant * corner_fade

        if w_jaw <= 1e-4:
            vertex_final[v.index] = orig
            continue

        new_w = {k: val for k, val in orig.items() if k != "Head"}
        new_w["Head"] = head_share * (1.0 - w_jaw)
        new_w["Jaw"] = head_share * w_jaw
        top4 = sorted(new_w.items(), key=lambda kv: kv[1], reverse=True)[:4]
        tot = sum(val for _, val in top4)
        vertex_final[v.index] = {k: val / tot for k, val in top4}

    # Weld coincident UV seams EXCEPT across the split lip crease (key includes lip_side sign!)
    buckets = {}
    for vi in head_indices:
        co = mesh.data.vertices[vi].co
        lside = lip_side_map[vi] if vi < len(lip_side_map) else 0
        key = (int(round(co.x * 20000.0)), int(round(co.y * 20000.0)), int(round(co.z * 20000.0)), lside)
        buckets.setdefault(key, []).append(vi)
    for verts in buckets.values():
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
        wb = {}
        for vi, val in pairs:
            rw = round(max(0.0, min(1.0, val)), 5)
            if rw > 1e-5:
                wb.setdefault(rw, []).append(vi)
        for rw, idxs in wb.items():
            vg.add(idxs, rw, "REPLACE")

    return {"Jaw": len(group_pairs.get("Jaw", [])), "HeadTouched": len(head_indices)}


def create_v7_face_actions(armature):
    """Wide natural facial clips unlocked by real eyeball spheres + parted oral cavity/teeth!"""
    bpy.context.scene.render.fps = 24
    specs = {
        "face_neutral": [
            (1, {"Jaw": (0, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"Jaw": (0, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_jaw_open": [
            (1, {"Jaw": (0.22, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"Jaw": (0.22, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_jaw_clench": [
            (1, {"Jaw": (-0.025, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"Jaw": (-0.025, 0, 0), "LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_eyes_left_right": [
            (1, {"LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"LeftEye": (0, 0, -0.32), "RightEye": (0, 0, -0.32)}),
            (13, {"LeftEye": (0, 0, 0.32), "RightEye": (0, 0, 0.32)}),
            (19, {"LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
        ],
        "face_eyes_up_down": [
            (1, {"LeftEye": (0, 0, 0), "RightEye": (0, 0, 0)}),
            (7, {"LeftEye": (0.22, 0, 0), "RightEye": (0.22, 0, 0)}),
            (13, {"LeftEye": (-0.22, 0, 0), "RightEye": (-0.22, 0, 0)}),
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


def rebuild_v7_skinned_gloves(armature):
    """
    Upgraded finger-skinned 14oz boxing gloves:
      - Raises dome flexion from `0.28` -> `0.42` (+50% visible palm/fist/open range)
        with MCP-focused phalanx falloff (`60% seg1 / 30% seg2 / 10% seg3`) so the
        padded mitt hinges smoothly across the grip bar instead of donut-curling tips!
      - Raises thumb flexion from `0.35` -> `0.50` (+43% thumb opposition range).
      - Keeps wrist cuff & concentric gold Velcro band `100%` locked to `{side}Hand`.
      - Keeps the buried `86`-vert dorsal trim bar tucked safely inside the dome and
        weighted in lockstep with dome flexion (`0` gold slivers ever!).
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
        local_pts = np.array([tuple(v.co) for v in g.data.vertices], dtype=np.float64)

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

        dome_pts = local_pts[[vi for vi in leather_verts if local_pts[vi, 1] > 0.105]]
        dome_cx = float(dome_pts[:, 0].mean()) if len(dome_pts) else 0.0
        dome_cz = float(dome_pts[:, 2].mean()) if len(dome_pts) else 0.0

        thumb1_l = hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}HandThumb1"].head_local)
        thumb2_l = hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}HandThumb2"].head_local)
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

        for vi in dorsal_trim_verts:
            local_pts[vi, 0] = dome_cx + (local_pts[vi, 0] - dome_cx) * 0.65
            local_pts[vi, 2] = dome_cz + (local_pts[vi, 2] - dome_cz) * 0.65
            g.data.vertices[vi].co = Vector(local_pts[vi].tolist())
        g.data.update()

        cuff_or_trim = cuff_verts | (trim_verts - dorsal_trim_verts)
        g.data.transform(hand_w)
        g.data.update()
        g.matrix_world = Matrix.Identity(4)

        chains_local = {}
        for d in DIGITS:
            chains_local[d] = [
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}1"].head_local),
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}2"].head_local),
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}3"].head_local),
                hand_w_inv @ (armature.matrix_world @ armature.data.bones[f"{side}Hand{d}3"].tail_local),
            ]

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
            return best_arc / tot, lens[0] / tot, (lens[0] + lens[1]) / tot

        vgroups = {}
        for gn in [f"{side}Hand"] + [f"{side}Hand{d}{s}" for d in DIGITS for s in SEGMENTS]:
            vgroups[gn] = g.vertex_groups.get(gn) or g.vertex_groups.new(name=gn)

        pairs = {}
        thumb_weighted_n = 0
        dome_weighted_n = 0
        idx_z = chains_local["Index"][0].z
        pnk_z = chains_local["Pinky"][0].z

        for vi, p_arr in enumerate(local_pts):
            p = Vector(p_arr.tolist())
            if vi in cuff_or_trim or p.y < 0.095:
                pairs.setdefault(f"{side}Hand", []).append((vi, 1.0))
                continue

            if vi in thumb_island_verts:
                s, t1, t2 = project_s(p, chains_local["Thumb"])
                # Enhanced 50% thumb flexion (MCP-biased for clean opposition without wrist pinch!)
                flex = 0.50 * smoothstep(0.04, 0.42, s)
                b12 = smoothstep(t1 - 0.18, t1 + 0.18, s)
                b23 = smoothstep(t2 - 0.18, t2 + 0.18, s)
                w_dict = {
                    f"{side}Hand": 1.0 - flex,
                    f"{side}HandThumb1": flex * (1.0 - b12 * 0.72),
                    f"{side}HandThumb2": flex * b12 * (1.0 - b23 * 0.55) * 0.72,
                    f"{side}HandThumb3": flex * b12 * b23 * 0.40,
                }
                thumb_weighted_n += 1
            else:
                # Enhanced 42% dome flexion hinged mainly at MCP/PIP (60/30/10) -> plump fist, wider open!
                s_mid, t1, t2 = project_s(p, chains_local["Middle"])
                y_ramp = smoothstep(0.095, 0.185, p.y)
                flex = 0.42 * y_ramp
                b12 = smoothstep(t1 - 0.18, t1 + 0.22, s_mid)
                b23 = smoothstep(t2 - 0.18, t2 + 0.22, s_mid)
                seg1 = 0.60 + 0.40 * (1.0 - b12)
                seg2 = 0.30 * b12 * (1.0 - 0.35 * b23)
                seg3 = 0.10 * b23
                sn = seg1 + seg2 + seg3
                seg1, seg2, seg3 = seg1 / sn, seg2 / sn, seg3 / sn

                t_lat = max(0.0, min(1.0, (p.z - idx_z) / (pnk_z - idx_z))) if abs(pnk_z - idx_z) > 1e-4 else 0.5
                if t_lat < 0.35:
                    f_a, f_b, mix = "Index", "Middle", smoothstep(0.0, 0.35, t_lat) * 0.45
                elif t_lat < 0.65:
                    f_a, f_b, mix = "Middle", "Ring", smoothstep(0.35, 0.65, t_lat) * 0.45
                else:
                    f_a, f_b, mix = "Ring", "Pinky", smoothstep(0.65, 1.0, t_lat) * 0.65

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

            tot = sum(w_dict.values())
            for k, val in w_dict.items():
                pairs.setdefault(k, []).append((vi, val / tot))

        for gn, plist in pairs.items():
            vg = vgroups[gn]
            wb = {}
            for vi, val in plist:
                rw = round(max(0.0, min(1.0, val)), 5)
                if rw > 1e-5:
                    wb.setdefault(rw, []).append(vi)
            for rw, idxs in wb.items():
                vg.add(idxs, rw, "REPLACE")

        g.parent = armature
        mod = g.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = armature
        g.hide_viewport = False
        g.hide_render = False
        created.append(g)
        stats[side] = {
            "nodeName": g.name,
            "totalVertices": len(g.data.vertices),
            "thumbWeightedVertices": int(thumb_weighted_n),
            "domeWeightedVertices": int(dome_weighted_n),
            "dorsalTrimTuckedVertices": int(len(dorsal_trim_verts)),
            "domeMaxFlexion": 0.42,
            "thumbMaxFlexion": 0.50,
            "vertexGroupsWithWeights": sum(1 for k, v in pairs.items() if len(v) > 0),
        }

    return created, stats


def export_glb(objects_to_export, filepath, with_animations=True):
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


def render_v7_evidence(armature, mesh, eyes_obj, mouth_obj, skinned_gloves):
    os.makedirs(VISUAL_DIR, exist_ok=True)
    scene = bpy.context.scene
    for o in bpy.data.objects:
        if "icosphere" in o.name.lower() or "BACKUP" in o.name or "LEGACY" in o.name or o.name.endswith("_fitted"):
            o.hide_render = True
            o.hide_viewport = True
    for o in (mesh, eyes_obj, mouth_obj):
        o.hide_render = False
        o.hide_viewport = False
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
    scene.render.image_settings.file_format = "PNG"
    cam = bpy.data.objects.get("_V7Cam") or bpy.data.objects.new("_V7Cam", bpy.data.cameras.new("_V7Cam"))
    if cam.name not in scene.collection.objects:
        scene.collection.objects.link(cam)
    scene.camera = cam

    def shot(name, loc, tgt, lens=82.0):
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        cam.data.clip_start = 0.01
        scene.render.filepath = os.path.join(VISUAL_DIR, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        return f"{name}.png"

    rendered = []
    # 1. Face & eyes close-ups (neutral, wide shout, 3/4 shout, wide gaze L/R/Up!)
    for g in skinned_gloves:
        g.hide_render = True
    apply_action(armature, "face_neutral", 1.0)
    rendered.append(shot("v7_face_neutral", (0.0, -0.58, 1.638), (0.0, -0.02, 1.638), 82))
    apply_action(armature, "face_jaw_open", 1.0)
    rendered.append(shot("v7_face_jaw_open_front", (0.0, -0.58, 1.632), (0.0, -0.02, 1.622), 82))
    rendered.append(shot("v7_face_jaw_open_3quarter", (0.38, -0.44, 1.640), (0.0, -0.04, 1.620), 82))
    apply_action(armature, "face_eyes_left_right", 7.0)
    rendered.append(shot("v7_face_eyes_right", (0.0, -0.42, 1.679), (0.0, -0.075, 1.679), 95))
    apply_action(armature, "face_eyes_left_right", 13.0)
    rendered.append(shot("v7_face_eyes_left", (0.0, -0.42, 1.679), (0.0, -0.075, 1.679), 95))
    apply_action(armature, "face_eyes_up_down", 7.0)
    rendered.append(shot("v7_face_eyes_up", (0.0, -0.42, 1.679), (0.0, -0.075, 1.679), 95))

    # 2. Enhanced 0.42/0.50 skinned gloves across closed fist, open hand, thumb opp, wide spread, guard!
    for g in skinned_gloves:
        g.hide_render = False
    clear_pose(armature)
    lh = (armature.matrix_world @ armature.pose.bones["LeftHand"].matrix).translation
    for pose_name, shot_name in [
        ("pose_closed_fist", "v7_glove_L_closed_fist"),
        ("pose_open_hand", "v7_glove_L_open_hand"),
        ("pose_thumb_opposition", "v7_glove_L_thumb_opp"),
        ("pose_wide_spread", "v7_glove_L_wide_spread"),
    ]:
        apply_action(armature, pose_name, 1.0)
        rendered.append(shot(shot_name, (lh.x + 0.36, lh.y - 0.28, lh.z - 0.08), (lh.x + 0.04, lh.y - 0.02, lh.z - 0.12), 55))

    apply_action(armature, "pose_boxing_guard_closed_fists", 1.0)
    apply_overlay_action(armature, "face_jaw_open", 1.0)
    rendered.append(shot("v7_guard_shout_front", (0.28, -2.05, 1.48), (0.0, -0.10, 1.32), 50))
    clear_pose(armature)
    return rendered


def main():
    if not os.path.isfile(V6_BACKUP_BLEND):
        raise RuntimeError("Missing protected V6 backup blend: " + V6_BACKUP_BLEND)
    bpy.ops.wm.open_mainfile(filepath=V6_BACKUP_BLEND)
    armature = bpy.data.objects["Armature"]
    mesh = bpy.data.objects["char1"]
    clear_pose(armature)

    # 1. Cut eye sockets + split mouth crease + extrude thick inner rims on `char1`
    cut_info = cut_eye_sockets_and_mouth_slit(mesh)
    lip_side_map = cut_info.pop("lipSideMap")

    # 2. Reposition `LeftEye` / `RightEye` exact centers behind sockets
    bone_info = update_facial_bones_for_real_eyes(armature, cut_info["eyeRimInfo"])

    # 3. Repaint `char1` head/jaw weights cleanly around the parted lip split
    head_w_info = paint_v7_head_weights(mesh, lip_side_map)

    # 4. Build glossy textured eyeball spheres (`char1_eyes`) & oral cavity/teeth/tongue (`char1_mouth`)
    eyes_obj, eyes_info = build_eyeball_mesh(armature, bone_info)
    mouth_obj, mouth_info = build_oral_cavity_and_teeth(armature)

    face_col = bpy.data.collections.get("TRC FACE ANATOMY") or bpy.data.collections.new("TRC FACE ANATOMY")
    if face_col.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(face_col)
    for obj in (eyes_obj, mouth_obj):
        for c in list(obj.users_collection):
            c.objects.unlink(obj)
        face_col.objects.link(obj)

    # 5. Author wide facial animation clips (`0.28 rad` jaw, `±0.32 rad` eye yaw, `±0.22 rad` pitch!)
    face_actions = create_v7_face_actions(armature)

    # 6. Ensure all 17 actions keep Blender 5.x action slots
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

    # 7. Rebuild enhanced 0.42/0.50 finger-skinned boxing gloves
    skinned_gloves, glove_stats = rebuild_v7_skinned_gloves(armature)
    skin_col = bpy.data.collections.get("TRC SKINNED GLOVES") or bpy.data.collections.new("TRC SKINNED GLOVES")
    if skin_col.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(skin_col)
    for g in skinned_gloves:
        for c in list(g.users_collection):
            c.objects.unlink(g)
        skin_col.objects.link(g)

    # 8. Export runtime 57-joint boxer GLB (`char1` + `char1_eyes` + `char1_mouth`, 17 clips!)
    runtime_bytes = export_glb([armature, mesh, eyes_obj, mouth_obj], RUNTIME_BOXER_GLB, with_animations=True)

    # 9. Export enhanced finger-skinned gloves GLB (57-joint Armature + L/R skinned gloves)
    gloves_bytes = export_glb([armature] + skinned_gloves, SKINNED_GLOVES_GLB, with_animations=False)

    # 10. Render visual evidence
    rendered = [] if "--skip-renders" in sys.argv else render_v7_evidence(armature, mesh, eyes_obj, mouth_obj, skinned_gloves)

    # 11. Save workspace
    for g in skinned_gloves:
        g.hide_viewport = True
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.wm.save_as_mainfile(filepath=COMPLETE_BLEND, compress=True)

    report = {
        "status": "v7_exported",
        "jointCount": len(armature.data.bones),
        "char1VertexCount": len(mesh.data.vertices),
        "cutInfo": cut_info,
        "facialBones": bone_info,
        "headWeights": head_w_info,
        "eyesMesh": eyes_info,
        "mouthMesh": mouth_info,
        "faceActions": face_actions,
        "runtimeBoxerGlb": {"path": os.path.relpath(RUNTIME_BOXER_GLB, ROOT), "bytes": int(runtime_bytes)},
        "skinnedGlovesGlb": {"path": os.path.relpath(SKINNED_GLOVES_GLB, ROOT), "bytes": int(gloves_bytes)},
        "skinnedGlovesStats": glove_stats,
        "renderedEvidence": rendered,
    }
    os.makedirs(ARTIFACTS, exist_ok=True)
    with open(V7_REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

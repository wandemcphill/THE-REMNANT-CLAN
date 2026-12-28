"""
TRC Boxing Championship — Blender Varied Audience Asset Builder
Creates `blender/boxing/trc_boxing_audience.blend` and exports
`public/assets/boxing/venue/crowd_spectators.glb`.

Architecture for high visual variety + ultra-low draw calls:
  Exports 3 distinct character archetypes (athletic_hoodie, vip_blazer, casual_fan),
  each split into 4 clean instancing parts with accurate anatomical pivots:
    - <arch>_body   (torso + clothing collar/hood/lapel + seated/standing thighs, tinted per instance)
    - <arch>_head   (sculpted head + distinct hair/afro/cap silhouette, tinted per instance)
    - <arch>_arm_l  (origin at left shoulder joint so Three.js drives clapping/cheering/waving!)
    - <arch>_arm_r  (origin at right shoulder joint)

  Result in Three.js: 500-720 lively, varied spectators in <= 12 InstancedMesh draw calls.
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

REPO_ROOT = r"C:\Users\ayomc\Desktop\TRC"
BLEND_OUT = os.path.join(REPO_ROOT, "blender", "boxing", "trc_boxing_audience.blend")
CROWD_GLB = os.path.join(REPO_ROOT, "public", "assets", "boxing", "venue", "crowd_spectators.glb")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(CROWD_GLB), exist_ok=True)


def clear_scene_safely():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)


def make_mat(name, color, roughness=0.78, metallic=0.02):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def make_obj(name, bm, col, mat, location=(0, 0, 0), smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_ellipsoid(bm, center, radii, segs=10, rings=7):
    mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)


def add_tapered_limb(bm, p0, p1, r0, r1, segs=8):
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-4:
        return
    mid = (v0 + v1) * 0.5
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    mat = Matrix.Translation(mid) @ rot
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=mat)


def build_spectator_archetype(arch_name, col, mats, spec, x_offset):
    """
    Build one spectator archetype centered at (x_offset, 0, 0) for Blender inspection,
    while keeping each mesh's local vertices centered around its anatomical origin (0,0,0)
    so Three.js InstancedMesh reads clean local geometry.
    """
    shoulder_w = spec["shoulder_w"]
    chest_d = spec["chest_d"]
    torso_h = spec["torso_h"]
    hair_style = spec["hair_style"]
    has_hood = spec["has_hood"]
    has_lapels = spec["has_lapels"]

    # 1. BODY (pelvis/thighs + tapered torso + shoulders + collar/hood/lapels)
    # Origin at seat/hip level Z=0, facing +Y in Blender -> -Z in Three.js (or facing -Y -> +Z in Three.js)
    # Use facing -Y in Blender so in Three.js local +Z is forward! (matches Math.atan2(dx, dz)!)
    bm_body = bmesh.new()
    # Pelvis / waist
    add_ellipsoid(bm_body, (0, 0, 0.08), (shoulder_w * 0.72, chest_d * 0.82, 0.12), segs=10, rings=6)
    # Seated/standing upper thighs projecting slightly forward (-Y in Blender = +Z in Three.js)
    for sx in (-0.11, 0.11):
        add_tapered_limb(bm_body, (sx, 0.0, 0.06), (sx, -0.22, -0.02), 0.085, 0.072, segs=8)
        add_tapered_limb(bm_body, (sx, -0.22, -0.02), (sx, -0.24, -0.34), 0.068, 0.052, segs=8)
    # Ribcage / torso tapered barrel
    add_tapered_limb(bm_body, (0, 0, 0.10), (0, 0.01, torso_h), shoulder_w * 0.68, shoulder_w * 0.96, segs=10)
    # Sculpted shoulders rounding
    add_ellipsoid(bm_body, (0, 0.01, torso_h - 0.02), (shoulder_w * 1.06, chest_d * 0.92, 0.11), segs=12, rings=6)
    # Neck collar / hoodie / jacket lapels
    if has_hood:
        add_ellipsoid(bm_body, (0, 0.06, torso_h + 0.06), (0.14, 0.13, 0.09), segs=10, rings=5)
    elif has_lapels:
        for sx in (-0.07, 0.07):
            add_tapered_limb(bm_body, (sx * 1.4, -chest_d * 0.75, torso_h + 0.03), (sx * 0.4, -chest_d * 0.85, torso_h * 0.48), 0.045, 0.03, segs=6)
    else:
        add_tapered_limb(bm_body, (0, 0, torso_h + 0.02), (0, 0, torso_h + 0.09), 0.078, 0.068, segs=8)

    make_obj(f"{arch_name}_body", bm_body, col, mats["outfit"], location=(x_offset, 0, 0))

    # 2. HEAD + NECK + HAIR/CAP SILHOUETTE (origin at neck base so it nods/looks toward action)
    bm_head = bmesh.new()
    # Neck
    add_tapered_limb(bm_head, (0, 0, -0.03), (0, 0, 0.06), 0.056, 0.050, segs=8)
    # Cranium + Jaw (slightly elongated oval, facing -Y)
    add_ellipsoid(bm_head, (0, 0, 0.145), (0.095, 0.108, 0.118), segs=10, rings=7)
    # Nose bridge silhouette facing -Y
    add_ellipsoid(bm_head, (0, -0.105, 0.135), (0.018, 0.022, 0.024), segs=6, rings=4)
    # Distinct hair / headwear silhouette
    if hair_style == "afro":
        add_ellipsoid(bm_head, (0, 0.015, 0.215), (0.135, 0.135, 0.115), segs=10, rings=6)
    elif hair_style == "cap":
        # Cap crown + forward brim (-Y)
        add_ellipsoid(bm_head, (0, 0.005, 0.215), (0.104, 0.115, 0.068), segs=10, rings=5)
        add_ellipsoid(bm_head, (0, -0.115, 0.195), (0.088, 0.075, 0.016), segs=8, rings=4)
    elif hair_style == "ponytail":
        add_ellipsoid(bm_head, (0, 0.01, 0.20), (0.102, 0.112, 0.085), segs=10, rings=5)
        add_ellipsoid(bm_head, (0, 0.135, 0.165), (0.055, 0.072, 0.085), segs=8, rings=5)
    else:
        # Clean short fade crown
        add_ellipsoid(bm_head, (0, 0.01, 0.205), (0.098, 0.108, 0.072), segs=10, rings=5)

    make_obj(f"{arch_name}_head", bm_head, col, mats["skin"], location=(x_offset, 0, torso_h + 0.05))

    # 3. LEFT & RIGHT ARTICULATED ARMS (origin at shoulder joint (0,0,0), extending down & slightly forward -Y)
    for side, s_tag in [(-1.0, "l"), (1.0, "r")]:
        bm_arm = bmesh.new()
        # Upper arm from shoulder (0,0,0) to bent elbow
        elbow = (side * 0.05, -0.06, -0.24)
        wrist = (side * 0.02, -0.26, -0.18)
        add_ellipsoid(bm_arm, (0, 0, 0), (0.056, 0.056, 0.056), segs=8, rings=5)
        add_tapered_limb(bm_arm, (0, 0, 0), elbow, 0.052, 0.044, segs=8)
        add_tapered_limb(bm_arm, elbow, wrist, 0.042, 0.034, segs=8)
        # Hand / fist silhouette
        add_ellipsoid(bm_arm, (wrist[0], wrist[1] - 0.035, wrist[2] + 0.01), (0.038, 0.048, 0.036), segs=7, rings=5)
        make_obj(f"{arch_name}_arm_{s_tag}", bm_arm, col, mats["arm"], location=(x_offset + side * shoulder_w, 0, torso_h - 0.02))


def main():
    clear_scene_safely()
    col = bpy.data.collections.new("CrowdSpectators")
    bpy.context.scene.collection.children.link(col)

    mats = {
        # White base so Three.js InstancedMesh.setColorAt() produces crisp rich colors without muddying!
        "outfit": make_mat("crowd_outfit", (0.94, 0.94, 0.96), roughness=0.82),
        "skin": make_mat("crowd_skin", (0.96, 0.92, 0.88), roughness=0.72),
        "arm": make_mat("crowd_arm", (0.92, 0.92, 0.95), roughness=0.80),
    }

    archetypes = [
        (
            "spec_athletic",
            {"shoulder_w": 0.24, "chest_d": 0.135, "torso_h": 0.50, "hair_style": "cap", "has_hood": True, "has_lapels": False},
            -1.4,
        ),
        (
            "spec_vip",
            {"shoulder_w": 0.22, "chest_d": 0.125, "torso_h": 0.48, "hair_style": "short", "has_hood": False, "has_lapels": True},
            0.0,
        ),
        (
            "spec_hype",
            {"shoulder_w": 0.20, "chest_d": 0.118, "torso_h": 0.46, "hair_style": "afro", "has_hood": False, "has_lapels": False},
            1.4,
        ),
        (
            "spec_fan_b",
            {"shoulder_w": 0.19, "chest_d": 0.115, "torso_h": 0.45, "hair_style": "ponytail", "has_hood": False, "has_lapels": False},
            2.8,
        ),
    ]

    for name, spec, x_off in archetypes:
        build_spectator_archetype(name, col, mats, spec, x_off)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=CROWD_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
    )

    tris = sum(
        sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        for o in col.all_objects if o.type == "MESH"
    )
    return {
        "blend": BLEND_OUT,
        "glb": CROWD_GLB,
        "bytes": os.path.getsize(CROWD_GLB),
        "objects": len(col.all_objects),
        "total_tris_all_4_archetypes": tris,
    }

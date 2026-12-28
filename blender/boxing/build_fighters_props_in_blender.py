"""
TRC Boxing Championship — Blender Pro Gloves, Referee Character & Corner Crew Builder
Creates `blender/boxing/trc_boxing_fighters_props.blend` and exports:
  1. public/assets/boxing/cosmetics/gloves_pack.glb  (ergonomic sculpted championship gloves)
  2. public/assets/boxing/characters/referee_rig.glb (stylized articulated ring referee with animations)

Glove alignment contract (matches FighterRigBuilder.ts):
  Nodes MUST be named `glove_left_node` and `glove_right_node`, with materials:
  `glove_leather`, `glove_cuff`, `glove_trim`.
  In glTF/Three.js (Y-up):
    Local +Y points along fingers (+0.15m), +Z forward (thumb side in T-pose).
    LeftHand: back-of-hand faces -X, palm faces +X.
    RightHand: back-of-hand faces +X, palm faces -X.
  In Blender (Z-up before export_yup=True, where glTF (X, Y, Z) = Blender (X, Z, -Y)):
    Blender +Z -> Three.js +Y (along fingers!)
    Blender -Y -> Three.js +Z (thumb forward!)
    Blender +X -> Three.js +X
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO_ROOT = r"C:\Users\ayomc\Desktop\TRC"
BLEND_OUT = os.path.join(REPO_ROOT, "blender", "boxing", "trc_boxing_fighters_props.blend")
GLOVES_GLB = os.path.join(REPO_ROOT, "public", "assets", "boxing", "cosmetics", "gloves_pack.glb")
REF_GLB = os.path.join(REPO_ROOT, "public", "assets", "boxing", "characters", "referee_rig.glb")
CREW_GLB = os.path.join(REPO_ROOT, "public", "assets", "boxing", "venue", "corner_crew.glb")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLOVES_GLB), exist_ok=True)
os.makedirs(os.path.dirname(REF_GLB), exist_ok=True)


def clear_scene_safely():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for arm in list(bpy.data.armatures):
        if arm.users == 0:
            bpy.data.armatures.remove(arm)
    for act in list(bpy.data.actions):
        if act.users == 0:
            bpy.data.actions.remove(act)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)


def make_mat(name, color, roughness=0.4, metallic=0.05):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def make_leather_mat():
    mat = make_mat("glove_leather", (0.85, 0.14, 0.18), roughness=0.34, metallic=0.06)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    # Compact 256x256 pebbled leather grain albedo detail (white-centered so Three.js tinting stays vivid)
    sz = 256
    img = bpy.data.images.new("glove_leather_grain", width=sz, height=sz, alpha=False)
    px = [0.0] * (sz * sz * 4)
    for y in range(sz):
        for x in range(sz):
            i = (y * sz + x) * 4
            g = 0.90 + 0.05 * math.sin(x * 0.55) * math.cos(y * 0.55) + 0.03 * math.sin((x + y) * 0.95)
            v = max(0.76, min(1.0, g))
            px[i] = v
            px[i + 1] = v
            px[i + 2] = v
            px[i + 3] = 1.0
    img.pixels.foreach_set(px)
    img.pack()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def add_ellipsoid(bm, center, radii, rot_euler=(0, 0, 0), segs=16, rings=12):
    rot = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(Vector(center)) @ rot @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)


def add_cyl(bm, center, r1, r2, depth, rot_euler=(0, 0, 0), segs=16):
    rot = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(Vector(center)) @ rot
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat)


def build_single_glove(side, col, mats):
    """
    side = +1 for LeftHand (palm +X, back -X), -1 for RightHand (palm -X, back +X).
    Blender +Z -> Three.js +Y (along fingers), Blender -Y -> Three.js +Z (thumb forward).
    """
    node_name = "glove_left_node" if side > 0 else "glove_right_node"

    # Build multi-material mesh inside one clean Object (so FighterRigBuilder.recolorGlove finds all 3 materials!)
    mesh = bpy.data.meshes.new(node_name)
    mesh.materials.append(mats["leather"])  # slot 0
    mesh.materials.append(mats["cuff"])     # slot 1
    mesh.materials.append(mats["trim"])     # slot 2

    bm = bmesh.new()

    def mark_new(prev_faces, mat_idx):
        for f in bm.faces:
            if f not in prev_faces:
                f.material_index = mat_idx
                f.smooth = True

    # 1. Main Ergonomic Padded Glove Shell (tapered fist dome along +Z, slightly curved toward palm +side*X)
    prev = set(bm.faces)
    add_ellipsoid(bm, (-side * 0.010, 0.004, 0.095), (0.062, 0.072, 0.104), rot_euler=(0.0, side * 0.12, 0.0), segs=20, rings=14)
    # Sculpted knuckle impact dome (forward-dorsal bulge)
    add_ellipsoid(bm, (-side * 0.032, 0.006, 0.145), (0.048, 0.064, 0.056), rot_euler=(0.0, side * 0.25, 0.0), segs=18, rings=12)
    # Palm grip bolster (curled fingers tuck on palm side +side*X)
    add_ellipsoid(bm, (side * 0.034, 0.004, 0.110), (0.032, 0.056, 0.055), rot_euler=(0.0, -side * 0.18, 0.0), segs=14, rings=10)
    # Locked pro boxing thumb tucked along -Y (Three.js +Z forward) and palm side
    add_ellipsoid(bm, (side * 0.026, -0.054, 0.078), (0.028, 0.030, 0.058), rot_euler=(-0.30, -side * 0.22, 0.0), segs=14, rings=10)
    # Thumb-lock leather bridge connecting thumb tip to knuckle body
    add_ellipsoid(bm, (side * 0.012, -0.052, 0.124), (0.020, 0.022, 0.024), segs=10, rings=8)
    mark_new(prev, 0)

    # 2. Padded Wrist Cuff & Extended Forearm Support Collar (material 1: glove_cuff)
    prev = set(bm.faces)
    add_cyl(bm, (0, 0, -0.028), 0.047, 0.054, 0.118, segs=20)
    # Cuff wrist bolster lip
    add_ellipsoid(bm, (0, 0, 0.024), (0.056, 0.058, 0.022), segs=18, rings=8)
    # Palm lace-up / grip bar seam
    add_cyl(bm, (side * 0.044, 0.0, -0.022), 0.012, 0.012, 0.088, segs=8)
    mark_new(prev, 1)

    # 3. Championship Gold Velcro Wrist Strap + Dorsal TRC Crest Patch (material 2: glove_trim)
    prev = set(bm.faces)
    add_cyl(bm, (0, 0, -0.036), 0.054, 0.056, 0.032, segs=20)
    # Dorsal wrist crest patch on back-of-hand (-side*X)
    add_ellipsoid(bm, (-side * 0.054, 0.0, 0.028), (0.014, 0.032, 0.022), segs=12, rings=8)
    # Knuckle gold piping accent
    add_ellipsoid(bm, (-side * 0.056, 0.005, 0.095), (0.014, 0.046, 0.012), segs=12, rings=8)
    mark_new(prev, 2)

    # Clean box UVs for leather grain texture
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 4.5 + 0.5, co.z * 4.5 + 0.5)

    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(node_name, mesh)
    col.objects.link(obj)
    return obj


def build_referee_rig(col, mats):
    """
    Build a clean stylized pro boxing referee (1.78m tall) with articulated limb hierarchy
    (Root -> Pelvis -> Torso -> Head, LeftArm/Forearm, RightArm/Forearm, LeftLeg, RightLeg)
    so Three.js can animate smooth officiating walk, knockdown count sweeps, and winner hand-raise!
    """
    ref_root = bpy.data.objects.new("referee_root", None)
    col.objects.link(ref_root)

    def make_part(name, bm, mat, loc=(0, 0, 0), parent=ref_root, cylindrical_uv=False):
        if cylindrical_uv:
            uv_layer = bm.loops.layers.uv.verify()
            for f in bm.faces:
                for loop in f.loops:
                    co = loop.vert.co
                    u = math.atan2(co.x, -co.y) / (2.0 * math.pi) + 0.5
                    v = co.z * 2.0
                    loop[uv_layer].uv = (u, v)
        mesh = bpy.data.meshes.new(name)
        bm.normal_update()
        bm.to_mesh(mesh)
        bm.free()
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        obj = bpy.data.objects.new(name, mesh)
        obj.location = loc
        obj.data.materials.append(mat)
        obj.parent = parent
        col.objects.link(obj)
        return obj

    # Pelvis & Slacks Waist (Z = 0.96m)
    bm_pelvis = bmesh.new()
    add_ellipsoid(bm_pelvis, (0, 0, 0), (0.17, 0.12, 0.11), segs=12, rings=8)
    pelvis = make_part("ref_pelvis", bm_pelvis, mats["ref_slacks"], loc=(0, 0, 0.96))

    # Legs (pivoted at hip joints, facing -Y in Blender -> +Z in Three.js)
    for side, tag in [(-1.0, "l"), (1.0, "r")]:
        bm_leg = bmesh.new()
        add_cyl(bm_leg, (0, 0, -0.22), 0.068, 0.082, 0.44, segs=10)
        add_cyl(bm_leg, (0, 0, -0.64), 0.052, 0.065, 0.44, segs=10)
        # Black ring shoe
        add_ellipsoid(bm_leg, (0, -0.045, -0.90), (0.055, 0.12, 0.045), segs=10, rings=6)
        make_part(f"ref_leg_{tag}", bm_leg, mats["ref_slacks"], loc=(side * 0.10, 0, -0.04), parent=pelvis)

    # Torso (Classic Championship Grey/Black Referee Shirt + Bow Tie)
    bm_torso = bmesh.new()
    add_cyl(bm_torso, (0, 0, 0.24), 0.16, 0.21, 0.48, segs=14)
    add_ellipsoid(bm_torso, (0, 0, 0.46), (0.24, 0.13, 0.09), segs=14, rings=8)
    # Waist belt
    add_cyl(bm_torso, (0, 0, 0.02), 0.168, 0.168, 0.055, segs=14)
    torso = make_part("ref_torso", bm_torso, mats["ref_shirt"], loc=(0, 0, 0.05), parent=pelvis, cylindrical_uv=True)

    # Classic Referee Black Bow Tie (facing -Y)
    bm_tie = bmesh.new()
    add_ellipsoid(bm_tie, (-0.032, -0.125, 0.49), (0.034, 0.015, 0.022), segs=8, rings=5)
    add_ellipsoid(bm_tie, (0.032, -0.125, 0.49), (0.034, 0.015, 0.022), segs=8, rings=5)
    make_part("ref_bowtie", bm_tie, mats["ref_bowtie"], loc=(0, 0, 0), parent=torso)

    # Head + Short Hair
    bm_head = bmesh.new()
    add_cyl(bm_head, (0, 0, 0.04), 0.058, 0.052, 0.10, segs=10)
    add_ellipsoid(bm_head, (0, 0, 0.165), (0.095, 0.108, 0.118), segs=12, rings=8)
    add_ellipsoid(bm_head, (0, -0.102, 0.155), (0.018, 0.022, 0.024), segs=6, rings=4)
    head = make_part("ref_head", bm_head, mats["ref_skin"], loc=(0, 0, 0.50), parent=torso)

    bm_hair = bmesh.new()
    add_ellipsoid(bm_hair, (0, 0.01, 0.215), (0.099, 0.110, 0.068), segs=12, rings=6)
    make_part("ref_hair", bm_hair, mats["ref_bowtie"], loc=(0, 0, 0), parent=head)

    # Articulated Arms (Shoulder -> Upper Arm -> Forearm + Hand, pivoted cleanly for counting & raising winner arm!)
    for side, tag in [(-1.0, "l"), (1.0, "r")]:
        bm_uarm = bmesh.new()
        add_ellipsoid(bm_uarm, (0, 0, 0), (0.058, 0.058, 0.058), segs=10, rings=6)
        add_cyl(bm_uarm, (0, 0, -0.15), 0.046, 0.054, 0.28, segs=10)
        uarm = make_part(f"ref_arm_{tag}", bm_uarm, mats["ref_shirt"], loc=(side * 0.23, 0, 0.45), parent=torso, cylindrical_uv=True)

        bm_farm = bmesh.new()
        add_cyl(bm_farm, (0, 0, -0.13), 0.036, 0.044, 0.26, segs=10)
        add_ellipsoid(bm_farm, (0, -0.01, -0.28), (0.042, 0.052, 0.042), segs=10, rings=6)
        make_part(f"ref_forearm_{tag}", bm_farm, mats["ref_skin"], loc=(0, 0, -0.28), parent=uarm)

    return ref_root


def export_collection_glb(col_name, out_path):
    bpy.ops.object.select_all(action="DESELECT")
    col = bpy.data.collections[col_name]
    for obj in col.all_objects:
        obj.select_set(True)
    if col.all_objects:
        bpy.context.view_layer.objects.active = col.all_objects[0]
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=84,
    )
    tris = sum(
        sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        for o in col.all_objects if o.type == "MESH"
    )
    return {"path": out_path, "bytes": os.path.getsize(out_path), "objects": len(col.all_objects), "tris": tris}


def build_corner_crew(col, mats):
    """Build 2 stylized corner coaches (Red & Blue corners) standing outside apron with shoulder towels."""
    def make_part(name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
        mesh = bpy.data.meshes.new(name)
        bm.normal_update()
        bm.to_mesh(mesh)
        bm.free()
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        obj = bpy.data.objects.new(name, mesh)
        obj.location = loc
        obj.rotation_euler = rot
        obj.data.materials.append(mat)
        if parent is not None:
            obj.parent = parent
        col.objects.link(obj)
        return obj

    # Red corner outside (-3.95, -3.95) facing inward toward ring (+45 deg); Blue (+3.95, +3.95) facing inward (-135 deg)
    specs = [
        ("coach_red", (-4.12, -3.88, 0.0), math.radians(-135), mats["coach_red"], mats["ref_skin"]),
        ("coach_blue", (4.12, 3.88, 0.0), math.radians(45), mats["coach_blue"], mats["coach_skin_b"]),
    ]
    for tag, pos, yaw, jacket_mat, skin_mat in specs:
        root = bpy.data.objects.new(tag, None)
        root.location = pos
        root.rotation_euler = (0, 0, yaw)
        col.objects.link(root)

        bm_legs = bmesh.new()
        for sx in (-0.10, 0.10):
            add_cyl(bm_legs, (sx, 0, 0.45), 0.062, 0.082, 0.90, segs=10)
            add_ellipsoid(bm_legs, (sx, -0.04, 0.045), (0.055, 0.11, 0.042), segs=8, rings=5)
        make_part(f"{tag}_legs", bm_legs, mats["ref_slacks"], parent=root)

        bm_torso = bmesh.new()
        add_cyl(bm_torso, (0, 0, 1.18), 0.18, 0.22, 0.56, segs=12)
        add_ellipsoid(bm_torso, (0, 0, 1.44), (0.25, 0.14, 0.095), segs=12, rings=6)
        # Arms resting forward on apron / watching fight
        for sx in (-0.23, 0.23):
            add_cyl(bm_torso, (sx, -0.05, 1.24), 0.048, 0.056, 0.36, rot_euler=(0.35, 0, 0), segs=8)
            add_cyl(bm_torso, (sx * 0.92, -0.22, 1.09), 0.040, 0.046, 0.30, rot_euler=(1.15, 0, 0), segs=8)
        make_part(f"{tag}_torso", bm_torso, jacket_mat, parent=root)

        # Corner white towel draped over right shoulder
        bm_towel = bmesh.new()
        add_ellipsoid(bm_towel, (0.18, -0.04, 1.49), (0.075, 0.14, 0.045), segs=10, rings=6)
        add_cyl(bm_towel, (0.19, -0.14, 1.32), 0.052, 0.058, 0.32, rot_euler=(0.1, 0, 0), segs=8)
        make_part(f"{tag}_towel", bm_towel, mats["towel_white"], parent=root)

        bm_head = bmesh.new()
        add_ellipsoid(bm_head, (0, 0, 1.66), (0.096, 0.108, 0.118), segs=10, rings=7)
        make_part(f"{tag}_head", bm_head, skin_mat, parent=root)

        bm_cap = bmesh.new()
        add_ellipsoid(bm_cap, (0, 0.005, 1.73), (0.102, 0.115, 0.062), segs=10, rings=5)
        add_ellipsoid(bm_cap, (0, -0.11, 1.71), (0.085, 0.070, 0.015), segs=8, rings=4)
        make_part(f"{tag}_cap", bm_cap, jacket_mat, parent=root)


def main(export_glbs=True):
    clear_scene_safely()

    gloves_col = bpy.data.collections.new("GlovesPack")
    ref_col = bpy.data.collections.new("RefereeRig")
    crew_col = bpy.data.collections.new("CornerCrew")
    bpy.context.scene.collection.children.link(gloves_col)
    bpy.context.scene.collection.children.link(ref_col)
    bpy.context.scene.collection.children.link(crew_col)

    mats = {
        "leather": make_leather_mat(),
        "cuff": make_mat("glove_cuff", (0.08, 0.10, 0.14), roughness=0.56, metallic=0.06),
        "trim": make_mat("glove_trim", (0.94, 0.76, 0.22), roughness=0.28, metallic=0.62),
        "ref_shirt": make_mat("ref_shirt", (0.58, 0.62, 0.68), roughness=0.72, metallic=0.02),
        "ref_slacks": make_mat("ref_slacks", (0.07, 0.08, 0.11), roughness=0.82, metallic=0.02),
        "ref_bowtie": make_mat("ref_bowtie", (0.04, 0.04, 0.06), roughness=0.55, metallic=0.04),
        "ref_skin": make_mat("ref_skin", (0.52, 0.34, 0.24), roughness=0.62, metallic=0.02),
        "coach_skin_b": make_mat("coach_skin_b", (0.38, 0.23, 0.16), roughness=0.62, metallic=0.02),
        "coach_red": make_mat("coach_red", (0.64, 0.10, 0.14), roughness=0.75, metallic=0.04),
        "coach_blue": make_mat("coach_blue", (0.10, 0.26, 0.68), roughness=0.75, metallic=0.04),
        "towel_white": make_mat("towel_white", (0.93, 0.94, 0.96), roughness=0.92, metallic=0.0),
    }

    build_single_glove(1, gloves_col, mats)
    build_single_glove(-1, gloves_col, mats)
    build_referee_rig(ref_col, mats)
    build_corner_crew(crew_col, mats)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    exports = {}
    if export_glbs:
        exports["gloves"] = export_collection_glb("GlovesPack", GLOVES_GLB)
        exports["referee"] = export_collection_glb("RefereeRig", REF_GLB)
        exports["corner_crew"] = export_collection_glb("CornerCrew", CREW_GLB)

    return {"blend": BLEND_OUT, "exports": exports}

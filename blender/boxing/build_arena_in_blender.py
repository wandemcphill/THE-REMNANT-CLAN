"""
TRC Boxing Championship — Blender Production Arena & Pro Ring Builder
Creates `blender/boxing/trc_boxing_arena.blend` with two clean export collections:
  1. BoxingRing  -> public/assets/boxing/venue/boxing_ring.glb
  2. ArenaShell  -> public/assets/boxing/venue/boxing_arena_shell.glb

Coordinate convention:
  Blender (X, Y, Z-up) exports to glTF/Three.js as (X, Z, -Y).
  Ring canvas deck top = Blender Z = 1.05m (Three.js Y = 1.05m).
  Red corner = Blender (-3.22, -3.22), Three.js (-3.22, +3.22).
  Blue corner = Blender (+3.22, +3.22), Three.js (+3.22, -3.22).
  Walkout entrance tunnel = Blender +Y (+13.5m), Three.js -Z (-13.5m).
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO_ROOT = r"C:\Users\ayomc\Desktop\TRC"
BLEND_OUT = os.path.join(REPO_ROOT, "blender", "boxing", "trc_boxing_arena.blend")
RING_GLB = os.path.join(REPO_ROOT, "public", "assets", "boxing", "venue", "boxing_ring.glb")
ARENA_GLB = os.path.join(REPO_ROOT, "public", "assets", "boxing", "venue", "boxing_arena_shell.glb")
RENDER_DIR = os.path.join(REPO_ROOT, "blender", "boxing", "renders")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(RING_GLB), exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


def clear_scene_safely():
    """Clear scene objects/collections without calling read_factory_settings (preserves MCP addon)."""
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
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)
    for curve in list(bpy.data.curves):
        if curve.users == 0:
            bpy.data.curves.remove(curve)


def get_or_create_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        if alpha < 1.0 and "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1.0:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    return mat


def make_canvas_mat():
    """Rich woven boxing canvas material with procedural weave texture baked to packed image."""
    mat = make_pbr_mat("ring_canvas", (0.84, 0.88, 0.93), roughness=0.86, metallic=0.02)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    # Create compact 512x512 canvas weave + subtle scuff image packed into GLB
    img = bpy.data.images.new("ring_canvas_weave", width=512, height=512, alpha=False)
    pixels = [0.0] * (512 * 512 * 4)
    for y in range(512):
        for x in range(512):
            idx = (y * 512 + x) * 4
            weave = 0.018 if ((x // 2 + y // 2) % 2 == 0) else -0.018
            seam = -0.045 if (x % 128 < 2 or y % 128 < 2) else 0.0
            rad = math.hypot((x - 256) / 256.0, (y - 256) / 256.0)
            vignette = max(-0.08, -0.06 * rad * rad)
            base = 0.84 + weave + seam + vignette
            pixels[idx] = max(0.0, min(1.0, base - 0.02))
            pixels[idx + 1] = max(0.0, min(1.0, base))
            pixels[idx + 2] = max(0.0, min(1.0, base + 0.04))
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.pack()

    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_mesh_obj(name, bm, col, mat=None, location=(0, 0, 0), rotation=(0, 0, 0), smooth=False):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    if mat is not None:
        obj.data.materials.append(mat)
    return link_obj(obj, col)


def add_box(name, size, col, mat, location=(0, 0, 0), rotation=(0, 0, 0), bevel=0.0, smooth=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )
    # Generate clean box UVs
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        for loop in f.loops:
            co = loop.vert.co
            if abs(n.z) > 0.7:
                u, v = co.x / max(0.01, size[0]) + 0.5, co.y / max(0.01, size[1]) + 0.5
            elif abs(n.y) > 0.7:
                u, v = co.x / max(0.01, size[0]) + 0.5, co.z / max(0.01, size[2]) + 0.5
            else:
                u, v = co.y / max(0.01, size[1]) + 0.5, co.z / max(0.01, size[2]) + 0.5
            loop[uv_layer].uv = (u, v)
    return make_mesh_obj(name, bm, col, mat, location, rotation, smooth=smooth)


def add_cylinder(name, r1, r2, depth, segs, col, mat, location=(0, 0, 0), rotation=(0, 0, 0), smooth=True, cap_ends=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    # Assign clean cylindrical UVs (V=0 at wide base, V=1 at narrow apex for volumetric cone fade)
    uv_layer = bm.loops.layers.uv.verify()
    half_d = max(0.001, depth * 0.5)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = (math.atan2(co.y, co.x) / (2.0 * math.pi)) + 0.5
            v = (co.z + half_d) / (2.0 * half_d)
            loop[uv_layer].uv = (u, v)
    return make_mesh_obj(name, bm, col, mat, location, rotation, smooth=smooth)


def add_tube_curve(name, points, radius, segs, col, mat):
    """Build a low-poly tubular mesh along 3D polyline points with smooth normals."""
    bm = bmesh.new()
    rings = []
    n_pts = len(points)
    for i, pt in enumerate(points):
        p = Vector(pt)
        if i == 0:
            tangent = (Vector(points[1]) - p).normalized()
        elif i == n_pts - 1:
            tangent = (p - Vector(points[i - 1])).normalized()
        else:
            tangent = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        side = tangent.cross(up).normalized()
        ortho = side.cross(tangent).normalized()
        ring = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            v_pos = p + (side * math.cos(ang) + ortho * math.sin(ang)) * radius
            ring.append(bm.verts.new(v_pos))
        rings.append(ring)

    for i in range(n_pts - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(segs):
            s_next = (s + 1) % segs
            bm.faces.new((r0[s], r0[s_next], r1[s_next], r1[s]))
    # Cap ends
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return make_mesh_obj(name, bm, col, mat, smooth=True)


def build_truss_segment(name, start, end, width, depth, bays, col, mat):
    """Build a crisp 3D structural steel box-truss beam with diagonal lattice bracing."""
    p0 = Vector(start)
    p1 = Vector(end)
    axis = p1 - p0
    length = axis.length
    if length < 0.05:
        return None
    fwd = axis.normalized()
    up = Vector((0, 0, 1)) if abs(fwd.z) < 0.92 else Vector((1, 0, 0))
    right = fwd.cross(up).normalized()
    up = right.cross(fwd).normalized()

    bm = bmesh.new()

    def add_strut(a, b, r):
        d = b - a
        l = d.length
        if l < 1e-4:
            return
        mid = (a + b) * 0.5
        rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        mat4 = Matrix.Translation(mid) @ rot
        bmesh.ops.create_cone(
            bm,
            cap_ends=False,
            segments=6,
            radius1=r,
            radius2=r,
            depth=l,
            matrix=mat4,
        )

    hw = width * 0.5
    hd = depth * 0.5
    corners_offsets = [
        (-hw, -hd),
        (hw, -hd),
        (hw, hd),
        (-hw, hd),
    ]

    # 4 longitudinal main chords
    for ox, oz in corners_offsets:
        c0 = p0 + right * ox + up * oz
        c1 = p1 + right * ox + up * oz
        add_strut(c0, c1, 0.026)

    # Transverse rings + alternating diagonals
    for i in range(bays + 1):
        t = i / bays
        base = p0 + fwd * (length * t)
        pts = [base + right * ox + up * oz for ox, oz in corners_offsets]
        for k in range(4):
            add_strut(pts[k], pts[(k + 1) % 4], 0.015)
        if i < bays:
            t_next = (i + 1) / bays
            base_n = p0 + fwd * (length * t_next)
            pts_n = [base_n + right * ox + up * oz for ox, oz in corners_offsets]
            # Diagonals on front/back/top faces
            if i % 2 == 0:
                add_strut(pts[0], pts_n[1], 0.013)
                add_strut(pts[2], pts_n[3], 0.013)
                add_strut(pts[1], pts_n[2], 0.013)
                add_strut(pts[3], pts_n[0], 0.013)
            else:
                add_strut(pts[1], pts_n[0], 0.013)
                add_strut(pts[3], pts_n[2], 0.013)
                add_strut(pts[2], pts_n[1], 0.013)
                add_strut(pts[0], pts_n[3], 0.013)

    return make_mesh_obj(name, bm, col, mat, smooth=False)


def build_boxing_ring(col, mats):
    """Build regulation championship boxing ring with pro details."""
    RING_Z = 1.05
    HALF_ROPE = 3.05
    DECK_W = 7.36

    # 1. Padded Canvas Deck (named ring_canvas_deck for Three.js shadow receiver!)
    add_box(
        "ring_canvas_deck",
        (DECK_W, DECK_W, 0.13),
        col,
        mats["canvas"],
        location=(0, 0, RING_Z - 0.065),
        bevel=0.025,
    )

    # Inner competition boundary tape (6.1m square outline flush on canvas)
    tape_w = 0.045
    tape_span = HALF_ROPE * 2 + 0.04
    for sx, sy, wx, wy, tag in [
        (0, -HALF_ROPE, tape_span, tape_w, "s"),
        (0, HALF_ROPE, tape_span, tape_w, "n"),
        (-HALF_ROPE, 0, tape_w, tape_span, "w"),
        (HALF_ROPE, 0, tape_w, tape_span, "e"),
    ]:
        add_box(
            f"ring_canvas_tape_{tag}",
            (wx, wy, 0.004),
            col,
            mats["dark_frame"],
            location=(sx, sy, RING_Z + 0.002),
        )

    # 2. Structural Skirt Apron + Pleated Trim Piping + Under-Ring Steel Base
    add_box(
        "ring_apron_skirt",
        (DECK_W - 0.08, DECK_W - 0.08, RING_Z - 0.14),
        col,
        mats["apron"],
        location=(0, 0, (RING_Z - 0.14) * 0.5 + 0.04),
        bevel=0.012,
    )
    # Recessed lower structural plinth
    add_box(
        "ring_steel_plinth",
        (DECK_W - 0.34, DECK_W - 0.34, 0.12),
        col,
        mats["dark_frame"],
        location=(0, 0, 0.06),
    )
    # Gold upper & lower apron trim rails
    for tz, tag in [(0.14, "lower"), (0.94, "upper")]:
        add_box(
            f"ring_apron_gold_trim_{tag}",
            (DECK_W - 0.03, DECK_W - 0.03, 0.028),
            col,
            mats["gold_metal"],
            location=(0, 0, tz),
        )

    # 3. Four Corner Posts, Sculpted Pro Corner Cushions & Detailed Turnbuckles
    # Blender Y = -Three.js Z
    corners = [
        {"name": "red", "x": -3.24, "y": -3.24, "pad": mats["corner_red"], "boot": mats["corner_red"]},
        {"name": "blue", "x": 3.24, "y": 3.24, "pad": mats["corner_blue"], "boot": mats["corner_blue"]},
        {"name": "neutral_a", "x": -3.24, "y": 3.24, "pad": mats["corner_neutral"], "boot": mats["corner_neutral"]},
        {"name": "neutral_b", "x": 3.24, "y": -3.24, "pad": mats["corner_neutral"], "boot": mats["corner_neutral"]},
    ]
    ROPE_ZS = [RING_Z + 0.34, RING_Z + 0.66, RING_Z + 0.98, RING_Z + 1.30]
    ROPE_MATS = [mats["rope_white"], mats["rope_white"], mats["rope_red"], mats["rope_gold"]]

    for c in corners:
        cx, cy = c["x"], c["y"]
        in_x = -1.0 if cx > 0 else 1.0
        in_y = -1.0 if cy > 0 else 1.0
        diag_yaw = math.atan2(in_y, in_x)

        # Steel corner post + base collar + top finial cap
        post_h = RING_Z + 1.50
        add_cylinder(
            f"corner_post_{c['name']}",
            0.072,
            0.066,
            post_h,
            16,
            col,
            mats["chrome_steel"],
            location=(cx, cy, post_h * 0.5),
        )
        add_cylinder(
            f"corner_collar_{c['name']}",
            0.125,
            0.105,
            0.09,
            16,
            col,
            mats["dark_frame"],
            location=(cx, cy, RING_Z + 0.045),
        )
        add_cylinder(
            f"corner_cap_{c['name']}",
            0.078,
            0.055,
            0.07,
            16,
            col,
            mats["gold_metal"],
            location=(cx, cy, post_h + 0.03),
        )

        # Sculpted tapered pro corner pad (curved cushion facing inward)
        pad_x = cx + in_x * 0.165
        pad_y = cy + in_y * 0.165
        add_box(
            f"corner_pad_{c['name']}",
            (0.18, 0.25, 1.32),
            col,
            c["pad"],
            location=(pad_x, pad_y, RING_Z + 0.80),
            rotation=(0, 0, diag_yaw),
            bevel=0.055,
        )
        # Gold championship stripe bands on corner pads
        for bz, btag in [(RING_Z + 0.28, "low"), (RING_Z + 1.32, "high")]:
            add_box(
                f"corner_pad_trim_{c['name']}_{btag}",
                (0.19, 0.255, 0.04),
                col,
                mats["gold_metal"],
                location=(pad_x, pad_y, bz),
                rotation=(0, 0, diag_yaw),
                bevel=0.01,
            )

        # 4 Turnbuckle Tension Rods + Protective Boots
        for r_idx, rz in enumerate(ROPE_ZS):
            tb_x = cx + in_x * 0.095
            tb_y = cy + in_y * 0.095
            add_cylinder(
                f"turnbuckle_rod_{c['name']}_{r_idx}",
                0.014,
                0.014,
                0.28,
                8,
                col,
                mats["chrome_steel"],
                location=(tb_x, tb_y, rz),
                rotation=(0, math.pi * 0.5, diag_yaw),
            )
            add_cylinder(
                f"turnbuckle_boot_{c['name']}_{r_idx}",
                0.032,
                0.028,
                0.15,
                10,
                col,
                c["boot"],
                location=(cx + in_x * 0.125, cy + in_y * 0.125, rz),
                rotation=(0, math.pi * 0.5, diag_yaw),
            )

    # 4. 4-Strand Taut Championship Ropes with Subtle Realistic Catenary Tension
    rope_sides = [
        ("north", (-HALF_ROPE, HALF_ROPE), (HALF_ROPE, HALF_ROPE)),
        ("south", (-HALF_ROPE, -HALF_ROPE), (HALF_ROPE, -HALF_ROPE)),
        ("west", (-HALF_ROPE, -HALF_ROPE), (-HALF_ROPE, HALF_ROPE)),
        ("east", (HALF_ROPE, -HALF_ROPE), (HALF_ROPE, HALF_ROPE)),
    ]
    for s_name, (x0, y0), (x1, y1) in rope_sides:
        for r_idx, rz in enumerate(ROPE_ZS):
            pts = []
            steps = 12
            for i in range(steps + 1):
                u = i / steps
                px = x0 + (x1 - x0) * u
                py = y0 + (y1 - y0) * u
                # Subtle natural 1.6cm rope tension dip at mid-span
                sag = -0.016 * math.sin(math.pi * u)
                pts.append((px, py, rz + sag))
            add_tube_curve(f"rope_{s_name}_{r_idx}", pts, 0.024, 10, col, ROPE_MATS[r_idx])

        # 2 Vertical Nylon Rope Spacer Straps per side (signature pro ring detail!)
        for sp_u, sp_tag in [(0.32, "a"), (0.68, "b")]:
            sx = x0 + (x1 - x0) * sp_u
            sy = y0 + (y1 - y0) * sp_u
            is_x_side = abs(y1 - y0) < 0.01
            add_box(
                f"rope_spacer_{s_name}_{sp_tag}",
                (0.055 if is_x_side else 0.028, 0.028 if is_x_side else 0.055, 1.04),
                col,
                mats["corner_neutral"],
                location=(sx, sy, RING_Z + 0.82),
                bevel=0.005,
            )

    # 5. Pro Dual Ring Stairs (Red & Blue Corners outside apron)
    def add_ring_stairs(tag, base_x, base_y, yaw):
        rot_m = Matrix.Rotation(yaw, 4, "Z")
        origin = Vector((base_x, base_y, 0.0))

        def place(local_pt):
            return origin + (rot_m @ Vector(local_pt))

        treads = [(0.24, 1.05), (0.48, 0.74), (0.72, 0.43), (0.96, 0.14)]
        for i, (tz, ty) in enumerate(treads):
            p = place((0.0, ty, tz))
            add_box(
                f"stairs_{tag}_tread_{i}",
                (0.96, 0.30, 0.055),
                col,
                mats["chrome_steel"],
                location=p,
                rotation=(0, 0, yaw),
                bevel=0.008,
            )
            p_grip = place((0.0, ty, tz + 0.03))
            add_box(
                f"stairs_{tag}_grip_{i}",
                (0.86, 0.20, 0.01),
                col,
                mats["dark_rubber"],
                location=p_grip,
                rotation=(0, 0, yaw),
            )

        # Diagonal side stringers + tubular handrails
        for side_x, s_tag in [(-0.48, "l"), (0.48, "r")]:
            s_start = place((side_x, 1.18, 0.04))
            s_end = place((side_x, 0.02, 0.98))
            add_tube_curve(f"stairs_{tag}_stringer_{s_tag}", [s_start, s_end], 0.032, 8, col, mats["dark_frame"])
            # Handrail posts + curved rail
            r0 = place((side_x, 1.12, 0.14))
            r1 = place((side_x, 1.12, 0.96))
            r2 = place((side_x, 0.10, 1.72))
            r3 = place((side_x, 0.10, 0.98))
            add_tube_curve(f"stairs_{tag}_rail_{s_tag}", [r0, r1, r2, r3], 0.02, 8, col, mats["chrome_steel"])

    # Red corner stairs (south-west side in Three.js -> Blender -Y)
    add_ring_stairs("red", -2.35, -DECK_W * 0.5 - 0.02, math.pi)
    # Blue corner stairs (north-east side in Three.js -> Blender +Y)
    add_ring_stairs("blue", 2.35, DECK_W * 0.5 + 0.02, 0.0)

    # 6. Corner Stools, Buckets & Draped Corner Towels (resting cleanly outside ropes on apron)
    for tag, sx, sy, c_mat in [
        ("red", -3.45, -2.55, mats["corner_red"]),
        ("blue", 3.45, 2.55, mats["corner_blue"]),
    ]:
        # Padded corner stool resting on floor right by stairs
        add_cylinder(f"corner_stool_seat_{tag}", 0.19, 0.19, 0.06, 14, col, c_mat, location=(sx * 1.16, sy * 1.16, 0.46))
        for leg_i in range(3):
            ang = leg_i * (2 * math.pi / 3)
            lx = sx * 1.16 + math.cos(ang) * 0.13
            ly = sy * 1.16 + math.sin(ang) * 0.13
            add_cylinder(f"corner_stool_leg_{tag}_{leg_i}", 0.014, 0.014, 0.44, 8, col, mats["chrome_steel"], location=(lx, ly, 0.22))
        # Stainless spit/water bucket
        add_cylinder(f"corner_bucket_{tag}", 0.14, 0.18, 0.34, 14, col, mats["chrome_steel"], location=(sx * 1.24, sy * 0.98, 0.17))


def build_arena_shell(col, mats):
    """Build complete televised indoor boxing stadium: tiered bowl, dome roof, trusses, spotlights, walkout stage, press desks."""
    # 1. Arena Concourse Floor & Ringside Carpet Mat
    bm_floor = bmesh.new()
    bmesh.ops.create_circle(bm_floor, cap_ends=True, cap_tris=False, radius=30.0, segments=48)
    make_mesh_obj("arena_concourse_floor", bm_floor, col, mats["arena_floor"], location=(0, 0, 0.0))

    # Ringside dark plush floor surround mat
    add_box("ringside_carpet_mat", (12.2, 12.2, 0.02), col, mats["ringside_mat"], location=(0, 0, 0.01), bevel=0.005)
    # Gold perimeter floor frame around ringside zone
    for sx, sy, wx, wy, tag in [
        (0, -6.12, 12.3, 0.08, "s"),
        (0, 6.12, 12.3, 0.08, "n"),
        (-6.12, 0, 0.08, 12.3, "w"),
        (6.12, 0, 0.08, 12.3, "e"),
    ]:
        add_box(f"ringside_border_{tag}", (wx, wy, 0.025), col, mats["gold_metal"], location=(sx, sy, 0.013))

    # 2. Judges, Timekeeper & Broadcast Commentary Tables (4 ringside positions)
    for tag, tx, ty, yaw in [
        ("judges_south", 0.0, -4.45, 0.0),
        ("press_west", -4.65, 0.0, math.pi * 0.5),
        ("press_east", 4.65, 0.0, -math.pi * 0.5),
    ]:
        add_box(f"desk_{tag}", (3.4, 0.72, 0.82), col, mats["desk_wood"], location=(tx, ty, 0.41), rotation=(0, 0, yaw), bevel=0.015)
        add_box(f"desk_fascia_{tag}", (3.32, 0.05, 0.10), col, mats["led_gold"], location=(tx, ty - 0.36 if yaw == 0 else ty, 0.72), rotation=(0, 0, yaw))
        # Broadcast monitors on desk
        for m_off in [-0.95, 0.0, 0.95]:
            rot_m = Matrix.Rotation(yaw, 4, "Z")
            mp = Vector((tx, ty, 0.94)) + (rot_m @ Vector((m_off, 0.05, 0.0)))
            add_box(f"desk_mon_{tag}_{m_off:+.1f}", (0.42, 0.04, 0.24), col, mats["dark_frame"], location=mp, rotation=(0.22, 0, yaw))
    # Brass Championship Ring Bell on Judges Table
    add_cylinder("ring_bell_base", 0.16, 0.18, 0.06, 16, col, mats["dark_frame"], location=(1.22, -4.45, 0.85))
    add_cylinder("ring_bell_dome", 0.14, 0.05, 0.11, 18, col, mats["gold_metal"], location=(1.22, -4.45, 0.93))

    # 3. Ringside Broadcast Boom Cameras (2 corners)
    for tag, cx, cy, aim_yaw in [("cam_sw", -5.2, -5.0, 0.78), ("cam_se", 5.2, -5.0, 2.36)]:
        add_cylinder(f"tv_cam_tripod_{tag}", 0.05, 0.18, 1.35, 8, col, mats["dark_frame"], location=(cx, cy, 0.675))
        add_box(f"tv_cam_body_{tag}", (0.28, 0.52, 0.26), col, mats["dark_frame"], location=(cx, cy, 1.48), rotation=(0, 0, aim_yaw), bevel=0.02)
        add_cylinder(f"tv_cam_lens_{tag}", 0.075, 0.09, 0.30, 12, col, mats["chrome_steel"], location=(cx + math.cos(aim_yaw) * 0.30, cy + math.sin(aim_yaw) * 0.30, 1.48), rotation=(0, math.pi * 0.5, aim_yaw))

    # 4. Multi-Tier Championship Stadium Seating Bowl (Octagonal Stadium Tiers + Balcony + Outer Dome Wall)
    # Build 4 sides around ring leaving clean Walkout Stage opening on +Y (Three.js -Z)
    # Lower + Mid Grandstand Tiers (7 stepped rows)
    tier_specs = [
        # (inner_dist, riser_z, depth, height)
        (6.4, 0.18, 1.15, 0.36),
        (7.55, 0.58, 1.15, 0.44),
        (8.70, 1.06, 1.20, 0.52),
        (9.90, 1.62, 1.20, 0.58),
        (11.10, 2.24, 1.25, 0.64),
        (12.35, 2.92, 1.25, 0.70),
        (13.60, 3.66, 1.35, 0.76),
    ]
    for t_idx, (dist, rz, dep, h) in enumerate(tier_specs):
        span = dist * 2.0 + dep * 2.0
        # South (-Y), West (-X), East (+X) full stands
        add_box(f"tier_s_{t_idx}", (span, dep, h), col, mats["concrete_dark"], location=(0, -dist - dep * 0.5, rz))
        add_box(f"tier_w_{t_idx}", (dep, span, h), col, mats["concrete_dark"], location=(-dist - dep * 0.5, 0, rz))
        add_box(f"tier_e_{t_idx}", (dep, span, h), col, mats["concrete_dark"], location=(dist + dep * 0.5, 0, rz))
        # North (+Y) split left & right of walkout ramp (keep X in [-2.3, +2.3] open for walkout!)
        half_w = max(2.2, (span * 0.5) - 2.35)
        add_box(f"tier_nl_{t_idx}", (half_w, dep, h), col, mats["concrete_dark"], location=(-2.35 - half_w * 0.5, dist + dep * 0.5, rz))
        add_box(f"tier_nr_{t_idx}", (half_w, dep, h), col, mats["concrete_dark"], location=(2.35 + half_w * 0.5, dist + dep * 0.5, rz))

        # Subtle warm amber safety edge strips on mid-tier stairs
        if t_idx in (2, 4, 6):
            for aisle_x in [-4.5, 4.5]:
                add_box(f"aisle_strip_s_{t_idx}_{aisle_x:+.0f}", (0.55, 0.08, 0.03), col, mats["led_amber"], location=(aisle_x, -dist - 0.02, rz + h * 0.5))

    # Mezzanine Balcony Fascia & Continuous LED Ribbon Ring (Z = 5.4m)
    bal_r = 15.6
    bal_span = bal_r * 2.0 + 3.6
    for tag, bx, by, wx, wy in [
        ("south", 0, -bal_r, bal_span, 0.55),
        ("north", 0, bal_r, bal_span, 0.55),
        ("west", -bal_r, 0, 0.55, bal_span),
        ("east", bal_r, 0, 0.55, bal_span),
    ]:
        add_box(f"balcony_fascia_{tag}", (wx, wy, 1.15), col, mats["stadium_wall"], location=(bx, by, 5.45))
        # Illuminated LED Ribbon Strip along balcony front
        in_x = -0.32 if bx > 0 else (0.32 if bx < 0 else 0)
        in_y = -0.32 if by > 0 else (0.32 if by < 0 else 0)
        add_box(
            f"balcony_led_ribbon_{tag}",
            (wx - 0.6 if wx > 2 else 0.08, wy - 0.6 if wy > 2 else 0.08, 0.34),
            col,
            mats["led_gold"],
            location=(bx + in_x, by + in_y, 5.45),
        )

    # Upper Deck Tiered Seating Bowl (Z = 6.2m .. 9.8m)
    upper_specs = [
        (16.4, 6.45, 1.5, 0.72),
        (17.9, 7.25, 1.5, 0.78),
        (19.4, 8.10, 1.6, 0.84),
        (21.0, 9.00, 1.8, 0.90),
    ]
    for u_idx, (dist, rz, dep, h) in enumerate(upper_specs):
        span = dist * 2.0 + dep * 2.0
        add_box(f"upper_s_{u_idx}", (span, dep, h), col, mats["concrete_mid"], location=(0, -dist - dep * 0.5, rz))
        add_box(f"upper_n_{u_idx}", (span, dep, h), col, mats["concrete_mid"], location=(0, dist + dep * 0.5, rz))
        add_box(f"upper_w_{u_idx}", (dep, span, h), col, mats["concrete_mid"], location=(-dist - dep * 0.5, 0, rz))
        add_box(f"upper_e_{u_idx}", (dep, span, h), col, mats["concrete_mid"], location=(dist + dep * 0.5, 0, rz))

    # 5. Enclosing Outer Stadium Perimeter Wall, Structural Columns & Acoustic Roof Dome
    wall_r = 23.2
    wall_span = wall_r * 2.0 + 1.2
    for tag, wx, wy, sx, sy in [
        ("south", 0, -wall_r, wall_span, 0.8),
        ("north", 0, wall_r, wall_span, 0.8),
        ("west", -wall_r, 0, 0.8, wall_span),
        ("east", wall_r, 0, 0.8, wall_span),
    ]:
        add_box(f"outer_wall_{tag}", (sx, sy, 14.5), col, mats["stadium_wall"], location=(wx, wy, 7.25))

    # 16 Architectural Stadium Wall Columns + Upper Roof Ribs
    for i in range(16):
        ang = (2.0 * math.pi * i) / 16.0
        px = math.cos(ang) * 22.4
        py = math.sin(ang) * 22.4
        add_box(f"stadium_col_{i}", (0.75, 0.75, 14.2), col, mats["dark_frame"], location=(px, py, 7.1), rotation=(0, 0, ang))
        # Structural roof rib sweeping inward from column top to ceiling crown
        add_tube_curve(
            f"roof_rib_{i}",
            [(px, py, 13.8), (px * 0.55, py * 0.55, 14.7), (px * 0.16, py * 0.16, 15.0)],
            0.22,
            6,
            col,
            mats["dark_frame"],
        )
    # Dark acoustic stadium ceiling cap (closes top completely)
    bm_roof = bmesh.new()
    bmesh.ops.create_circle(bm_roof, cap_ends=True, cap_tris=False, radius=32.0, segments=32)
    make_mesh_obj("arena_roof_cap", bm_roof, col, mats["roof_dark"], location=(0, 0, 15.1), rotation=(math.pi, 0, 0))

    # 6. Grand Championship Entrance Walkout Stage & Illuminated Tunnel (Blender +Y = Three.js -Z)
    # Red walkout carpet runway with gold border strips
    add_box("walkout_carpet", (2.6, 9.6, 0.03), col, mats["walkout_red"], location=(0, 10.6, 0.015))
    for gx, gtag in [(-1.34, "l"), (1.34, "r")]:
        add_box(f"walkout_edge_{gtag}", (0.10, 9.6, 0.04), col, mats["led_gold"], location=(gx, 10.6, 0.02))
        # Crowd stanchions along walkout aisle
        for sy in [6.8, 8.8, 10.8, 12.8]:
            add_cylinder(f"walkout_post_{gtag}_{sy:.0f}", 0.03, 0.035, 0.92, 8, col, mats["gold_metal"], location=(gx * 1.18, sy, 0.46))

    # Illuminated Stage Portal Arch
    add_box("walkout_tunnel_shell", (4.6, 4.4, 4.2), col, mats["dark_frame"], location=(0, 16.8, 2.1))
    add_box("walkout_portal_void", (2.8, 0.4, 3.2), col, mats["void_black"], location=(0, 14.65, 1.6))
    for px, ptag in [(-1.65, "l"), (1.65, "r")]:
        add_box(f"walkout_pillar_{ptag}", (0.48, 0.72, 4.1), col, mats["stadium_wall"], location=(px, 14.55, 2.05), bevel=0.03)
        add_box(f"walkout_led_pillar_{ptag}", (0.14, 0.12, 3.7), col, mats["led_gold"], location=(px, 14.16, 2.05))
    add_box("walkout_header_beam", (4.5, 0.85, 0.55), col, mats["stadium_wall"], location=(0, 14.55, 4.15), bevel=0.03)
    add_box("walkout_led_arch", (3.8, 0.14, 0.18), col, mats["led_gold"], location=(0, 14.10, 3.92))

    # Flanking Giant Entrance LED Totem Screens
    for sx, stag in [(-3.35, "l"), (3.35, "r")]:
        add_box(f"walkout_totem_frame_{stag}", (1.35, 0.35, 3.8), col, mats["dark_frame"], location=(sx, 14.3, 2.2), rotation=(0, 0, -0.18 if sx < 0 else 0.18))
        add_box(f"walkout_totem_glow_{stag}", (1.15, 0.06, 3.5), col, mats["led_cyan"], location=(sx, 14.10, 2.2), rotation=(0, 0, -0.18 if sx < 0 else 0.18))

    # 7. Overhead Structural Lighting Trusses, Jumbotron Housing & Volumetric Spotlight Fixtures
    TRUSS_Z = 5.95
    INNER_HALF = 4.6
    # Inner square ring truss (authentic lattice!)
    build_truss_segment("truss_inner_n", (-INNER_HALF, INNER_HALF, TRUSS_Z), (INNER_HALF, INNER_HALF, TRUSS_Z), 0.36, 0.36, 12, col, mats["truss_steel"])
    build_truss_segment("truss_inner_s", (-INNER_HALF, -INNER_HALF, TRUSS_Z), (INNER_HALF, -INNER_HALF, TRUSS_Z), 0.36, 0.36, 12, col, mats["truss_steel"])
    build_truss_segment("truss_inner_w", (-INNER_HALF, -INNER_HALF, TRUSS_Z), (-INNER_HALF, INNER_HALF, TRUSS_Z), 0.36, 0.36, 12, col, mats["truss_steel"])
    build_truss_segment("truss_inner_e", (INNER_HALF, -INNER_HALF, TRUSS_Z), (INNER_HALF, INNER_HALF, TRUSS_Z), 0.36, 0.36, 12, col, mats["truss_steel"])

    # Outer stadium catwalk truss ring (Z = 8.4m)
    OUTER_HALF = 9.4
    OUTER_Z = 8.4
    build_truss_segment("truss_outer_n", (-OUTER_HALF, OUTER_HALF, OUTER_Z), (OUTER_HALF, OUTER_HALF, OUTER_Z), 0.48, 0.48, 16, col, mats["truss_steel"])
    build_truss_segment("truss_outer_s", (-OUTER_HALF, -OUTER_HALF, OUTER_Z), (OUTER_HALF, -OUTER_HALF, OUTER_Z), 0.48, 0.48, 16, col, mats["truss_steel"])
    build_truss_segment("truss_outer_w", (-OUTER_HALF, -OUTER_HALF, OUTER_Z), (-OUTER_HALF, OUTER_HALF, OUTER_Z), 0.48, 0.48, 16, col, mats["truss_steel"])
    build_truss_segment("truss_outer_e", (OUTER_HALF, -OUTER_HALF, OUTER_Z), (OUTER_HALF, OUTER_HALF, OUTER_Z), 0.48, 0.48, 16, col, mats["truss_steel"])

    # Suspension cables to roof
    for cx in (-INNER_HALF, INNER_HALF):
        for cy in (-INNER_HALF, INNER_HALF):
            add_tube_curve(f"truss_cable_{cx:+.0f}_{cy:+.0f}", [(cx, cy, TRUSS_Z + 0.2), (cx * 1.15, cy * 1.15, 14.8)], 0.025, 6, col, mats["chrome_steel"])

    # Central 4-Sided Jumbotron Housing & LED Canopy Frame (aligned with BoxingVenueBuilder scoreboard at Z=6.17m)
    add_box("jumbotron_housing", (3.52, 3.52, 1.38), col, mats["dark_frame"], location=(0, 0, 6.20), bevel=0.06)
    add_box("jumbotron_gold_crown_top", (3.62, 3.62, 0.09), col, mats["led_gold"], location=(0, 0, 6.92))
    add_box("jumbotron_gold_crown_bot", (3.62, 3.62, 0.09), col, mats["led_gold"], location=(0, 0, 5.48))
    # Overhead ring softbox panel under jumbotron
    add_box("jumbotron_underlight_panel", (2.8, 2.8, 0.05), col, mats["spot_lens"], location=(0, 0, 5.42))

    # 12 Mounted Broadcast Spotlight Housings + Emissive Lenses + Volumetric Light Cones
    spot_coords = [
        (-4.5, -3.2), (-4.5, 0.0), (-4.5, 3.2),
        (4.5, -3.2), (4.5, 0.0), (4.5, 3.2),
        (-2.2, -4.5), (2.2, -4.5),
        (-2.2, 4.5), (2.2, 4.5),
        (-7.8, -7.8), (7.8, 7.8),
    ]
    for s_idx, (sx, sy) in enumerate(spot_coords):
        sz = TRUSS_Z - 0.28 if abs(sx) < 6 else OUTER_Z - 0.35
        target = Vector((sx * 0.18, sy * 0.18, 1.05))
        origin = Vector((sx, sy, sz))
        aim_vec = (target - origin).normalized()
        aim_q = Vector((0, 0, -1)).rotation_difference(aim_vec)
        aim_e = aim_q.to_euler()

        add_cylinder(f"spot_housing_{s_idx}", 0.14, 0.11, 0.36, 12, col, mats["dark_frame"], location=origin, rotation=aim_e)
        lens_pos = origin + aim_vec * 0.19
        add_cylinder(f"spot_lens_{s_idx}", 0.125, 0.125, 0.03, 12, col, mats["spot_lens"], location=lens_pos, rotation=aim_e)

        # Open-ended volumetric light cone mesh (Three.js applies smooth gradient fade + AdditiveBlending)
        cone_len = (target - origin).length * 0.86
        cone_mid = origin + aim_vec * (cone_len * 0.5 + 0.18)
        add_cylinder(
            f"spotlight_cone_{s_idx}",
            1.35,
            0.13,
            cone_len,
            16,
            col,
            mats["volumetric_beam"],
            location=cone_mid,
            rotation=aim_e,
            cap_ends=False,
        )


def export_collection_glb(col_name, out_path):
    """Select only objects in col_name and export as glTF binary (.glb)."""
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
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=82,
    )
    tris = sum(
        sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        for o in col.all_objects
        if o.type == "MESH"
    )
    return {"path": out_path, "bytes": os.path.getsize(out_path), "objects": len(col.all_objects), "tris": tris}


def setup_preview_lighting_and_render():
    """Add Blender preview camera & studio arena lights and render verification views."""
    preview_col = get_or_create_collection("PreviewLighting")
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    if scene.world and scene.world.use_nodes:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.015, 0.022, 0.04, 1.0)
            bg.inputs[1].default_value = 0.5

    # Overhead Ring Key Spotlights
    for tag, pos, energy, color in [
        ("Key_Main", (0, 0, 5.35), 2200, (1.0, 0.96, 0.90)),
        ("Rim_Warm", (-5.5, 4.5, 5.2), 950, (1.0, 0.78, 0.42)),
        ("Rim_Cool", (5.5, -4.5, 5.2), 950, (0.45, 0.72, 1.0)),
        ("Stage_Gold", (0, 12.5, 4.8), 1100, (1.0, 0.82, 0.35)),
    ]:
        ldata = bpy.data.lights.new(name=tag, type="SPOT" if "Key" in tag else "AREA")
        ldata.energy = energy
        ldata.color = color
        if ldata.type == "SPOT":
            ldata.spot_size = math.radians(78)
            ldata.spot_blend = 0.45
        else:
            ldata.size = 3.2
        lobj = bpy.data.objects.new(tag, ldata)
        lobj.location = pos
        direction = Vector((0, 0, 1.2)) - Vector(pos)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        link_obj(lobj, preview_col)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 28
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    link_obj(cam_obj, preview_col)
    scene.camera = cam_obj

    views = [
        ("arena_broadcast_view.png", (7.6, -8.4, 4.6), (0.0, 0.5, 1.65), 32),
        ("arena_wide_establishing.png", (11.5, -12.8, 7.2), (0.0, 2.0, 2.2), 24),
        ("ring_closeup_corner.png", (-4.8, -5.2, 2.6), (-1.4, -1.4, 1.5), 35),
    ]
    rendered = []
    for fname, loc, target, lens in views:
        cam_data.lens = lens
        cam_obj.location = loc
        cam_obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        out_png = os.path.join(RENDER_DIR, fname)
        scene.render.filepath = out_png
        bpy.ops.render.render(write_still=True)
        rendered.append(out_png)
    return rendered


def main(export_glbs=True):
    clear_scene_safely()

    mats = {
        "canvas": make_canvas_mat(),
        "apron": make_pbr_mat("ring_apron", (0.05, 0.07, 0.13), roughness=0.72, metallic=0.05),
        "chrome_steel": make_pbr_mat("ring_steel", (0.72, 0.75, 0.80), roughness=0.24, metallic=0.88),
        "dark_frame": make_pbr_mat("ring_dark_frame", (0.07, 0.09, 0.13), roughness=0.45, metallic=0.68),
        "truss_steel": make_pbr_mat("arena_truss_steel", (0.18, 0.21, 0.26), roughness=0.38, metallic=0.82),
        "dark_rubber": make_pbr_mat("dark_rubber", (0.04, 0.04, 0.05), roughness=0.92, metallic=0.0),
        "gold_metal": make_pbr_mat("championship_gold", (0.88, 0.68, 0.18), roughness=0.28, metallic=0.78),
        "corner_red": make_pbr_mat("corner_red", (0.76, 0.09, 0.13), roughness=0.38, metallic=0.06),
        "corner_blue": make_pbr_mat("corner_blue", (0.08, 0.30, 0.82), roughness=0.38, metallic=0.06),
        "corner_neutral": make_pbr_mat("corner_neutral", (0.90, 0.92, 0.95), roughness=0.42, metallic=0.04),
        "rope_gold": make_pbr_mat("rope_gold", (0.92, 0.70, 0.16), roughness=0.36, metallic=0.18),
        "rope_red": make_pbr_mat("rope_red", (0.76, 0.10, 0.14), roughness=0.40, metallic=0.08),
        "rope_white": make_pbr_mat("rope_white", (0.90, 0.92, 0.96), roughness=0.42, metallic=0.04),
        "arena_floor": make_pbr_mat("arena_floor", (0.04, 0.05, 0.08), roughness=0.62, metallic=0.12),
        "ringside_mat": make_pbr_mat("ringside_mat", (0.08, 0.09, 0.14), roughness=0.85, metallic=0.04),
        "desk_wood": make_pbr_mat("desk_wood", (0.07, 0.09, 0.15), roughness=0.35, metallic=0.22),
        "concrete_dark": make_pbr_mat("concrete_dark", (0.07, 0.08, 0.12), roughness=0.88, metallic=0.04),
        "concrete_mid": make_pbr_mat("concrete_mid", (0.09, 0.11, 0.16), roughness=0.85, metallic=0.05),
        "stadium_wall": make_pbr_mat("stadium_wall", (0.05, 0.07, 0.11), roughness=0.72, metallic=0.18),
        "roof_dark": make_pbr_mat("roof_dark", (0.02, 0.03, 0.05), roughness=0.95, metallic=0.05),
        "walkout_red": make_pbr_mat("walkout_red", (0.48, 0.05, 0.08), roughness=0.78, metallic=0.04),
        "void_black": make_pbr_mat("void_black", (0.01, 0.01, 0.02), roughness=0.98, metallic=0.0),
        "led_gold": make_pbr_mat("led_gold", (0.98, 0.78, 0.18), roughness=0.2, emission=(1.0, 0.76, 0.16), emission_strength=2.6),
        "led_amber": make_pbr_mat("led_amber", (0.96, 0.56, 0.12), roughness=0.2, emission=(1.0, 0.58, 0.12), emission_strength=1.8),
        "led_cyan": make_pbr_mat("led_cyan", (0.18, 0.65, 0.98), roughness=0.2, emission=(0.15, 0.62, 1.0), emission_strength=2.2),
        "spot_lens": make_pbr_mat("spot_lens", (1.0, 0.98, 0.92), roughness=0.1, emission=(1.0, 0.97, 0.88), emission_strength=5.0),
        "volumetric_beam": make_pbr_mat("volumetric_beam", (0.95, 0.96, 1.0), roughness=0.9, emission=(0.95, 0.96, 1.0), emission_strength=0.35, alpha=0.028),
    }

    ring_col = get_or_create_collection("BoxingRing")
    arena_col = get_or_create_collection("ArenaShell")

    build_boxing_ring(ring_col, mats)
    build_arena_shell(arena_col, mats)

    # Save master .blend source file
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    renders = []
    exports = {}
    if export_glbs:
        exports["ring"] = export_collection_glb("BoxingRing", RING_GLB)
        exports["arena"] = export_collection_glb("ArenaShell", ARENA_GLB)

    return {"blend": BLEND_OUT, "exports": exports, "renders": renders}

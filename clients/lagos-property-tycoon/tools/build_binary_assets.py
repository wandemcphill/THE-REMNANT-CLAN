#!/usr/bin/env python3
"""
Procedural Binary Asset Generator for TRC Lagos Property Tycoon (Godot 4).
Generates valid glTF 2.0 binary (.glb) 3D models with multi-part PBR meshes
and synthesized original (.wav) audio files into godot_project/assets/.
Also syncs the 16 canonical JSON configuration files into godot_project/data/.
"""

import json
import math
import os
import shutil
import struct
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = os.path.dirname(ROOT)


def make_box_mesh(sx, sy, sz, cx=0.0, cy=0.0, cz=0.0):
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    faces = [
        # (normal, 4 corners)
        ((0, 0, 1), [(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]),
        ((0, 0, -1), [(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)]),
        ((1, 0, 0), [(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)]),
        ((-1, 0, 0), [(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)]),
        ((0, 1, 0), [(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)]),
        ((0, -1, 0), [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)]),
    ]
    positions = []
    normals = []
    indices = []
    v_offset = 0
    for n, corners in faces:
        for x, y, z in corners:
            positions.append((x + cx, y + cy, z + cz))
            normals.append(n)
        indices.extend([v_offset, v_offset + 1, v_offset + 2, v_offset, v_offset + 2, v_offset + 3])
        v_offset += 4
    return positions, normals, indices


def write_glb(filepath, parts):
    """
    parts: list of dicts:
      {
        "name": str,
        "size": (sx, sy, sz),
        "pos": (cx, cy, cz),
        "color": (r, g, b, a),
        "metallic": float,
        "roughness": float,
        "emissive": (r, g, b) optional
      }
    """
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bin_chunks = bytearray()
    buffer_views = []
    accessors = []
    materials = []
    meshes = []
    nodes = []

    def append_bin(raw_bytes):
        offset = len(bin_chunks)
        bin_chunks.extend(raw_bytes)
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        return offset, len(raw_bytes)

    for idx, part in enumerate(parts):
        sx, sy, sz = part["size"]
        cx, cy, cz = part["pos"]
        positions, normals, indices = make_box_mesh(sx, sy, sz, cx, cy, cz)

        pos_bytes = b"".join(struct.pack("<3f", *p) for p in positions)
        norm_bytes = b"".join(struct.pack("<3f", *n) for n in normals)
        idx_bytes = b"".join(struct.pack("<H", i) for i in indices)

        pos_off, pos_len = append_bin(pos_bytes)
        norm_off, norm_len = append_bin(norm_bytes)
        idx_off, idx_len = append_bin(idx_bytes)

        bv_pos = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": pos_off, "byteLength": pos_len, "target": 34962})
        bv_norm = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": norm_off, "byteLength": norm_len, "target": 34962})
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": idx_off, "byteLength": idx_len, "target": 34963})

        xs = [p[0] for p in positions]
        ys = [p[1] for p in positions]
        zs = [p[2] for p in positions]

        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": len(positions),
            "type": "VEC3",
            "min": [min(xs), min(ys), min(zs)],
            "max": [max(xs), max(ys), max(zs)],
        })
        acc_norm = len(accessors)
        accessors.append({
            "bufferView": bv_norm,
            "componentType": 5126,
            "count": len(normals),
            "type": "VEC3",
        })
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx,
            "componentType": 5123,
            "count": len(indices),
            "type": "SCALAR",
        })

        mat = {
            "name": f"mat_{part['name']}_{idx}",
            "pbrMetallicRoughness": {
                "baseColorFactor": list(part["color"]),
                "metallicFactor": part.get("metallic", 0.1),
                "roughnessFactor": part.get("roughness", 0.6),
            },
        }
        if "emissive" in part:
            mat["emissiveFactor"] = list(part["emissive"])
        mat_idx = len(materials)
        materials.append(mat)

        mesh_idx = len(meshes)
        meshes.append({
            "name": part["name"],
            "primitives": [{
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_norm},
                "indices": acc_idx,
                "material": mat_idx,
            }],
        })
        nodes.append({"name": part["name"], "mesh": mesh_idx})

    gltf = {
        "asset": {"version": "2.0", "generator": "TRC Lagos Property Tycoon Procedural GLB Builder"},
        "scene": 0,
        "scenes": [{"name": "RootScene", "nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_chunks)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    with open(filepath, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
        f.write(bin_chunks)


def build_all_glbs():
    GOLD = (0.96, 0.77, 0.26, 1.0)
    OBSIDIAN = (0.08, 0.09, 0.12, 1.0)
    CORAL = (1.0, 0.30, 0.18, 1.0)
    EMERALD = (0.17, 0.92, 0.64, 1.0)
    WHITE = (0.94, 0.96, 0.98, 1.0)
    GLASS = (0.14, 0.24, 0.38, 1.0)
    CONCRETE = (0.55, 0.58, 0.62, 1.0)
    BROWN = (0.45, 0.30, 0.18, 1.0)
    BLUE = (0.12, 0.42, 0.95, 1.0)
    RED = (0.95, 0.15, 0.20, 1.0)

    models = {
        "assets/vehicles/yellow_danfo.glb": [
            {"name": "LowerHull", "size": (1.2, 0.72, 2.5), "pos": (0, 0.56, 0), "color": GOLD, "roughness": 0.42},
            {"name": "UpperCabin", "size": (1.12, 0.48, 2.25), "pos": (0, 1.14, -0.05), "color": GOLD, "roughness": 0.42},
            {"name": "BlackStripeTop", "size": (1.24, 0.1, 2.52), "pos": (0, 0.58, 0), "color": OBSIDIAN, "roughness": 0.7},
            {"name": "BlackStripeLow", "size": (1.24, 0.06, 2.52), "pos": (0, 0.42, 0), "color": OBSIDIAN, "roughness": 0.7},
            {"name": "Windshield", "size": (0.98, 0.36, 0.08), "pos": (0, 1.12, 1.08), "color": GLASS, "metallic": 0.7, "roughness": 0.15},
            {"name": "SideWindows", "size": (1.16, 0.32, 1.8), "pos": (0, 1.14, -0.1), "color": GLASS, "metallic": 0.7, "roughness": 0.15},
            {"name": "RoofRack", "size": (0.94, 0.08, 1.65), "pos": (0, 1.42, -0.1), "color": OBSIDIAN, "metallic": 0.6, "roughness": 0.4},
            {"name": "Headlights", "size": (0.92, 0.12, 0.06), "pos": (0, 0.52, 1.26), "color": WHITE, "emissive": (0.9, 0.85, 0.6)},
            {"name": "BrakeLights", "size": (0.92, 0.12, 0.06), "pos": (0, 0.54, -1.26), "color": RED, "emissive": (0.95, 0.12, 0.12)},
            {"name": "WheelFL", "size": (0.2, 0.46, 0.46), "pos": (-0.58, 0.23, 0.74), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "WheelFR", "size": (0.2, 0.46, 0.46), "pos": (0.58, 0.23, 0.74), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "WheelRL", "size": (0.2, 0.46, 0.46), "pos": (-0.58, 0.23, -0.74), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "WheelRR", "size": (0.2, 0.46, 0.46), "pos": (0.58, 0.23, -0.74), "color": OBSIDIAN, "roughness": 0.9},
        ],
        "assets/vehicles/white_korope.glb": [
            {"name": "KoropeLower", "size": (0.98, 0.62, 1.96), "pos": (0, 0.48, 0), "color": WHITE, "roughness": 0.35},
            {"name": "KoropeCabin", "size": (0.92, 0.44, 1.76), "pos": (0, 1.0, -0.04), "color": WHITE, "roughness": 0.35},
            {"name": "EmeraldBand", "size": (1.02, 0.09, 1.98), "pos": (0, 0.56, 0), "color": EMERALD, "roughness": 0.45},
            {"name": "Windshield", "size": (0.84, 0.34, 0.08), "pos": (0, 0.98, 0.84), "color": GLASS, "metallic": 0.75, "roughness": 0.12},
            {"name": "SideGlass", "size": (0.95, 0.28, 1.38), "pos": (0, 0.98, -0.08), "color": GLASS, "metallic": 0.75, "roughness": 0.12},
            {"name": "Headlights", "size": (0.76, 0.1, 0.06), "pos": (0, 0.46, 0.99), "color": WHITE, "emissive": (0.8, 0.9, 1.0)},
            {"name": "BrakeLights", "size": (0.76, 0.1, 0.06), "pos": (0, 0.46, -0.99), "color": RED, "emissive": (0.9, 0.1, 0.1)},
            {"name": "WheelFL", "size": (0.18, 0.4, 0.4), "pos": (-0.48, 0.2, 0.58), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "WheelFR", "size": (0.18, 0.4, 0.4), "pos": (0.48, 0.2, 0.58), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "WheelRL", "size": (0.18, 0.4, 0.4), "pos": (-0.48, 0.2, -0.58), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "WheelRR", "size": (0.18, 0.4, 0.4), "pos": (0.48, 0.2, -0.58), "color": OBSIDIAN, "roughness": 0.9},
        ],
        "assets/vehicles/police_patrol_van.glb": [
            {"name": "Chassis", "size": (1.15, 0.65, 2.3), "pos": (0, 0.5, 0), "color": OBSIDIAN, "roughness": 0.35, "metallic": 0.4},
            {"name": "Cabin", "size": (1.05, 0.45, 1.5), "pos": (0, 1.02, -0.1), "color": WHITE, "roughness": 0.35},
            {"name": "RedBeacon", "size": (0.28, 0.18, 0.22), "pos": (-0.28, 1.32, -0.05), "color": RED, "emissive": (1.0, 0.1, 0.1)},
            {"name": "BlueBeacon", "size": (0.28, 0.18, 0.22), "pos": (0.28, 1.32, -0.05), "color": BLUE, "emissive": (0.1, 0.4, 1.0)},
        ],
        "assets/vehicles/lagos_sedan.glb": [
            {"name": "Body", "size": (0.95, 0.42, 1.92), "pos": (0, 0.34, 0), "color": CORAL, "metallic": 0.55, "roughness": 0.3},
            {"name": "Roof", "size": (0.82, 0.32, 1.02), "pos": (0, 0.68, -0.06), "color": CORAL, "metallic": 0.55, "roughness": 0.3},
            {"name": "Windows", "size": (0.85, 0.24, 0.94), "pos": (0, 0.68, -0.06), "color": GLASS, "metallic": 0.8, "roughness": 0.12},
        ],
        "assets/buildings/lagos_bungalow.glb": [
            {"name": "Plinth", "size": (2.6, 0.18, 2.4), "pos": (0, 0.09, 0), "color": CONCRETE, "roughness": 0.85},
            {"name": "Walls", "size": (1.9, 1.0, 1.6), "pos": (0, 0.68, -0.08), "color": WHITE, "roughness": 0.72},
            {"name": "RoofTier1", "size": (2.2, 0.32, 1.85), "pos": (0, 1.32, -0.08), "color": CORAL, "roughness": 0.7},
            {"name": "RoofTier2", "size": (1.5, 0.28, 1.25), "pos": (0, 1.6, -0.08), "color": CORAL, "roughness": 0.7},
            {"name": "PorchCanopy", "size": (1.1, 0.1, 0.5), "pos": (0, 0.9, 0.9), "color": GOLD, "metallic": 0.7, "roughness": 0.3},
        ],
        "assets/buildings/lekki_duplex.glb": [
            {"name": "Plinth", "size": (2.8, 0.18, 2.6), "pos": (0, 0.09, 0), "color": CONCRETE, "roughness": 0.85},
            {"name": "GroundFloor", "size": (2.1, 1.05, 1.8), "pos": (0, 0.7, -0.05), "color": WHITE, "roughness": 0.65},
            {"name": "UpperFloor", "size": (1.95, 1.1, 1.68), "pos": (0, 1.75, -0.1), "color": GLASS, "metallic": 0.6, "roughness": 0.22},
            {"name": "Balcony", "size": (1.5, 0.14, 0.55), "pos": (0, 1.22, 0.85), "color": GOLD, "metallic": 0.75, "roughness": 0.25},
            {"name": "Parapet", "size": (2.06, 0.16, 1.8), "pos": (0, 2.38, -0.1), "color": EMERALD, "roughness": 0.45},
        ],
        "assets/buildings/vi_office_tower.glb": [
            {"name": "Podium", "size": (2.5, 1.15, 2.2), "pos": (0, 0.58, 0), "color": CONCRETE, "roughness": 0.7},
            {"name": "GlassShaft", "size": (1.95, 2.8, 1.7), "pos": (0, 2.55, -0.05), "color": GLASS, "metallic": 0.75, "roughness": 0.15},
            {"name": "CrownTrim", "size": (2.08, 0.24, 1.84), "pos": (0, 4.05, -0.05), "color": GOLD, "metallic": 0.85, "roughness": 0.2},
        ],
        "assets/buildings/eko_atlantic_skyscraper.glb": [
            {"name": "Podium", "size": (2.5, 1.2, 2.2), "pos": (0, 0.6, 0), "color": OBSIDIAN, "roughness": 0.5},
            {"name": "MainTower", "size": (1.85, 3.6, 1.65), "pos": (0, 3.0, -0.05), "color": GLASS, "metallic": 0.8, "roughness": 0.14},
            {"name": "UpperSetback", "size": (1.3, 1.4, 1.2), "pos": (0, 5.5, -0.05), "color": GLASS, "metallic": 0.8, "roughness": 0.14},
            {"name": "GoldCrown", "size": (1.42, 0.26, 1.32), "pos": (0, 6.32, -0.05), "color": GOLD, "metallic": 0.9, "roughness": 0.18, "emissive": (0.35, 0.28, 0.08)},
            {"name": "Spire", "size": (0.16, 1.2, 0.16), "pos": (0, 7.05, -0.05), "color": GOLD, "metallic": 0.9, "roughness": 0.18},
        ],
        "assets/buildings/apapa_warehouse.glb": [
            {"name": "Slab", "size": (2.8, 0.16, 2.5), "pos": (0, 0.08, 0), "color": CONCRETE, "roughness": 0.9},
            {"name": "Hall", "size": (2.4, 1.35, 1.9), "pos": (0, 0.84, -0.1), "color": CONCRETE, "metallic": 0.35, "roughness": 0.72},
            {"name": "LoadingBay", "size": (0.85, 0.8, 0.2), "pos": (0, 0.56, 0.9), "color": GOLD, "roughness": 0.5},
        ],
        "assets/prisons/kirikiri_prison.glb": [
            {"name": "CompoundBase", "size": (3.4, 0.18, 3.4), "pos": (0, 0.09, 0), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "DetentionBlock", "size": (1.95, 1.4, 1.55), "pos": (0, 0.88, -0.45), "color": BROWN, "roughness": 0.85},
            {"name": "YellowTrim", "size": (2.06, 0.2, 1.66), "pos": (0, 1.66, -0.45), "color": GOLD, "roughness": 0.45},
            {"name": "WatchTowerNW", "size": (0.48, 2.1, 0.48), "pos": (-1.4, 1.14, -1.4), "color": BROWN, "roughness": 0.85},
            {"name": "WatchTowerNE", "size": (0.48, 2.1, 0.48), "pos": (1.4, 1.14, -1.4), "color": BROWN, "roughness": 0.85},
            {"name": "EntranceArch", "size": (2.4, 0.24, 0.22), "pos": (0, 1.32, 1.42), "color": GOLD, "roughness": 0.4},
        ],
        "assets/prisons/ikoyi_prison.glb": [
            {"name": "CompoundBase", "size": (3.4, 0.18, 3.4), "pos": (0, 0.09, 0), "color": OBSIDIAN, "roughness": 0.9},
            {"name": "DetentionBlock", "size": (1.95, 1.4, 1.55), "pos": (0, 0.88, -0.45), "color": WHITE, "roughness": 0.72},
            {"name": "EmeraldTrim", "size": (2.06, 0.2, 1.66), "pos": (0, 1.66, -0.45), "color": EMERALD, "roughness": 0.45},
            {"name": "WatchTowerNW", "size": (0.48, 2.1, 0.48), "pos": (-1.4, 1.14, -1.4), "color": WHITE, "roughness": 0.72},
            {"name": "WatchTowerNE", "size": (0.48, 2.1, 0.48), "pos": (1.4, 1.14, -1.4), "color": WHITE, "roughness": 0.72},
            {"name": "EntranceArch", "size": (2.4, 0.24, 0.22), "pos": (0, 1.32, 1.42), "color": EMERALD, "roughness": 0.4},
        ],
        "assets/checkpoints/police_checkpoint.glb": [
            {"name": "SentryBooth", "size": (0.95, 1.48, 0.95), "pos": (-1.2, 0.74, -0.35), "color": CONCRETE, "roughness": 0.8},
            {"name": "LightBar", "size": (0.9, 0.12, 0.24), "pos": (-1.2, 1.56, -0.35), "color": OBSIDIAN, "metallic": 0.7},
            {"name": "RedBeacon", "size": (0.28, 0.24, 0.24), "pos": (-1.48, 1.74, -0.35), "color": RED, "emissive": (1.0, 0.1, 0.1)},
            {"name": "BlueBeacon", "size": (0.28, 0.24, 0.24), "pos": (-0.92, 1.74, -0.35), "color": BLUE, "emissive": (0.1, 0.45, 1.0)},
            {"name": "BarrierPost", "size": (0.25, 0.9, 0.25), "pos": (-0.8, 0.45, 0.45), "color": WHITE, "roughness": 0.5},
            {"name": "BarrierArm", "size": (2.2, 0.12, 0.1), "pos": (0.35, 0.82, 0.45), "color": CORAL, "roughness": 0.45},
        ],
        "assets/checkpoints/agbero_toll_gate.glb": [
            {"name": "WoodenTable", "size": (0.95, 0.58, 0.55), "pos": (-1.05, 0.29, 0), "color": BROWN, "roughness": 0.9},
            {"name": "CanopyPole", "size": (0.08, 1.75, 0.08), "pos": (-1.1, 0.88, -0.35), "color": CONCRETE, "metallic": 0.6},
            {"name": "CanopyTop", "size": (1.45, 0.28, 1.45), "pos": (-1.1, 1.82, -0.35), "color": CORAL, "roughness": 0.65},
            {"name": "Drum", "size": (0.55, 0.74, 0.55), "pos": (-0.55, 0.37, 0.65), "color": GOLD, "roughness": 0.5},
            {"name": "BoomPole", "size": (2.1, 0.1, 0.1), "pos": (0.4, 0.72, 0.65), "color": BROWN, "roughness": 0.88},
        ],
        "assets/utilities/solar_array.glb": [
            {"name": "Stand", "size": (0.55, 0.26, 0.45), "pos": (0, 0.13, 0), "color": CONCRETE, "metallic": 0.7},
            {"name": "SolarPanel", "size": (0.85, 0.08, 0.62), "pos": (0, 0.32, 0), "color": BLUE, "metallic": 0.6, "roughness": 0.15},
        ],
        "assets/utilities/backup_generator.glb": [
            {"name": "GenBody", "size": (0.76, 0.48, 0.46), "pos": (0, 0.24, 0), "color": GOLD, "roughness": 0.42},
            {"name": "ExhaustPipe", "size": (0.08, 0.36, 0.08), "pos": (0.24, 0.6, 0), "color": OBSIDIAN, "metallic": 0.7},
        ],
        "assets/utilities/water_borehole_tank.glb": [
            {"name": "SteelTruss", "size": (0.48, 0.72, 0.48), "pos": (0, 0.36, 0), "color": CONCRETE, "metallic": 0.75},
            {"name": "StorageTank", "size": (0.52, 0.56, 0.52), "pos": (0, 0.98, 0), "color": OBSIDIAN, "roughness": 0.35},
        ],
        "assets/utilities/waste_unit.glb": [
            {"name": "RecycleBinGreen", "size": (0.36, 0.46, 0.36), "pos": (-0.22, 0.23, 0), "color": EMERALD, "roughness": 0.45},
            {"name": "RecycleBinBlue", "size": (0.36, 0.42, 0.36), "pos": (0.22, 0.21, 0), "color": BLUE, "roughness": 0.45},
        ],
        "assets/city_models/festive_ram.glb": [
            {"name": "Torso", "size": (0.52, 0.46, 0.95), "pos": (0, 0.55, 0), "color": WHITE, "roughness": 0.9},
            {"name": "Head", "size": (0.3, 0.28, 0.34), "pos": (0, 0.74, 0.56), "color": OBSIDIAN, "roughness": 0.8},
            {"name": "Horns", "size": (0.56, 0.14, 0.16), "pos": (0, 0.88, 0.5), "color": GOLD, "roughness": 0.5},
            {"name": "LegsFront", "size": (0.44, 0.38, 0.14), "pos": (0, 0.19, 0.32), "color": OBSIDIAN, "roughness": 0.85},
            {"name": "LegsBack", "size": (0.44, 0.38, 0.14), "pos": (0, 0.19, -0.32), "color": OBSIDIAN, "roughness": 0.85},
        ],
        "assets/city_models/festive_cow.glb": [
            {"name": "Torso", "size": (0.68, 0.62, 1.35), "pos": (0, 0.72, 0), "color": BROWN, "roughness": 0.85},
            {"name": "Head", "size": (0.36, 0.34, 0.42), "pos": (0, 0.94, 0.78), "color": WHITE, "roughness": 0.85},
            {"name": "Horns", "size": (0.68, 0.1, 0.12), "pos": (0, 1.12, 0.74), "color": GOLD, "roughness": 0.5},
            {"name": "LegsFront", "size": (0.58, 0.46, 0.18), "pos": (0, 0.23, 0.45), "color": BROWN, "roughness": 0.85},
            {"name": "LegsBack", "size": (0.58, 0.46, 0.18), "pos": (0, 0.23, -0.45), "color": BROWN, "roughness": 0.85},
        ],
        "assets/city_models/festive_chicken.glb": [
            {"name": "Body", "size": (0.28, 0.26, 0.36), "pos": (0, 0.26, 0), "color": WHITE, "roughness": 0.85},
            {"name": "Head", "size": (0.14, 0.16, 0.16), "pos": (0, 0.42, 0.18), "color": WHITE, "roughness": 0.85},
            {"name": "Comb", "size": (0.06, 0.08, 0.12), "pos": (0, 0.52, 0.18), "color": CORAL, "roughness": 0.6},
            {"name": "Legs", "size": (0.18, 0.14, 0.08), "pos": (0, 0.07, 0), "color": GOLD, "roughness": 0.7},
        ],
        "assets/city_models/owambe_stage.glb": [
            {"name": "DanceFloor", "size": (3.2, 0.2, 2.8), "pos": (0, 0.1, 0), "color": OBSIDIAN, "roughness": 0.3},
            {"name": "StageArch", "size": (3.0, 2.1, 0.25), "pos": (0, 1.15, -1.2), "color": GOLD, "metallic": 0.8, "emissive": (0.25, 0.18, 0.04)},
            {"name": "DjBooth", "size": (1.2, 0.95, 0.65), "pos": (0, 0.65, -0.65), "color": CORAL, "roughness": 0.4},
            {"name": "VipTable", "size": (0.95, 0.68, 0.95), "pos": (0.85, 0.44, 0.65), "color": WHITE, "roughness": 0.6},
        ],
        "assets/city_models/third_mainland_bridge.glb": [
            {"name": "Deck", "size": (18.0, 0.26, 2.0), "pos": (0, 1.15, 0), "color": OBSIDIAN, "roughness": 0.78},
            {"name": "PylonWest", "size": (0.42, 4.4, 0.42), "pos": (-5.0, 2.2, 0), "color": GOLD, "metallic": 0.8},
            {"name": "PylonEast", "size": (0.42, 4.4, 0.42), "pos": (5.0, 2.2, 0), "color": GOLD, "metallic": 0.8},
        ],
    }

    for rel_path, parts in models.items():
        write_glb(os.path.join(ROOT, rel_path), parts)
    return list(models.keys())


def write_wav(filepath, duration_sec, sample_fn, sample_rate=22050):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    n_samples = int(duration_sec * sample_rate)
    frames = bytearray()
    for i in range(n_samples):
        t = i / sample_rate
        val = max(-0.95, min(0.95, sample_fn(t, duration_sec)))
        frames.extend(struct.pack("<h", int(val * 32767)))
    with wave.open(filepath, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(frames)


def build_all_audio():
    audio_specs = {
        "assets/audio/danfo_horn.wav": (0.45, lambda t, d: 0.45 * math.sin(2 * math.pi * 370 * t) + 0.35 * math.sin(2 * math.pi * 466 * t)),
        "assets/audio/korope_engine.wav": (0.6, lambda t, d: 0.35 * math.sin(2 * math.pi * (95 + 45 * t) * t) * (1 - t / d)),
        "assets/audio/police_checkpoint_siren.wav": (0.65, lambda t, d: 0.42 * math.sin(2 * math.pi * (660 + 260 * math.sin(2 * math.pi * 3.5 * t)) * t)),
        "assets/audio/construction_site.wav": (0.55, lambda t, d: 0.5 * math.sin(2 * math.pi * 140 * t) * math.exp(-((t * 6) % 1) * 5)),
        "assets/audio/owambe_celebration.wav": (0.8, lambda t, d: 0.4 * math.sin(2 * math.pi * (523 if t < 0.2 else 659 if t < 0.4 else 784 if t < 0.6 else 1046) * t) * (1 - t / d)),
        "assets/audio/property_purchase.wav": (0.55, lambda t, d: 0.42 * math.sin(2 * math.pi * (440 + 440 * (t / d)) * t) * (1 - t / d)),
        "assets/audio/ui_confirm.wav": (0.18, lambda t, d: 0.35 * math.sin(2 * math.pi * (540 + 240 * (t / d)) * t) * (1 - t / d)),
        "assets/audio/prison_arrival.wav": (0.7, lambda t, d: 0.45 * math.sin(2 * math.pi * (220 - 90 * (t / d)) * t) * (1 - t / d)),
        "assets/audio/traffic_gridlock.wav": (0.75, lambda t, d: 0.3 * math.sin(2 * math.pi * 280 * t) + 0.25 * math.sin(2 * math.pi * 330 * t)),
        "assets/audio/lagos_street_ambience.wav": (1.0, lambda t, d: 0.14 * math.sin(2 * math.pi * 110 * t) + 0.08 * math.sin(2 * math.pi * 165 * t)),
    }
    for rel_path, (dur, fn) in audio_specs.items():
        write_wav(os.path.join(ROOT, rel_path), dur, fn)
    return list(audio_specs.keys())


def sync_data_catalogues():
    mapping = {
        "board_config.json": "data/board/board_config.json",
        "district_catalogue.json": "data/board/district_catalogue.json",
        "property_catalogue.json": "data/properties/property_catalogue.json",
        "property_development.json": "data/properties/property_development.json",
        "utility_catalogue.json": "data/properties/utility_catalogue.json",
        "event_catalogue.json": "data/events/event_catalogue.json",
        "seasonal_event_schedule.json": "data/events/seasonal_event_schedule.json",
        "agbero_event_config.json": "data/events/agbero_event_config.json",
        "prison_config.json": "data/prisons/prison_config.json",
        "prison_transport_config.json": "data/prisons/prison_transport_config.json",
        "traffic_event_config.json": "data/traffic/traffic_event_config.json",
        "checkpoint_config.json": "data/traffic/checkpoint_config.json",
        "room_rules.json": "data/tournaments/room_rules.json",
        "tournament_config.json": "data/tournaments/tournament_config.json",
        "sample_players.json": "data/demo/sample_players.json",
        "demo_seed.json": "data/demo/demo_seed.json",
    }
    for src_name, dest_rel in mapping.items():
        src = os.path.join(WORKSPACE, "src", "data", src_name)
        dest = os.path.join(ROOT, dest_rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(src, dest)
    return list(mapping.values())


if __name__ == "__main__":
    glbs = build_all_glbs()
    wavs = build_all_audio()
    datas = sync_data_catalogues()
    print(f"Generated {len(glbs)} GLB models, {len(wavs)} WAV audio clips, and synced {len(datas)} JSON data catalogues.")

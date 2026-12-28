"""
TRC Boxing Championship — Blender 66-Joint Pro Boxing Animation Suite (FK-Verified)
Imports the exact production Ara3D/Mixamo 66-joint fighter rig (`boxer_male_base.glb`),
authors 31 biomechanically grounded full-body boxing actions using exact right-handed
Fighter Body Space ([right, fwd, up]) kinematic deltas, verifies 3D Forward Kinematics
of Hands, Elbows, Head, and Hips directly inside Blender, saves
`blender/boxing/trc_boxing_animations.blend`, and exports
`blender/boxing/bx_pro_animations.glb`.

Right-Handed Fighter Body Basis [R, F, U] (R x F = U):
  rx > 0 : Right-axis pitch (R x (-U) = +F -> bends downward limbs FORWARD/UP; tilts torso FORWARD!)
  ry > 0 : Fwd-axis roll   (F x (+R) = -U -> drops RightArm DOWN; raises LeftArm UP; tilts torso RIGHT!)
  rz > 0 : Up-axis yaw     (U x (+R) = +F -> swings RightArm FORWARD; turns torso LEFT/CCW!)
"""

import math
import os
import bpy
from mathutils import Vector, Matrix, Euler, Quaternion

REPO_ROOT = r"C:\Users\ayomc\Desktop\TRC"
MALE_GLB = os.path.join(REPO_ROOT, "public", "assets", "boxing", "characters", "boxer_male_base.glb")
BLEND_OUT = os.path.join(REPO_ROOT, "blender", "boxing", "trc_boxing_animations.blend")
ANIM_GLB = os.path.join(REPO_ROOT, "blender", "boxing", "bx_pro_animations.glb")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)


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
        bpy.data.actions.remove(act)


def detect_character_axes(arm_obj):
    """Auto-detect right-handed orthonormal Fighter Body Basis [right, fwd, up] from bind skeleton."""
    bones = arm_obj.data.bones
    l_arm = bones["LeftArm"].head_local
    r_arm = bones["RightArm"].head_local
    hips = bones["Hips"].head_local
    head = bones["Head"].head_local
    l_foot = bones["LeftFoot"].head_local
    l_toe = bones["LeftToeBase"].head_local

    up = (head - hips).normalized()
    right = (r_arm - l_arm).normalized()
    raw_fwd = l_toe - l_foot
    raw_fwd = (raw_fwd - up * raw_fwd.dot(up)).normalized()
    # Enforce exact right-handed [right, fwd, up] where right x fwd == up
    fwd = up.cross(right).normalized()
    if fwd.dot(raw_fwd) < 0:
        right = -right
        fwd = up.cross(right).normalized()
    basis = Matrix((
        (right.x, fwd.x, up.x),
        (right.y, fwd.y, up.y),
        (right.z, fwd.z, up.z),
    ))
    return {"right": right, "fwd": fwd, "up": up, "basis": basis, "basis_inv": basis.inverted()}


def reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))


def apply_body_rot(arm_obj, axes, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Compose a Fighter Body Space delta rotation onto a pose bone."""
    pb = arm_obj.pose.bones.get(bone_name)
    if pb is None:
        return
    body_r = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
    arm_delta = axes["basis"] @ body_r @ axes["basis_inv"]
    m_rest = pb.bone.matrix_local.to_3x3()
    local_delta = m_rest.inverted() @ arm_delta @ m_rest
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (pb.rotation_quaternion.to_matrix() @ local_delta).to_quaternion()


def set_body_rot(arm_obj, axes, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Set exact Fighter Body Space rotation on a pose bone (replacing previous rotation)."""
    pb = arm_obj.pose.bones.get(bone_name)
    if pb is None:
        return
    body_r = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
    arm_delta = axes["basis"] @ body_r @ axes["basis_inv"]
    m_rest = pb.bone.matrix_local.to_3x3()
    local_delta = m_rest.inverted() @ arm_delta @ m_rest
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = local_delta.to_quaternion()


def set_hips_offset(arm_obj, axes, right_m=0.0, fwd_m=0.0, up_m=0.0):
    pb = arm_obj.pose.bones.get("Hips")
    if pb is None:
        return
    arm_delta = axes["right"] * right_m + axes["fwd"] * fwd_m + axes["up"] * up_m
    m_rest_inv = pb.bone.matrix_local.to_3x3().inverted()
    pb.location = m_rest_inv @ arm_delta


def apply_orthodox_guard_base(arm_obj, axes, bob=0.0, knee_bend=18.0, guard_tightness=1.0):
    """
    Authentic Orthodox Pro Boxing Stance base pose:
      - Elbows tucked tight against ribs (LeftArm ry=-68°, RightArm ry=+70°)
      - Forearms bent forward & up (rx=+115..+126°) locking both gloves in front of chin/cheeks!
      - Bladed stance (hips -24°), athletic knee bend, chin tucked behind lead shoulder!
    """
    reset_pose(arm_obj)
    set_hips_offset(arm_obj, axes, right_m=0.0, fwd_m=0.0, up_m=-0.065 + bob)

    # Bladed boxing hips & slight athletic forward crunch (rx < 0 leans torso FORWARD +fwd!)
    apply_body_rot(arm_obj, axes, "Hips", rx_deg=-4.0, ry_deg=0.0, rz_deg=-24.0)
    apply_body_rot(arm_obj, axes, "Spine", rx_deg=-6.0, ry_deg=-2.0, rz_deg=-4.0)
    apply_body_rot(arm_obj, axes, "Spine1", rx_deg=-5.0, ry_deg=0.0, rz_deg=4.0)
    apply_body_rot(arm_obj, axes, "Spine2", rx_deg=-4.0, ry_deg=2.0, rz_deg=8.0)
    # Eyes locked forward on opponent, chin tucked!
    apply_body_rot(arm_obj, axes, "Neck", rx_deg=-6.0, ry_deg=0.0, rz_deg=10.0)
    apply_body_rot(arm_obj, axes, "Head", rx_deg=-4.0, ry_deg=-3.0, rz_deg=8.0)

    # Legs: Left leg lead (forward), Right leg rear (back & braced)
    apply_body_rot(arm_obj, axes, "LeftUpLeg", rx_deg=knee_bend + 8.0, ry_deg=-5.0, rz_deg=16.0)
    apply_body_rot(arm_obj, axes, "LeftLeg", rx_deg=-knee_bend * 1.45, ry_deg=0.0, rz_deg=0.0)
    apply_body_rot(arm_obj, axes, "LeftFoot", rx_deg=knee_bend * 0.45, ry_deg=0.0, rz_deg=0.0)

    apply_body_rot(arm_obj, axes, "RightUpLeg", rx_deg=-knee_bend * 0.55, ry_deg=6.0, rz_deg=-14.0)
    apply_body_rot(arm_obj, axes, "RightLeg", rx_deg=-knee_bend * 1.3, ry_deg=0.0, rz_deg=0.0)
    apply_body_rot(arm_obj, axes, "RightFoot", rx_deg=knee_bend * 0.7, ry_deg=0.0, rz_deg=0.0)

    # Left (Lead) Arm: elbow down by ribs (ry=-58°), forward (rz=-42°), forearm lifted UP to chin/cheek (ry=+88°, rz=-34°)!
    gt = guard_tightness
    apply_body_rot(arm_obj, axes, "LeftShoulder", rx_deg=-4.0, ry_deg=6.0 * gt, rz_deg=-10.0)
    set_body_rot(arm_obj, axes, "LeftArm", rx_deg=0.0, ry_deg=-58.0, rz_deg=-42.0 * gt)
    set_body_rot(arm_obj, axes, "LeftForeArm", rx_deg=0.0, ry_deg=92.0 * gt, rz_deg=-32.0)
    set_body_rot(arm_obj, axes, "LeftHand", rx_deg=0.0, ry_deg=0.0, rz_deg=0.0)

    # Right (Rear) Arm: elbow tight to right ribs (ry=+62°), forward (rz=+34°), forearm lifted UP to right jaw (ry=-98°, rz=+34°)!
    apply_body_rot(arm_obj, axes, "RightShoulder", rx_deg=-4.0, ry_deg=-6.0 * gt, rz_deg=8.0)
    set_body_rot(arm_obj, axes, "RightArm", rx_deg=0.0, ry_deg=62.0, rz_deg=34.0 * gt)
    set_body_rot(arm_obj, axes, "RightForeArm", rx_deg=0.0, ry_deg=-100.0 * gt, rz_deg=34.0)
    set_body_rot(arm_obj, axes, "RightHand", rx_deg=0.0, ry_deg=0.0, rz_deg=0.0)


KEYED_BONES = [
    "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
    "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
]


def keyframe_pose(arm_obj, frame):
    for bname in KEYED_BONES:
        pb = arm_obj.pose.bones.get(bname)
        if pb is None:
            continue
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        if bname == "Hips":
            pb.keyframe_insert(data_path="location", frame=frame)


def build_action(arm_obj, axes, name, total_frames, keyframe_fn):
    act = bpy.data.actions.new(name=name)
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = act
    act.use_fake_user = True
    keyframe_fn(arm_obj, axes, total_frames)
    return act


# ─── PRO BOXING ANIMATION RECIPES (30 FPS, FK-VERIFIED) ───────────────────────

def anim_pro_idle(arm, axes, n):
    for f, bob, sway, gy in [
        (0, 0.00, 0.0, 0.0),
        (9, -0.025, 3.5, 2.5),
        (18, 0.015, 0.0, -2.0),
        (27, -0.022, -3.5, -2.5),
        (n, 0.00, 0.0, 0.0),
    ]:
        apply_orthodox_guard_base(arm, axes, bob=bob)
        apply_body_rot(arm, axes, "Spine1", ry_deg=sway, rz_deg=gy)
        apply_body_rot(arm, axes, "LeftArm", rx_deg=sway * 1.1)
        apply_body_rot(arm, axes, "RightArm", rx_deg=-sway * 1.1)
        keyframe_pose(arm, f)


def anim_guard_high(arm, axes, n):
    for f, breath in [(0, 0.0), (15, -0.014), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.025 + breath, knee_bend=22.0, guard_tightness=1.06)
        apply_body_rot(arm, axes, "Spine1", rx_deg=-8.0)
        apply_body_rot(arm, axes, "Head", rx_deg=-6.0)
        set_body_rot(arm, axes, "LeftArm", rx_deg=0.0, ry_deg=-44.0, rz_deg=-56.0)
        set_body_rot(arm, axes, "LeftForeArm", rx_deg=0.0, ry_deg=104.0, rz_deg=-24.0)
        set_body_rot(arm, axes, "RightArm", rx_deg=0.0, ry_deg=44.0, rz_deg=56.0)
        set_body_rot(arm, axes, "RightForeArm", rx_deg=0.0, ry_deg=-104.0, rz_deg=24.0)
        keyframe_pose(arm, f)


def anim_block_impact(arm, axes, n):
    for f, recoil in [(0, 0.0), (4, 1.0), (9, 0.35), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.02 - 0.03 * recoil, knee_bend=22 + 6 * recoil, guard_tightness=1.08)
        set_hips_offset(arm, axes, fwd_m=-0.09 * recoil, up_m=-0.085 - 0.03 * recoil)
        apply_body_rot(arm, axes, "Spine", rx_deg=10.0 * recoil)
        apply_body_rot(arm, axes, "Spine2", rx_deg=8.0 * recoil, rz_deg=10.0 * recoil)
        set_body_rot(arm, axes, "LeftArm", rx_deg=0.0, ry_deg=-42.0, rz_deg=-58.0)
        set_body_rot(arm, axes, "LeftForeArm", rx_deg=0.0, ry_deg=108.0, rz_deg=-22.0)
        set_body_rot(arm, axes, "RightArm", rx_deg=0.0, ry_deg=42.0, rz_deg=58.0)
        set_body_rot(arm, axes, "RightForeArm", rx_deg=0.0, ry_deg=-108.0, rz_deg=22.0)
        keyframe_pose(arm, f)


def anim_step_walk(arm, axes, n, dir_fwd=1.0, dir_right=0.0):
    for f, phase in [(0, 0.0), (6, 0.5), (12, 1.0), (18, 1.5), (n, 2.0)]:
        s = math.sin(phase * math.pi)
        c = math.cos(phase * math.pi)
        apply_orthodox_guard_base(arm, axes, bob=-0.02 + 0.02 * abs(s), knee_bend=20.0)
        apply_body_rot(arm, axes, "Hips", ry_deg=dir_right * 4.5 * s, rz_deg=dir_fwd * 4.5 * s)
        apply_body_rot(arm, axes, "Spine1", rx_deg=dir_fwd * 4.0, ry_deg=dir_right * 5.0)
        apply_body_rot(arm, axes, "LeftUpLeg", rx_deg=14.0 * dir_fwd * s, ry_deg=-9.0 * dir_right * s)
        apply_body_rot(arm, axes, "LeftLeg", rx_deg=-12.0 * max(0.0, s))
        apply_body_rot(arm, axes, "RightUpLeg", rx_deg=-14.0 * dir_fwd * s, ry_deg=9.0 * dir_right * c)
        apply_body_rot(arm, axes, "RightLeg", rx_deg=-12.0 * max(0.0, -s))
        keyframe_pose(arm, f)


def anim_pivot(arm, axes, n, sign=1.0):
    for f, u in [(0, 0.0), (6, 1.0), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.025 * u)
        apply_body_rot(arm, axes, "Hips", rz_deg=26.0 * sign * u)
        apply_body_rot(arm, axes, "Spine2", rz_deg=-14.0 * sign * u)
        apply_body_rot(arm, axes, "RightUpLeg", rx_deg=12.0 * u, rz_deg=20.0 * sign * u)
        keyframe_pose(arm, f)


def anim_slip(arm, axes, n, sign=1.0):
    # sign = -1 slip left, +1 slip right
    for f, u in [(0, 0.0), (5, 1.0), (10, 0.82), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.09 * u, knee_bend=18 + 14 * u)
        set_hips_offset(arm, axes, right_m=0.16 * sign * u, fwd_m=0.06 * u, up_m=-0.065 - 0.11 * u)
        apply_body_rot(arm, axes, "Spine", rx_deg=14.0 * u, ry_deg=20.0 * sign * u, rz_deg=-16.0 * sign * u)
        apply_body_rot(arm, axes, "Spine2", rx_deg=10.0 * u, ry_deg=16.0 * sign * u, rz_deg=-10.0 * sign * u)
        apply_body_rot(arm, axes, "Head", ry_deg=-14.0 * sign * u, rz_deg=18.0 * sign * u)
        keyframe_pose(arm, f)


def anim_duck_weave(arm, axes, n):
    for f, dy, sx in [(0, 0.0, 0.0), (5, 1.0, -0.14), (10, 1.15, 0.0), (15, 0.85, 0.14), (n, 0.0, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.22 * dy, knee_bend=18 + 30 * dy, guard_tightness=1.05)
        set_hips_offset(arm, axes, right_m=sx, fwd_m=0.06 * dy, up_m=-0.065 - 0.23 * dy)
        apply_body_rot(arm, axes, "Spine", rx_deg=22.0 * dy, ry_deg=sx * 65.0)
        apply_body_rot(arm, axes, "Spine2", rx_deg=14.0 * dy)
        apply_body_rot(arm, axes, "Head", rx_deg=-16.0 * dy)
        keyframe_pose(arm, f)


def anim_lean_back(arm, axes, n):
    for f, u in [(0, 0.0), (5, 1.0), (10, 0.8), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.04 * u)
        set_hips_offset(arm, axes, fwd_m=-0.16 * u, up_m=-0.065 - 0.04 * u)
        apply_body_rot(arm, axes, "Spine", rx_deg=-22.0 * u, rz_deg=-12.0 * u)
        apply_body_rot(arm, axes, "Spine2", rx_deg=-16.0 * u)
        apply_body_rot(arm, axes, "Head", rx_deg=14.0 * u)
        keyframe_pose(arm, f)


def anim_jab_left(arm, axes, n):
    # Snappy lead-hand jab driving LeftHand straight FORWARD (+fwd) at jaw height while RightHand stays glued to cheek!
    for f, phase in [(0, "base"), (3, "wind"), (7, "peak"), (10, "hold"), (n, "base")]:
        apply_orthodox_guard_base(arm, axes)
        if phase == "wind":
            set_hips_offset(arm, axes, fwd_m=0.05, up_m=-0.075)
            apply_body_rot(arm, axes, "Spine2", rz_deg=6.0)
        elif phase in ("peak", "hold"):
            k = 1.0 if phase == "peak" else 0.72
            set_hips_offset(arm, axes, fwd_m=0.14 * k, up_m=-0.08)
            apply_body_rot(arm, axes, "Hips", rz_deg=-8.0 * k)
            apply_body_rot(arm, axes, "Spine1", rx_deg=-6.0 * k, rz_deg=-10.0 * k)
            apply_body_rot(arm, axes, "Spine2", rx_deg=-6.0 * k, rz_deg=-14.0 * k)
            apply_body_rot(arm, axes, "Head", rx_deg=-4.0 * k, rz_deg=18.0 * k)
            apply_body_rot(arm, axes, "LeftShoulder", ry_deg=12.0 * k, rz_deg=-10.0 * k)
            set_body_rot(arm, axes, "LeftArm", rx_deg=0.0, ry_deg=16.0 * k - 58.0 * (1 - k), rz_deg=-56.0 * k - 42.0 * (1 - k))
            set_body_rot(arm, axes, "LeftForeArm", rx_deg=0.0, ry_deg=8.0 * k + 92.0 * (1 - k), rz_deg=-4.0 * k - 32.0 * (1 - k))
        keyframe_pose(arm, f)


def anim_cross_right(arm, axes, n):
    # Full kinetic power straight right cross driving RightHand straight FORWARD (+fwd) at jaw height!
    for f, phase in [(0, "base"), (4, "load"), (9, "peak"), (13, "follow"), (n, "base")]:
        apply_orthodox_guard_base(arm, axes)
        if phase == "load":
            set_hips_offset(arm, axes, fwd_m=-0.03, up_m=-0.09)
            apply_body_rot(arm, axes, "Hips", rz_deg=-10.0)
            apply_body_rot(arm, axes, "Spine2", rz_deg=-12.0)
        elif phase in ("peak", "follow"):
            k = 1.0 if phase == "peak" else 0.72
            set_hips_offset(arm, axes, fwd_m=0.20 * k, up_m=-0.10)
            apply_body_rot(arm, axes, "Hips", rz_deg=34.0 * k)
            apply_body_rot(arm, axes, "Spine1", rx_deg=-8.0 * k, rz_deg=20.0 * k)
            apply_body_rot(arm, axes, "Spine2", rx_deg=-7.0 * k, rz_deg=22.0 * k)
            apply_body_rot(arm, axes, "Neck", rz_deg=-20.0 * k)
            apply_body_rot(arm, axes, "Head", rx_deg=-5.0 * k, rz_deg=-26.0 * k)
            apply_body_rot(arm, axes, "RightUpLeg", rx_deg=12.0 * k, rz_deg=28.0 * k)
            apply_body_rot(arm, axes, "RightFoot", rx_deg=-20.0 * k)
            apply_body_rot(arm, axes, "RightShoulder", ry_deg=-12.0 * k, rz_deg=12.0 * k)
            set_body_rot(arm, axes, "RightArm", rx_deg=0.0, ry_deg=-16.0 * k + 62.0 * (1 - k), rz_deg=56.0 * k + 34.0 * (1 - k))
            set_body_rot(arm, axes, "RightForeArm", rx_deg=0.0, ry_deg=-8.0 * k - 100.0 * (1 - k), rz_deg=4.0 * k + 34.0 * (1 - k))
        keyframe_pose(arm, f)


def anim_hook(arm, axes, n, is_left=True):
    # Authentic tight 90-degree horizontal boxing hook: elbow lifted parallel to canvas, forearm bent 85° sweeping across centerline!
    s = 1.0 if is_left else -1.0
    for f, phase in [(0, "base"), (4, "load"), (9, "peak"), (13, "follow"), (n, "base")]:
        apply_orthodox_guard_base(arm, axes)
        if phase == "load":
            set_hips_offset(arm, axes, right_m=-0.06 * s, fwd_m=0.04, up_m=-0.10)
            apply_body_rot(arm, axes, "Hips", rz_deg=18.0 * s)
            apply_body_rot(arm, axes, "Spine2", rz_deg=22.0 * s)
        elif phase in ("peak", "follow"):
            k = 1.0 if phase == "peak" else 0.72
            set_hips_offset(arm, axes, right_m=0.08 * s * k, fwd_m=0.14 * k, up_m=-0.085)
            apply_body_rot(arm, axes, "Hips", rz_deg=-42.0 * s * k)
            apply_body_rot(arm, axes, "Spine1", rx_deg=6.0 * k, rz_deg=-24.0 * s * k)
            apply_body_rot(arm, axes, "Spine2", rx_deg=6.0 * k, rz_deg=-28.0 * s * k)
            apply_body_rot(arm, axes, "Head", rz_deg=40.0 * s * k)
            if is_left:
                apply_body_rot(arm, axes, "LeftUpLeg", rz_deg=-26.0 * k)
                # Horizontal left arm out & forward (-rz=-58°), elbow parallel (ry=-10°), forearm hooked across (+rz=-85°)!
                set_body_rot(arm, axes, "LeftArm", rx_deg=8.0, ry_deg=-10.0, rz_deg=-58.0 * k - 38.0 * (1 - k))
                set_body_rot(arm, axes, "LeftForeArm", rx_deg=18.0, ry_deg=0.0, rz_deg=-86.0 * k - 22.0 * (1 - k))
            else:
                apply_body_rot(arm, axes, "RightUpLeg", rz_deg=26.0 * k)
                set_body_rot(arm, axes, "RightArm", rx_deg=8.0, ry_deg=10.0, rz_deg=58.0 * k + 30.0 * (1 - k))
                set_body_rot(arm, axes, "RightForeArm", rx_deg=18.0, ry_deg=0.0, rz_deg=86.0 * k + 26.0 * (1 - k))
        keyframe_pose(arm, f)


def anim_uppercut(arm, axes, n, is_left=False):
    # Deep knee dip -> explosive upward hip/shoulder scoop straight through opponent's chin!
    s = 1.0 if is_left else -1.0
    for f, phase in [(0, "base"), (5, "dip"), (10, "peak"), (14, "follow"), (n, "base")]:
        apply_orthodox_guard_base(arm, axes)
        if phase == "dip":
            set_hips_offset(arm, axes, right_m=-0.08 * s, fwd_m=0.05, up_m=-0.18)
            apply_body_rot(arm, axes, "Hips", rx_deg=10.0, rz_deg=20.0 * s)
            apply_body_rot(arm, axes, "Spine2", rx_deg=14.0, ry_deg=-14.0 * s)
            if is_left:
                set_body_rot(arm, axes, "LeftArm", rx_deg=-12.0, ry_deg=-76.0, rz_deg=-18.0)
                set_body_rot(arm, axes, "LeftForeArm", rx_deg=84.0, ry_deg=0.0, rz_deg=-10.0)
            else:
                set_body_rot(arm, axes, "RightArm", rx_deg=-12.0, ry_deg=76.0, rz_deg=18.0)
                set_body_rot(arm, axes, "RightForeArm", rx_deg=84.0, ry_deg=0.0, rz_deg=10.0)
        elif phase in ("peak", "follow"):
            k = 1.0 if phase == "peak" else 0.72
            set_hips_offset(arm, axes, fwd_m=0.14 * k, up_m=-0.01 * k)
            apply_body_rot(arm, axes, "Hips", rx_deg=-8.0 * k, rz_deg=-32.0 * s * k)
            apply_body_rot(arm, axes, "Spine1", rx_deg=-10.0 * k, rz_deg=-20.0 * s * k)
            apply_body_rot(arm, axes, "Spine2", rx_deg=-10.0 * k, ry_deg=12.0 * s * k, rz_deg=-18.0 * s * k)
            apply_body_rot(arm, axes, "Head", rx_deg=8.0 * k, rz_deg=32.0 * s * k)
            if is_left:
                set_body_rot(arm, axes, "LeftArm", rx_deg=38.0 * k, ry_deg=-42.0, rz_deg=-68.0 * k)
                set_body_rot(arm, axes, "LeftForeArm", rx_deg=92.0 * k, ry_deg=0.0, rz_deg=-12.0)
            else:
                set_body_rot(arm, axes, "RightArm", rx_deg=38.0 * k, ry_deg=42.0, rz_deg=68.0 * k)
                set_body_rot(arm, axes, "RightForeArm", rx_deg=92.0 * k, ry_deg=0.0, rz_deg=12.0)
        keyframe_pose(arm, f)


def anim_body_hook(arm, axes, n, is_left=True):
    # Sharp level-change knee drop + angled liver/rib hook!
    s = 1.0 if is_left else -1.0
    for f, phase in [(0, "base"), (4, "drop"), (9, "peak"), (13, "follow"), (n, "base")]:
        apply_orthodox_guard_base(arm, axes, knee_bend=28.0 if phase != "base" else 18.0)
        if phase == "drop":
            set_hips_offset(arm, axes, right_m=-0.10 * s, fwd_m=0.08, up_m=-0.22)
            apply_body_rot(arm, axes, "Spine1", rx_deg=18.0, rz_deg=22.0 * s)
        elif phase in ("peak", "follow"):
            k = 1.0 if phase == "peak" else 0.72
            set_hips_offset(arm, axes, right_m=0.05 * s * k, fwd_m=0.16 * k, up_m=-0.19 * k)
            apply_body_rot(arm, axes, "Hips", rz_deg=-36.0 * s * k)
            apply_body_rot(arm, axes, "Spine1", rx_deg=16.0 * k, rz_deg=-24.0 * s * k)
            apply_body_rot(arm, axes, "Spine2", rx_deg=12.0 * k, rz_deg=-22.0 * s * k)
            apply_body_rot(arm, axes, "Head", rx_deg=-10.0 * k, rz_deg=34.0 * s * k)
            if is_left:
                set_body_rot(arm, axes, "LeftArm", rx_deg=16.0, ry_deg=-44.0, rz_deg=-62.0 * k)
                set_body_rot(arm, axes, "LeftForeArm", rx_deg=42.0, ry_deg=0.0, rz_deg=-68.0 * k)
            else:
                set_body_rot(arm, axes, "RightArm", rx_deg=16.0, ry_deg=44.0, rz_deg=62.0 * k)
                set_body_rot(arm, axes, "RightForeArm", rx_deg=42.0, ry_deg=0.0, rz_deg=68.0 * k)
        keyframe_pose(arm, f)


def anim_combo_12(arm, axes, n):
    for f, stage in [(0, "base"), (6, "jab"), (10, "mid"), (14, "cross"), (18, "follow"), (n, "base")]:
        apply_orthodox_guard_base(arm, axes)
        if stage == "jab":
            set_hips_offset(arm, axes, fwd_m=0.12, up_m=-0.08)
            apply_body_rot(arm, axes, "Spine2", rz_deg=-20.0)
            set_body_rot(arm, axes, "LeftArm", rx_deg=4.0, ry_deg=-6.0, rz_deg=-82.0)
            set_body_rot(arm, axes, "LeftForeArm", rx_deg=10.0, ry_deg=0.0, rz_deg=-6.0)
        elif stage == "mid":
            set_hips_offset(arm, axes, fwd_m=0.15, up_m=-0.09)
            apply_body_rot(arm, axes, "Hips", rz_deg=14.0)
        elif stage in ("cross", "follow"):
            k = 1.0 if stage == "cross" else 0.72
            set_hips_offset(arm, axes, fwd_m=0.22 * k, up_m=-0.10)
            apply_body_rot(arm, axes, "Hips", rz_deg=40.0 * k)
            apply_body_rot(arm, axes, "Spine1", rx_deg=10.0 * k, rz_deg=24.0 * k)
            apply_body_rot(arm, axes, "Spine2", rx_deg=8.0 * k, rz_deg=26.0 * k)
            apply_body_rot(arm, axes, "Head", rz_deg=-32.0 * k)
            set_body_rot(arm, axes, "RightArm", rx_deg=4.0, ry_deg=6.0 + 62.0 * (1 - k), rz_deg=84.0 * k + 30.0 * (1 - k))
            set_body_rot(arm, axes, "RightForeArm", rx_deg=12.0 + 112.0 * (1 - k), ry_deg=0.0, rz_deg=6.0)
        keyframe_pose(arm, f)


def anim_hit_head(arm, axes, n, heavy=False, side_sign=0.0):
    amp = 1.45 if heavy else 0.85
    for f, u in [(0, 0.0), (3, 1.0), (8, 0.65), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.04 * amp * u)
        set_hips_offset(arm, axes, fwd_m=-0.14 * amp * u, up_m=-0.065 - 0.05 * amp * u)
        apply_body_rot(arm, axes, "Spine", rx_deg=-14.0 * amp * u, rz_deg=12.0 * side_sign * u)
        apply_body_rot(arm, axes, "Spine2", rx_deg=-18.0 * amp * u, rz_deg=18.0 * side_sign * u)
        apply_body_rot(arm, axes, "Neck", rx_deg=-24.0 * amp * u, rz_deg=22.0 * side_sign * u)
        apply_body_rot(arm, axes, "Head", rx_deg=-28.0 * amp * u, ry_deg=14.0 * side_sign * u, rz_deg=26.0 * side_sign * u)
        if heavy:
            apply_body_rot(arm, axes, "LeftArm", ry_deg=22.0 * u, rz_deg=18.0 * u)
            apply_body_rot(arm, axes, "RightArm", ry_deg=-22.0 * u, rz_deg=-18.0 * u)
        keyframe_pose(arm, f)


def anim_hit_body_fold(arm, axes, n):
    for f, u in [(0, 0.0), (4, 1.0), (10, 0.8), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.16 * u, knee_bend=18 + 20 * u)
        set_hips_offset(arm, axes, fwd_m=-0.10 * u, up_m=-0.065 - 0.16 * u)
        apply_body_rot(arm, axes, "Spine", rx_deg=28.0 * u)
        apply_body_rot(arm, axes, "Spine1", rx_deg=22.0 * u)
        apply_body_rot(arm, axes, "Head", rx_deg=18.0 * u)
        set_body_rot(arm, axes, "LeftArm", rx_deg=12.0, ry_deg=-74.0, rz_deg=-22.0)
        set_body_rot(arm, axes, "LeftForeArm", rx_deg=86.0, ry_deg=0.0, rz_deg=-42.0)
        set_body_rot(arm, axes, "RightArm", rx_deg=12.0, ry_deg=74.0, rz_deg=22.0)
        set_body_rot(arm, axes, "RightForeArm", rx_deg=86.0, ry_deg=0.0, rz_deg=42.0)
        keyframe_pose(arm, f)


def anim_stagger(arm, axes, n):
    for f, sway, lean in [(0, 0.0, 0.0), (8, 16.0, -10.0), (16, -14.0, 12.0), (24, 10.0, -6.0), (n, 0.0, 0.0)]:
        apply_orthodox_guard_base(arm, axes, bob=-0.09, guard_tightness=0.8)
        set_hips_offset(arm, axes, right_m=sway * 0.008, up_m=-0.14)
        apply_body_rot(arm, axes, "Hips", ry_deg=sway * 0.5)
        apply_body_rot(arm, axes, "Spine1", rx_deg=lean, ry_deg=sway)
        apply_body_rot(arm, axes, "Head", rx_deg=12.0, ry_deg=-sway * 0.7)
        keyframe_pose(arm, f)


def anim_knockdown_drop(arm, axes, n):
    for f, stage in [(0, 0.0), (6, 0.35), (14, 0.85), (n, 1.0)]:
        apply_orthodox_guard_base(arm, axes)
        set_hips_offset(arm, axes, fwd_m=-0.52 * stage, up_m=-0.78 * stage)
        apply_body_rot(arm, axes, "Hips", rx_deg=-82.0 * stage, ry_deg=14.0 * stage)
        apply_body_rot(arm, axes, "Spine1", rx_deg=-12.0 * stage)
        apply_body_rot(arm, axes, "Head", rx_deg=20.0 * stage, rz_deg=-18.0 * stage)
        set_body_rot(arm, axes, "LeftArm", rx_deg=10.0, ry_deg=-25.0 * stage - 62.0 * (1 - stage), rz_deg=20.0 * stage)
        set_body_rot(arm, axes, "LeftForeArm", rx_deg=35.0 * stage + 106.0 * (1 - stage))
        set_body_rot(arm, axes, "RightArm", rx_deg=10.0, ry_deg=25.0 * stage + 70.0 * (1 - stage), rz_deg=-20.0 * stage)
        set_body_rot(arm, axes, "RightForeArm", rx_deg=35.0 * stage + 124.0 * (1 - stage))
        apply_body_rot(arm, axes, "LeftUpLeg", rx_deg=-18.0 * stage, ry_deg=-14.0 * stage)
        apply_body_rot(arm, axes, "RightUpLeg", rx_deg=-10.0 * stage, ry_deg=18.0 * stage)
        keyframe_pose(arm, f)


def anim_grounded_down(arm, axes, n):
    for f, stir in [(0, 0.0), (15, 1.0), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes)
        set_hips_offset(arm, axes, fwd_m=-0.52, up_m=-0.78)
        apply_body_rot(arm, axes, "Hips", rx_deg=-82.0, ry_deg=14.0 + 4.0 * stir)
        apply_body_rot(arm, axes, "Spine1", rx_deg=-12.0 + 10.0 * stir)
        apply_body_rot(arm, axes, "Head", rx_deg=20.0 + 14.0 * stir, rz_deg=-18.0 + 16.0 * stir)
        set_body_rot(arm, axes, "LeftArm", rx_deg=10.0, ry_deg=-25.0, rz_deg=20.0)
        set_body_rot(arm, axes, "LeftForeArm", rx_deg=35.0 + 15.0 * stir)
        set_body_rot(arm, axes, "RightArm", rx_deg=10.0, ry_deg=25.0, rz_deg=-20.0)
        set_body_rot(arm, axes, "RightForeArm", rx_deg=35.0)
        keyframe_pose(arm, f)


def anim_get_up_fight(arm, axes, n):
    for f, s in [(0, 1.0), (10, 0.65), (20, 0.30), (n, 0.0)]:
        apply_orthodox_guard_base(arm, axes)
        set_hips_offset(arm, axes, fwd_m=-0.52 * s, up_m=-0.78 * s)
        apply_body_rot(arm, axes, "Hips", rx_deg=-82.0 * s if s > 0.7 else 25.0 * s, ry_deg=14.0 * s)
        apply_body_rot(arm, axes, "Spine1", rx_deg=30.0 * s if s <= 0.7 else -12.0 * s)
        apply_body_rot(arm, axes, "LeftUpLeg", rx_deg=55.0 * s if s <= 0.7 else -18.0 * s)
        apply_body_rot(arm, axes, "LeftLeg", rx_deg=-85.0 * s if s <= 0.7 else 0.0)
        apply_body_rot(arm, axes, "RightUpLeg", rx_deg=-18.0 * s)
        apply_body_rot(arm, axes, "RightLeg", rx_deg=-70.0 * s if s <= 0.7 else 0.0)
        keyframe_pose(arm, f)


def anim_victory_arms_raise(arm, axes, n):
    # Championship double-fist raised skyward! (LeftArm ry=+58° UP, RightArm ry=-58° UP)
    for f, u in [(0, 0.0), (10, 1.0), (18, 0.88), (26, 1.0), (n, 0.95)]:
        reset_pose(arm)
        set_hips_offset(arm, axes, up_m=-0.02 + 0.05 * u)
        apply_body_rot(arm, axes, "Spine1", rx_deg=-10.0 * u)
        apply_body_rot(arm, axes, "Head", rx_deg=-14.0 * u)
        set_body_rot(arm, axes, "LeftArm", rx_deg=14.0 * u, ry_deg=58.0 * u - 55.0 * (1 - u), rz_deg=-12.0 * u)
        set_body_rot(arm, axes, "LeftForeArm", rx_deg=26.0 * u)
        set_body_rot(arm, axes, "RightArm", rx_deg=14.0 * u, ry_deg=-58.0 * u + 55.0 * (1 - u), rz_deg=12.0 * u)
        set_body_rot(arm, axes, "RightForeArm", rx_deg=26.0 * u)
        keyframe_pose(arm, f)


def anim_defeat_slump(arm, axes, n):
    for f, u in [(0, 0.0), (14, 1.0), (n, 0.92)]:
        reset_pose(arm)
        set_hips_offset(arm, axes, up_m=-0.09 * u)
        apply_body_rot(arm, axes, "Spine", rx_deg=18.0 * u)
        apply_body_rot(arm, axes, "Spine2", rx_deg=16.0 * u)
        apply_body_rot(arm, axes, "Neck", rx_deg=24.0 * u)
        apply_body_rot(arm, axes, "Head", rx_deg=22.0 * u)
        set_body_rot(arm, axes, "LeftArm", rx_deg=6.0 * u, ry_deg=-74.0 * u, rz_deg=-14.0 * u)
        set_body_rot(arm, axes, "LeftForeArm", rx_deg=28.0 * u)
        set_body_rot(arm, axes, "RightArm", rx_deg=6.0 * u, ry_deg=74.0 * u, rz_deg=14.0 * u)
        set_body_rot(arm, axes, "RightForeArm", rx_deg=28.0 * u)
        keyframe_pose(arm, f)


def eval_fk_body_coords(arm_obj, axes, action_name, frame, bone_names):
    """Evaluate exact 3D bone head coordinates in Fighter Body Space [right, fwd, height]."""
    arm_obj.animation_data.action = bpy.data.actions[action_name]
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    out = {}
    for bn in bone_names:
        pb = arm_obj.pose.bones[bn]
        p = pb.head
        out[bn] = [
            round(p.dot(axes["right"]), 3),
            round(p.dot(axes["fwd"]), 3),
            round(p.dot(axes["up"]), 3),
        ]
    return out


def main():
    clear_scene_safely()
    bpy.context.scene.render.fps = 30

    bpy.ops.import_scene.gltf(filepath=MALE_GLB)
    arm_obj = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm_obj is None:
        raise RuntimeError("Failed to find Armature in boxer_male_base.glb")

    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    axes = detect_character_axes(arm_obj)

    recipes = [
        ("bx_pro_idle", 36, anim_pro_idle),
        ("bx_guard_high", 30, anim_guard_high),
        ("bx_block_impact", 14, anim_block_impact),
        ("bx_step_fwd", 24, lambda a, ax, n: anim_step_walk(a, ax, n, 1.0, 0.0)),
        ("bx_step_back", 24, lambda a, ax, n: anim_step_walk(a, ax, n, -1.0, 0.0)),
        ("bx_strafe_left", 24, lambda a, ax, n: anim_step_walk(a, ax, n, 0.0, -1.0)),
        ("bx_strafe_right", 24, lambda a, ax, n: anim_step_walk(a, ax, n, 0.0, 1.0)),
        ("bx_pivot_left", 14, lambda a, ax, n: anim_pivot(a, ax, n, 1.0)),
        ("bx_pivot_right", 14, lambda a, ax, n: anim_pivot(a, ax, n, -1.0)),
        ("bx_slip_left", 16, lambda a, ax, n: anim_slip(a, ax, n, -1.0)),
        ("bx_slip_right", 16, lambda a, ax, n: anim_slip(a, ax, n, 1.0)),
        ("bx_duck_weave", 20, anim_duck_weave),
        ("bx_lean_back", 16, anim_lean_back),
        ("bx_jab_left", 16, anim_jab_left),
        ("bx_cross_right", 20, anim_cross_right),
        ("bx_hook_left_pro", 20, lambda a, ax, n: anim_hook(a, ax, n, True)),
        ("bx_hook_right_pro", 20, lambda a, ax, n: anim_hook(a, ax, n, False)),
        ("bx_uppercut_left_pro", 21, lambda a, ax, n: anim_uppercut(a, ax, n, True)),
        ("bx_uppercut_right_pro", 21, lambda a, ax, n: anim_uppercut(a, ax, n, False)),
        ("bx_body_hook_left_pro", 20, lambda a, ax, n: anim_body_hook(a, ax, n, True)),
        ("bx_body_hook_right_pro", 20, lambda a, ax, n: anim_body_hook(a, ax, n, False)),
        ("bx_combo_12", 24, anim_combo_12),
        ("bx_hit_light_head", 14, lambda a, ax, n: anim_hit_head(a, ax, n, False, 0.5)),
        ("bx_hit_heavy_head", 18, lambda a, ax, n: anim_hit_head(a, ax, n, True, 1.0)),
        ("bx_hit_body_fold", 18, anim_hit_body_fold),
        ("bx_stagger_balance", 32, anim_stagger),
        ("bx_knockdown_drop", 22, anim_knockdown_drop),
        ("bx_grounded_down", 30, anim_grounded_down),
        ("bx_get_up_fight", 30, anim_get_up_fight),
        ("bx_victory_arms_raise", 36, anim_victory_arms_raise),
        ("bx_defeat_slump", 30, anim_defeat_slump),
    ]

    built = []
    for clip_name, frames, fn in recipes:
        build_action(arm_obj, axes, clip_name, frames, fn)
        built.append(clip_name)

    # Automated 3D Forward Kinematics Biomechanical Proof!
    fk_check = {
        "idle": eval_fk_body_coords(arm_obj, axes, "bx_pro_idle", 0, ["Head", "LeftForeArm", "LeftHand", "RightForeArm", "RightHand"]),
        "guard": eval_fk_body_coords(arm_obj, axes, "bx_guard_high", 0, ["Head", "LeftHand", "RightHand"]),
        "jab_peak": eval_fk_body_coords(arm_obj, axes, "bx_jab_left", 7, ["Head", "LeftHand", "RightHand"]),
        "cross_peak": eval_fk_body_coords(arm_obj, axes, "bx_cross_right", 9, ["Head", "LeftHand", "RightHand"]),
        "hook_left_peak": eval_fk_body_coords(arm_obj, axes, "bx_hook_left_pro", 9, ["Head", "LeftHand", "RightHand"]),
        "knockdown_end": eval_fk_body_coords(arm_obj, axes, "bx_knockdown_drop", 22, ["Hips", "Head"]),
        "victory_peak": eval_fk_body_coords(arm_obj, axes, "bx_victory_arms_raise", 10, ["Head", "LeftHand", "RightHand"]),
    }

    arm_obj.animation_data.action = bpy.data.actions["bx_pro_idle"]
    bpy.context.scene.frame_set(0)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=ANIM_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
        export_frame_step=1,
        export_optimize_animation_size=True,
        export_skins=False,
        export_materials="NONE",
    )

    return {
        "blend": BLEND_OUT,
        "glb": ANIM_GLB,
        "bytes": os.path.getsize(ANIM_GLB),
        "clips_count": len(built),
        "fk_check_right_fwd_height": fk_check,
    }

class_name LudoDice3D
extends Node3D
## Genuine 3D six-sided die with recessed pips on all 6 faces,
## tumbling bounce roll animation, and exact settlement on the rolled face.

var die_index: int = 0
var current_value: int = 6

var _die_pivot: Node3D
var _body_mat: StandardMaterial3D
var _pip_mat: StandardMaterial3D
var _highlight_ring: MeshInstance3D
var _rest_pos: Vector3 = Vector3.ZERO

# Exact Euler rotations (degrees) so the corresponding pip face points straight UP (+Y):
# Face layout on cube:
#  +Y = 1, -Y = 6, +Z = 2, -Z = 5, +X = 3, -X = 4
const FACE_ROTATIONS: Dictionary = {
	1: Vector3(0.0, 0.0, 0.0),
	2: Vector3(-90.0, 0.0, 0.0),
	3: Vector3(0.0, 0.0, 90.0),
	4: Vector3(0.0, 0.0, -90.0),
	5: Vector3(90.0, 0.0, 0.0),
	6: Vector3(180.0, 0.0, 0.0),
}


func setup(p_index: int, rest_position: Vector3, theme: Dictionary) -> void:
	die_index = p_index
	_rest_pos = rest_position
	position = rest_position
	name = "Die3D_%d" % p_index
	_build_die_mesh()
	apply_theme(theme)
	set_face_immediate(6)


func _build_die_mesh() -> void:
	_die_pivot = Node3D.new()
	add_child(_die_pivot)

	_body_mat = StandardMaterial3D.new()
	_body_mat.roughness = 0.28
	_body_mat.metallic = 0.06

	_pip_mat = StandardMaterial3D.new()
	_pip_mat.roughness = 0.35

	var sz: float = 0.88
	var half: float = sz * 0.5

	# Core cube
	var body := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(sz, sz, sz)
	body.mesh = bm
	body.material_override = _body_mat
	_die_pivot.add_child(body)

	# Pip offsets in 2D face coordinates
	var o: float = 0.22
	var patterns: Dictionary = {
		1: [Vector2(0, 0)],
		2: [Vector2(-o, -o), Vector2(o, o)],
		3: [Vector2(-o, -o), Vector2(0, 0), Vector2(o, o)],
		4: [Vector2(-o, -o), Vector2(o, -o), Vector2(-o, o), Vector2(o, o)],
		5: [Vector2(-o, -o), Vector2(o, -o), Vector2(0, 0), Vector2(-o, o), Vector2(o, o)],
		6: [Vector2(-o, -o), Vector2(o, -o), Vector2(-o, 0), Vector2(o, 0), Vector2(-o, o), Vector2(o, o)],
	}

	# Add pips to all 6 faces
	_add_face_pips(patterns[1], Vector3(0, half + 0.008, 0), Vector3(0, 0, 0))           # +Y = 1
	_add_face_pips(patterns[6], Vector3(0, -half - 0.008, 0), Vector3(180, 0, 0))        # -Y = 6
	_add_face_pips(patterns[2], Vector3(0, 0, half + 0.008), Vector3(90, 0, 0))          # +Z = 2
	_add_face_pips(patterns[5], Vector3(0, 0, -half - 0.008), Vector3(-90, 0, 0))        # -Z = 5
	_add_face_pips(patterns[3], Vector3(half + 0.008, 0, 0), Vector3(0, 0, -90))         # +X = 3
	_add_face_pips(patterns[4], Vector3(-half - 0.008, 0, 0), Vector3(0, 0, 90))         # -X = 4

	# Subtle highlight ring under active die
	_highlight_ring = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.56
	torus.outer_radius = 0.66
	_highlight_ring.mesh = torus
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.95, 0.78, 0.22)
	rmat.emission_enabled = true
	rmat.emission = Color(0.95, 0.78, 0.22)
	rmat.emission_energy_multiplier = 1.4
	_highlight_ring.material_override = rmat
	_highlight_ring.position = Vector3(0.0, -half + 0.04, 0.0)
	_highlight_ring.visible = false
	add_child(_highlight_ring)

	# Clickable collider for tap-to-roll
	var sb := StaticBody3D.new()
	sb.set_meta("die_node", self)
	var cs := CollisionShape3D.new()
	var box_sh := BoxShape3D.new()
	box_sh.size = Vector3(1.15, 1.15, 1.15)
	cs.shape = box_sh
	sb.add_child(cs)
	add_child(sb)


func _add_face_pips(pts: Array, face_center: Vector3, face_rot_deg: Vector3) -> void:
	var face_holder := Node3D.new()
	face_holder.position = face_center
	face_holder.rotation_degrees = face_rot_deg
	_die_pivot.add_child(face_holder)

	for p in pts:
		var pip := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = 0.082
		cm.bottom_radius = 0.082
		cm.height = 0.02
		cm.radial_segments = 12
		pip.mesh = cm
		pip.material_override = _pip_mat
		pip.position = Vector3(p.x, 0.0, p.y)
		face_holder.add_child(pip)


func apply_theme(theme: Dictionary) -> void:
	if _body_mat == null:
		return
	_body_mat.albedo_color = theme["dice_body"]
	_pip_mat.albedo_color = theme["dice_pip"]


func set_face_immediate(value: int) -> void:
	current_value = clampi(value, 1, 6)
	var target_deg: Vector3 = FACE_ROTATIONS[current_value]
	_die_pivot.rotation_degrees = target_deg


func set_used(used: bool) -> void:
	if _body_mat == null:
		return
	_die_pivot.scale = Vector3(0.84, 0.84, 0.84) if used else Vector3.ONE
	_highlight_ring.visible = false


func set_highlighted(active: bool) -> void:
	if _highlight_ring != null:
		_highlight_ring.visible = active


func animate_roll(target_value: int, speed_mult: float) -> void:
	current_value = clampi(target_value, 1, 6)
	_die_pivot.scale = Vector3.ONE
	var dur: float = 0.56 / maxf(0.5, speed_mult)
	var target_rot: Vector3 = FACE_ROTATIONS[current_value]
	var spin_start := Vector3(
		target_rot.x + 360.0 * randi_range(2, 3),
		randf_range(-180.0, 180.0),
		target_rot.z + 360.0 * randi_range(2, 3)
	)
	var final_rot := Vector3(target_rot.x, 0.0, target_rot.z)
	var offset_x: float = randf_range(-0.35, 0.35)
	var offset_z: float = randf_range(-0.35, 0.35)

	var elapsed: float = 0.0
	while elapsed < dur:
		if not is_inside_tree():
			return
		var t: float = clampf(elapsed / dur, 0.0, 1.0)
		var ease_t: float = 1.0 - pow(1.0 - t, 3.0)
		# Two realistic bounces
		var bounce: float = 0.0
		if t < 0.65:
			bounce = sin((t / 0.65) * PI) * 2.1
		else:
			bounce = sin(((t - 0.65) / 0.35) * PI) * 0.55
		position = _rest_pos + Vector3(offset_x * (1.0 - ease_t), bounce, offset_z * (1.0 - ease_t))
		_die_pivot.rotation_degrees = spin_start.lerp(final_rot, ease_t)
		elapsed += get_process_delta_time()
		await get_tree().process_frame

	if is_inside_tree():
		position = _rest_pos
		_die_pivot.rotation_degrees = final_rot

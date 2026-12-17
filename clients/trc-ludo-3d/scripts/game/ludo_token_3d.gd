class_name LudoToken3D
extends Node3D
## 3D Ludo pawn token with smooth hopping animations, capture knockback,
## home celebration burst, and pulsing legal-move selection highlight.

var player_color: int = LudoTypes.PlayerColor.RED
var token_index: int = 0
var is_selectable: bool = false

var _visual_root: Node3D
var _body_mat: StandardMaterial3D
var _collar_mat: StandardMaterial3D
var _ring_mesh: MeshInstance3D
var _ring_mat: StandardMaterial3D
var _collider_body: StaticBody3D
var _pulse_time: float = 0.0


func setup(p_color: int, p_index: int, theme: Dictionary) -> void:
	player_color = p_color
	token_index = p_index
	name = "Token_%d_%d" % [p_color, p_index]
	_build_mesh()
	apply_theme(theme)


func _build_mesh() -> void:
	_visual_root = Node3D.new()
	add_child(_visual_root)

	_body_mat = StandardMaterial3D.new()
	_collar_mat = StandardMaterial3D.new()
	_collar_mat.metallic = 0.65
	_collar_mat.roughness = 0.25

	# Weighted base disc
	var base := MeshInstance3D.new()
	var base_m := CylinderMesh.new()
	base_m.top_radius = 0.24
	base_m.bottom_radius = 0.29
	base_m.height = 0.14
	base_m.radial_segments = 20
	base.mesh = base_m
	base.material_override = _body_mat
	base.position = Vector3(0.0, 0.07, 0.0)
	_visual_root.add_child(base)

	# Tapered pawn torso
	var torso := MeshInstance3D.new()
	var torso_m := CylinderMesh.new()
	torso_m.top_radius = 0.11
	torso_m.bottom_radius = 0.22
	torso_m.height = 0.42
	torso_m.radial_segments = 20
	torso.mesh = torso_m
	torso.material_override = _body_mat
	torso.position = Vector3(0.0, 0.34, 0.0)
	_visual_root.add_child(torso)

	# Metallic neck collar
	var collar := MeshInstance3D.new()
	var collar_m := CylinderMesh.new()
	collar_m.top_radius = 0.14
	collar_m.bottom_radius = 0.15
	collar_m.height = 0.06
	collar_m.radial_segments = 20
	collar.mesh = collar_m
	collar.material_override = _collar_mat
	collar.position = Vector3(0.0, 0.54, 0.0)
	_visual_root.add_child(collar)

	# Glossy spherical head
	var head := MeshInstance3D.new()
	var head_m := SphereMesh.new()
	head_m.radius = 0.17
	head_m.height = 0.34
	head_m.radial_segments = 18
	head_m.rings = 10
	head.mesh = head_m
	head.material_override = _body_mat
	head.position = Vector3(0.0, 0.70, 0.0)
	_visual_root.add_child(head)

	# Selection glow ring
	_ring_mesh = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.28
	torus.outer_radius = 0.38
	torus.rings = 18
	torus.ring_segments = 10
	_ring_mesh.mesh = torus
	_ring_mat = StandardMaterial3D.new()
	_ring_mat.albedo_color = Color(1.0, 0.90, 0.30)
	_ring_mat.emission_enabled = true
	_ring_mat.emission = Color(1.0, 0.84, 0.20)
	_ring_mat.emission_energy_multiplier = 1.6
	_ring_mesh.material_override = _ring_mat
	_ring_mesh.position = Vector3(0.0, 0.05, 0.0)
	_ring_mesh.visible = false
	add_child(_ring_mesh)

	# Click / tap collider (generous radius for comfortable mobile tapping)
	_collider_body = StaticBody3D.new()
	_collider_body.set_meta("token_node", self)
	var col_shape := CollisionShape3D.new()
	var cyl := CylinderShape3D.new()
	cyl.radius = 0.42
	cyl.height = 1.05
	col_shape.shape = cyl
	col_shape.position = Vector3(0.0, 0.48, 0.0)
	_collider_body.add_child(col_shape)
	add_child(_collider_body)


func apply_theme(theme: Dictionary) -> void:
	if _body_mat == null:
		return
	_body_mat.albedo_color = LudoThemes.get_player_color(theme, player_color)
	_body_mat.metallic = theme["token_metallic"]
	_body_mat.roughness = theme["token_roughness"]
	_collar_mat.albedo_color = theme["accent_gold"]


func set_selectable(selectable: bool) -> void:
	is_selectable = selectable
	if _ring_mesh != null:
		_ring_mesh.visible = selectable
	if not selectable and _visual_root != null:
		_visual_root.position.y = 0.0
		_visual_root.scale = Vector3.ONE


func _process(delta: float) -> void:
	if is_selectable and _visual_root != null:
		_pulse_time += delta * 5.2
		var bob: float = (sin(_pulse_time) * 0.5 + 0.5) * 0.14
		_visual_root.position.y = bob
		var s: float = 1.0 + sin(_pulse_time) * 0.08
		_ring_mesh.scale = Vector3(s, 1.0, s)


func animate_hop_to(target_pos: Vector3, duration: float, hop_height: float = 0.55) -> void:
	var start_pos: Vector3 = global_position
	var elapsed: float = 0.0
	var dur: float = maxf(0.04, duration)
	while elapsed < dur:
		if not is_inside_tree():
			return
		var t: float = clampf(elapsed / dur, 0.0, 1.0)
		var pos: Vector3 = start_pos.lerp(target_pos, t)
		pos.y += sin(t * PI) * hop_height
		global_position = pos
		elapsed += get_process_delta_time()
		await get_tree().process_frame
	if is_inside_tree():
		global_position = target_pos


func animate_return_to_base(target_pos: Vector3, speed_mult: float) -> void:
	var start_pos: Vector3 = global_position
	var dur: float = 0.48 / maxf(0.5, speed_mult)
	var elapsed: float = 0.0
	while elapsed < dur:
		if not is_inside_tree():
			return
		var t: float = clampf(elapsed / dur, 0.0, 1.0)
		var pos: Vector3 = start_pos.lerp(target_pos, t)
		pos.y += sin(t * PI) * 2.4
		global_position = pos
		_visual_root.rotation.x = t * TAU * 1.5
		elapsed += get_process_delta_time()
		await get_tree().process_frame
	if is_inside_tree():
		_visual_root.rotation = Vector3.ZERO
		global_position = target_pos


func animate_home_celebration(target_pos: Vector3, speed_mult: float) -> void:
	await animate_hop_to(target_pos, 0.34 / maxf(0.5, speed_mult), 1.35)
	if not is_inside_tree():
		return
	var tw := create_tween()
	tw.tween_property(_visual_root, "scale", Vector3(1.25, 1.35, 1.25), 0.14 / maxf(0.5, speed_mult)).set_ease(Tween.EASE_OUT)
	tw.tween_property(_visual_root, "scale", Vector3(0.86, 0.86, 0.86), 0.16 / maxf(0.5, speed_mult)).set_ease(Tween.EASE_IN_OUT)
	await tw.finished

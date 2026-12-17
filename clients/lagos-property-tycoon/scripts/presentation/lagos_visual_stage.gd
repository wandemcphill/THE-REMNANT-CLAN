class_name LagosVisualStage
extends Node3D
## Cosmetic Lagos dusk stage: lagoon, inner harbour, skyline and lamps.
## Nothing here reads or writes match state.

const WATER_SHADER := "res://assets/shaders/lagos_lagoon.gdshader"

var _skyline: Node3D
var _lamps: Node3D
var _outer_water: MeshInstance3D
var _harbour: MeshInstance3D

func _ready() -> void:
	_build()
	if not QualitySettings.quality_changed.is_connected(_on_quality):
		QualitySettings.quality_changed.connect(_on_quality)
	_on_quality(QualitySettings.profile())

func _build() -> void:
	_outer_water = _water_plane(Vector2(160.0, 160.0), Vector3(0.0, -0.42, 0.0), Color(0.01, 0.04, 0.07), Color(0.04, 0.22, 0.26), 5.5)
	add_child(_outer_water)
	_harbour = _water_plane(Vector2(22.0, 22.0), Vector3(0.0, 0.07, 0.0), Color(0.015, 0.06, 0.1), Color(0.04, 0.22, 0.28), 3.2)
	add_child(_harbour)
	add_child(_medallion())
	add_child(_gold_frame())
	_skyline = _build_skyline()
	add_child(_skyline)
	_lamps = _build_lamps()
	add_child(_lamps)

func _water_plane(size: Vector2, at: Vector3, deep: Color, shallow: Color, scale: float) -> MeshInstance3D:
	var mesh := PlaneMesh.new()
	mesh.size = size
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = at
	var shader := load(WATER_SHADER) as Shader
	if shader != null:
		var mat := ShaderMaterial.new()
		mat.shader = shader
		mat.set_shader_parameter("deep_color", deep)
		mat.set_shader_parameter("shallow_color", shallow)
		mat.set_shader_parameter("wave_scale", scale)
		mi.material_override = mat
	else:
		var fallback := StandardMaterial3D.new()
		fallback.albedo_color = shallow
		fallback.roughness = 0.2
		fallback.metallic = 0.15
		mi.material_override = fallback
	return mi

func _medallion() -> Node3D:
	var root := Node3D.new()
	root.name = "CentreMedallion"
	var disc := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 2.15
	cyl.bottom_radius = 2.15
	cyl.height = 0.08
	disc.mesh = cyl
	disc.position = Vector3(0.0, 0.14, 0.0)
	disc.material_override = _metal(Color(0.10, 0.09, 0.07), 0.92, 0.28, Color(0.35, 0.24, 0.08), 0.15)
	root.add_child(disc)
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 2.05
	torus.outer_radius = 2.28
	ring.mesh = torus
	ring.position = Vector3(0.0, 0.2, 0.0)
	ring.material_override = _metal(UiKit.GOLD, 0.85, 0.22, UiKit.GOLD, 0.55)
	root.add_child(ring)
	var title := Label3D.new()
	title.text = "LAGOS"
	title.font_size = 64
	title.pixel_size = 0.012
	title.modulate = UiKit.GOLD
	title.outline_size = 6
	title.position = Vector3(0.0, 0.24, 0.15)
	title.rotation_degrees = Vector3(-90.0, 0.0, 0.0)
	root.add_child(title)
	return root

func _gold_frame() -> Node3D:
	var root := Node3D.new()
	root.name = "BoardFrame"
	var mat := _metal(UiKit.GOLD.darkened(0.15), 0.8, 0.32, UiKit.GOLD, 0.25)
	var bar := BoxMesh.new()
	bar.size = Vector3(36.4, 0.08, 0.18)
	for side in 4:
		var mi := MeshInstance3D.new()
		mi.mesh = bar
		mi.material_override = mat
		var dist := 18.15
		if side == 0:
			mi.position = Vector3(0.0, 0.08, dist)
		elif side == 1:
			mi.position = Vector3(0.0, 0.08, -dist)
		elif side == 2:
			mi.position = Vector3(dist, 0.08, 0.0)
			mi.rotation_degrees = Vector3(0.0, 90.0, 0.0)
		else:
			mi.position = Vector3(-dist, 0.08, 0.0)
			mi.rotation_degrees = Vector3(0.0, 90.0, 0.0)
		root.add_child(mi)
	return root

func _build_skyline() -> Node3D:
	var root := Node3D.new()
	root.name = "Skyline"
	var shaft := BoxMesh.new()
	shaft.size = Vector3(1.0, 1.0, 1.0)
	var glass := _metal(Color(0.07, 0.10, 0.16), 0.55, 0.18, Color(0.25, 0.45, 0.7), 0.12)
	var concrete := _metal(Color(0.16, 0.13, 0.11), 0.15, 0.72, Color(0.4, 0.22, 0.08), 0.04)
	var windows := _metal(Color(1.0, 0.78, 0.42), 0.1, 0.35, Color(1.0, 0.72, 0.32), 1.35)
	var count := 42
	for i in count:
		var ang := TAU * float(i) / float(count)
		var radius := 33.5 + float(i % 5) * 1.35
		var height := 5.5 + float((i * 13) % 12) * 1.05
		var width := 1.5 + float(i % 3) * 0.4
		var tower := MeshInstance3D.new()
		tower.mesh = shaft
		tower.material_override = glass if i % 2 == 0 else concrete
		tower.position = Vector3(cos(ang) * radius, height * 0.5 - 0.2, sin(ang) * radius)
		tower.scale = Vector3(width, height, width * 0.85)
		tower.rotation_degrees = Vector3(0.0, rad_to_deg(-ang), 0.0)
		root.add_child(tower)
		var band := MeshInstance3D.new()
		band.mesh = shaft
		band.material_override = windows
		band.position = tower.position + Vector3(0.0, height * 0.12, 0.0)
		band.scale = Vector3(width * 1.02, 0.22, width * 0.9)
		root.add_child(band)
	return root

func _build_lamps() -> Node3D:
	var root := Node3D.new()
	root.name = "QuayLamps"
	var pole_mesh := CylinderMesh.new()
	pole_mesh.top_radius = 0.045
	pole_mesh.bottom_radius = 0.06
	pole_mesh.height = 1.7
	var bulb_mesh := SphereMesh.new()
	bulb_mesh.radius = 0.13
	bulb_mesh.height = 0.26
	var pole_mat := _metal(Color(0.12, 0.11, 0.1), 0.7, 0.4, Color(0, 0, 0), 0.0)
	var bulb_mat := _metal(Color(1.0, 0.86, 0.55), 0.05, 0.25, Color(1.0, 0.78, 0.4), 2.2)
	for i in 8:
		var ang := TAU * float(i) / 8.0 + 0.4
		var at := Vector3(cos(ang) * 12.4, 0.0, sin(ang) * 12.4)
		var pole := MeshInstance3D.new()
		pole.mesh = pole_mesh
		pole.material_override = pole_mat
		pole.position = at + Vector3(0.0, 0.95, 0.0)
		root.add_child(pole)
		var bulb := MeshInstance3D.new()
		bulb.mesh = bulb_mesh
		bulb.material_override = bulb_mat
		bulb.position = at + Vector3(0.0, 1.85, 0.0)
		root.add_child(bulb)
	return root

func _metal(albedo: Color, metallic: float, roughness: float, emission: Color, energy: float) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = albedo
	mat.metallic = metallic
	mat.roughness = roughness
	if energy > 0.0:
		mat.emission_enabled = true
		mat.emission = emission
		mat.emission_energy_multiplier = energy
	return mat

func _on_quality(profile: Dictionary) -> void:
	var rich := int(profile.get("particles", 0)) > 8
	if _skyline:
		var i := 0
		for child in _skyline.get_children():
			child.visible = rich or i % 3 == 0
			i += 1
	if _lamps:
		_lamps.visible = rich
	if _harbour:
		_harbour.visible = true

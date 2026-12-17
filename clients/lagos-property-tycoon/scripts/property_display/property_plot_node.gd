class_name PropertyPlotNode
extends Node3D
## One 3D Lagos property plot. Five visual tiers (matching server `level` 0..4):
##   0 empty plot + sign post, 1 bungalow, 2 duplex, 3 office tower, 4 landmark skyscraper.
## Also shows the owner flag, mortgage marker and physical utility props. Purely cosmetic.

@export var property_id: String = ""
@export var district_id: String = ""

const TIER_MODELS := {
	1: "res://assets/buildings/lagos_bungalow.glb",
	2: "res://assets/buildings/lekki_duplex.glb",
	3: "res://assets/buildings/vi_office_tower.glb",
	4: "res://assets/buildings/eko_atlantic_skyscraper.glb",
}

const UTILITY_MODELS := {
	"util_solar_inverter": "res://assets/utilities/solar_array.glb",
	"util_backup_generator": "res://assets/utilities/backup_generator.glb",
	"util_borehole_tank": "res://assets/utilities/water_borehole_tank.glb",
	"util_waste_drainage": "res://assets/utilities/waste_unit.glb",
}

var current_level: int = -1
var current_owner_id: String = ""
var current_mortgaged: bool = false
var installed_utilities: Array = []

var _building_mount: Node3D
var _utility_mount: Node3D
var _base: MeshInstance3D
var _sign: Node3D
var _flag: MeshInstance3D
var _mortgage_marker: MeshInstance3D
var _scaffold: MeshInstance3D

func _ready() -> void:
	_building_mount = get_node_or_null("BuildingMount") as Node3D
	_utility_mount = get_node_or_null("UtilityMount") as Node3D
	if _building_mount == null:
		_building_mount = Node3D.new()
		_building_mount.name = "BuildingMount"
		add_child(_building_mount)
	if _utility_mount == null:
		_utility_mount = Node3D.new()
		_utility_mount.name = "UtilityMount"
		add_child(_utility_mount)
	_build_static_parts()

func _build_static_parts() -> void:
	var district := TileCatalog.district_color(district_id)
	var base_mesh := BoxMesh.new()
	base_mesh.size = Vector3(3.15, 0.1, 3.15)
	var base_mat := StandardMaterial3D.new()
	base_mat.albedo_color = district.darkened(0.45)
	base_mat.metallic = 0.22
	base_mat.roughness = 0.62
	_base = MeshInstance3D.new()
	_base.mesh = base_mesh
	_base.material_override = base_mat
	_base.position = Vector3(0, 0.08, 0)
	add_child(_base)
	var lip := MeshInstance3D.new()
	var lip_mesh := BoxMesh.new()
	lip_mesh.size = Vector3(3.28, 0.035, 3.28)
	lip.mesh = lip_mesh
	var lip_mat := StandardMaterial3D.new()
	lip_mat.albedo_color = district.lightened(0.15)
	lip_mat.metallic = 0.55
	lip_mat.roughness = 0.35
	lip_mat.emission_enabled = true
	lip_mat.emission = district
	lip_mat.emission_energy_multiplier = 0.12
	lip.material_override = lip_mat
	lip.position = Vector3(0, 0.14, 0)
	add_child(lip)

	# "For sale" sign post (visible only while level == 0 and unowned).
	_sign = Node3D.new()
	var post := MeshInstance3D.new()
	var post_mesh := CylinderMesh.new()
	post_mesh.top_radius = 0.04
	post_mesh.bottom_radius = 0.04
	post_mesh.height = 1.1
	post.mesh = post_mesh
	post.position = Vector3(0, 0.6, 0)
	_sign.add_child(post)
	var board := MeshInstance3D.new()
	var board_mesh := BoxMesh.new()
	board_mesh.size = Vector3(0.9, 0.5, 0.06)
	board.mesh = board_mesh
	board.position = Vector3(0, 1.0, 0)
	var board_mat := StandardMaterial3D.new()
	board_mat.albedo_color = UiKit.GOLD
	board.material_override = board_mat
	_sign.add_child(board)
	_sign.position = Vector3(0, 0.12, 0)
	add_child(_sign)

	# Owner flag.
	var flag_pole := MeshInstance3D.new()
	var pole_mesh := CylinderMesh.new()
	pole_mesh.top_radius = 0.03
	pole_mesh.bottom_radius = 0.03
	pole_mesh.height = 1.6
	flag_pole.mesh = pole_mesh
	flag_pole.position = Vector3(1.25, 0.9, 1.25)
	add_child(flag_pole)
	_flag = MeshInstance3D.new()
	var flag_mesh := BoxMesh.new()
	flag_mesh.size = Vector3(0.6, 0.38, 0.04)
	_flag.mesh = flag_mesh
	_flag.position = Vector3(1.55, 1.5, 1.25)
	_flag.visible = false
	add_child(_flag)

	# Mortgage marker (flat dark plate over the plot).
	_mortgage_marker = MeshInstance3D.new()
	var mm := BoxMesh.new()
	mm.size = Vector3(3.15, 0.04, 3.15)
	_mortgage_marker.mesh = mm
	var mmat := StandardMaterial3D.new()
	mmat.albedo_color = Color(0.1, 0.1, 0.12, 0.55)
	mmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_mortgage_marker.material_override = mmat
	_mortgage_marker.position = Vector3(0, 0.16, 0)
	_mortgage_marker.visible = false
	add_child(_mortgage_marker)

## `state` is one entry of snapshot.properties; `owner_color` is the owner's pawn colour.
func update_property_state(state: Dictionary, owner_color: Color = Color(0, 0, 0, 0)) -> void:
	var next_level := clampi(int(state.get("level", state.get("developmentLevel", 0))), 0, 4)
	var owner_variant: Variant = state.get("ownerId", null)
	var next_owner := "" if owner_variant == null else str(owner_variant)
	var next_utils: Array = state.get("utilities", [])
	var mortgaged := bool(state.get("mortgaged", false))

	if next_level != current_level:
		var grew := current_level >= 0 and next_level > current_level
		current_level = next_level
		_rebuild_building_tier(next_level, grew)
	if next_utils != installed_utilities:
		installed_utilities = next_utils.duplicate()
		_rebuild_utilities(installed_utilities)

	current_owner_id = next_owner
	current_mortgaged = mortgaged
	if _flag:
		_flag.visible = next_owner != ""
		if _flag.visible:
			var mat := StandardMaterial3D.new()
			mat.albedo_color = owner_color if owner_color.a > 0.0 else UiKit.GOLD
			mat.emission_enabled = true
			mat.emission = mat.albedo_color
			mat.emission_energy_multiplier = 0.45
			_flag.material_override = mat
	if _sign:
		_sign.visible = next_level == 0 and next_owner == ""
	if _mortgage_marker:
		_mortgage_marker.visible = mortgaged

func _rebuild_building_tier(level: int, animate: bool) -> void:
	if _building_mount == null:
		return
	for child in _building_mount.get_children():
		child.queue_free()
	if _scaffold and is_instance_valid(_scaffold):
		_scaffold.queue_free()
		_scaffold = null
	if level <= 0 or not TIER_MODELS.has(level):
		return
	var packed := AssetStreamer.get_scene(TIER_MODELS[level])
	if packed == null:
		return
	var inst := packed.instantiate() as Node3D
	_building_mount.add_child(inst)
	if not animate or QualitySettings.reduced_motion:
		return
	# Construction beat: scaffold cage while the building rises.
	inst.scale = Vector3(1.0, 0.05, 1.0)
	_scaffold = MeshInstance3D.new()
	var cage := BoxMesh.new()
	cage.size = Vector3(2.6, 2.2 + float(level) * 0.6, 2.6)
	_scaffold.mesh = cage
	var smat := StandardMaterial3D.new()
	smat.albedo_color = Color(1.0, 0.62, 0.1, 0.22)
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_scaffold.material_override = smat
	_scaffold.position = Vector3(0, cage.size.y * 0.5, 0)
	add_child(_scaffold)
	var tween := create_tween()
	tween.tween_property(inst, "scale", Vector3.ONE, 1.1).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tween.tween_callback(_clear_scaffold)

func _clear_scaffold() -> void:
	if _scaffold and is_instance_valid(_scaffold):
		_scaffold.queue_free()
		_scaffold = null

func _rebuild_utilities(utils: Array) -> void:
	if _utility_mount == null:
		return
	for child in _utility_mount.get_children():
		child.queue_free()
	for i in range(utils.size()):
		var uid := str(utils[i])
		if not UTILITY_MODELS.has(uid):
			continue
		var packed := AssetStreamer.get_scene(UTILITY_MODELS[uid])
		if packed == null:
			continue
		var prop := packed.instantiate() as Node3D
		prop.position = Vector3(-1.0 + float(i % 3) * 1.0, 0.12, 1.1)
		_utility_mount.add_child(prop)

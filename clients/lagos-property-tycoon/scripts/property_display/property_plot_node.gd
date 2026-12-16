class_name PropertyPlotNode
extends Node3D
## Represents a single 3D Lagos property plot, swapping GLB building tiers & physical utility props.

@export var property_id: String = ""
@export var district_id: String = ""

var current_level: int = -1
var current_owner_id: String = ""
var installed_utilities: Array = []

@onready var building_mount: Node3D = $BuildingMount
@onready var utility_mount: Node3D = $UtilityMount

const TIER_MODELS := {
	1: "res://assets/buildings/lagos_bungalow.glb",
	2: "res://assets/buildings/lekki_duplex.glb",
	3: "res://assets/buildings/vi_office_tower.glb",
	4: "res://assets/buildings/eko_atlantic_skyscraper.glb"
}

const UTILITY_MODELS := {
	"util_solar_inverter": "res://assets/utilities/solar_array.glb",
	"util_backup_generator": "res://assets/utilities/backup_generator.glb",
	"util_borehole_tank": "res://assets/utilities/water_borehole_tank.glb",
	"util_waste_drainage": "res://assets/utilities/waste_unit.glb"
}

func update_property_state(state: Dictionary) -> void:
	var next_level := int(state.get("developmentLevel", 0))
	var next_owner := str(state.get("ownerId", ""))
	var next_utils: Array = state.get("utilities", [])

	if next_level != current_level:
		current_level = next_level
		_rebuild_building_tier(next_level)

	if next_utils != installed_utilities:
		installed_utilities = next_utils.duplicate()
		_rebuild_utilities(installed_utilities)

	current_owner_id = next_owner

func _rebuild_building_tier(level: int) -> void:
	if not building_mount:
		return
	for child in building_mount.get_children():
		child.queue_free()
	if TIER_MODELS.has(level) and ResourceLoader.exists(TIER_MODELS[level]):
		var packed := load(TIER_MODELS[level]) as PackedScene
		if packed:
			var inst := packed.instantiate()
			inst.scale = Vector3(1.0, 0.05, 1.0)
			building_mount.add_child(inst)
			var tween := create_tween()
			tween.tween_property(inst, "scale", Vector3.ONE, 0.65).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)

func _rebuild_utilities(utils: Array) -> void:
	if not utility_mount:
		return
	for child in utility_mount.get_children():
		child.queue_free()
	for i in range(utils.size()):
		var uid := str(utils[i])
		if UTILITY_MODELS.has(uid) and ResourceLoader.exists(UTILITY_MODELS[uid]):
			var packed := load(UTILITY_MODELS[uid]) as PackedScene
			if packed:
				var prop := packed.instantiate()
				prop.position = Vector3(-1.0 + float(i % 3) * 1.0, 0.12, 1.0)
				utility_mount.add_child(prop)

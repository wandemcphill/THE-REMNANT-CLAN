class_name TrafficGridlockController
extends Node3D
## Physical vehicle queues (Danfos, Koropes, sedans) on the affected tiles of every active traffic zone.
## Rebuilt only when the zone signature changes; vehicle count is capped by the quality profile.

signal zones_changed(zones: Array)

const MODELS := [
	"res://assets/vehicles/yellow_danfo.glb",
	"res://assets/vehicles/lagos_sedan.glb",
	"res://assets/vehicles/white_korope.glb",
]

var audio: AudioDirector
var _signature: String = ""
var _spawned: Array[Node3D] = []
var _zones: Array = []

func apply_traffic(traffic: Dictionary) -> void:
	var zones: Array = traffic.get("zones", [])
	var sig := JSON.stringify(zones)
	if sig == _signature:
		return
	var had_zones := not _zones.is_empty()
	_signature = sig
	_zones = zones
	_clear_queue()
	var budget := int(QualitySettings.profile().get("max_vehicles", 8))
	for z in zones:
		var zone: Dictionary = z
		var tiles: Array = zone.get("affectedTileIndices", [])
		var count := mini(int(zone.get("vehicleQueueCount", 4)), budget)
		for i in range(count):
			if tiles.is_empty():
				break
			var tile := int(tiles[i % tiles.size()])
			_spawn_vehicle(tile, i)
	if not zones.is_empty() and not had_zones and audio:
		audio.play_sfx("gridlock", -8.0)
	zones_changed.emit(zones)

func is_active() -> bool:
	return not _zones.is_empty()

func vehicle_count() -> int:
	return _spawned.size()

func _spawn_vehicle(tile: int, slot: int) -> void:
	var packed := AssetStreamer.get_scene(MODELS[slot % MODELS.size()])
	if packed == null:
		return
	var v := packed.instantiate() as Node3D
	var base := LagosBoardController.get_tile_world_position(tile)
	var lane := float(slot / 3) * 1.15
	v.position = base + Vector3(-1.1 + float(slot % 3) * 1.1, 0.05, 1.5 + lane)
	v.rotation_degrees.y = 90.0 if tile < 8 or (tile >= 16 and tile < 24) else 0.0
	add_child(v)
	_spawned.append(v)

func _clear_queue() -> void:
	for v in _spawned:
		if is_instance_valid(v):
			v.queue_free()
	_spawned.clear()

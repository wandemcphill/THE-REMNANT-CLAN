class_name TrafficGridlockController
extends Node3D
## Spawns physical vehicle queues (Danfos, Koropes, Sedans) across congested Lagos districts.

var _spawned_queue: Array[Node3D] = []

func apply_traffic_status(traffic: Dictionary) -> void:
	_clear_queue()
	if not bool(traffic.get("active", false)):
		return
	var affected_tiles: Array = traffic.get("affectedTileIndices", [])
	var danfo_scene := load("res://assets/vehicles/yellow_danfo.glb") as PackedScene if ResourceLoader.exists("res://assets/vehicles/yellow_danfo.glb") else null
	var sedan_scene := load("res://assets/vehicles/lagos_sedan.glb") as PackedScene if ResourceLoader.exists("res://assets/vehicles/lagos_sedan.glb") else null
	for tile_idx in affected_tiles:
		var base_pos := LagosBoardController.get_tile_world_position(int(tile_idx))
		for q in range(2):
			var packed := danfo_scene if q == 0 else sedan_scene
			if packed:
				var veh := packed.instantiate() as Node3D
				veh.global_position = base_pos + Vector3(float(q) * 1.4, 0.05, 0.0)
				add_child(veh)
				_spawned_queue.append(veh)

func _clear_queue() -> void:
	for v in _spawned_queue:
		if is_instance_valid(v):
			v.queue_free()
	_spawned_queue.clear()

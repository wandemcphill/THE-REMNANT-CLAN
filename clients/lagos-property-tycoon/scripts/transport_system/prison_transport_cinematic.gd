class_name PrisonTransportCinematic
extends Node3D
## Animates mandatory dual prison transport cinematics:
## - KIRIKIRI PRISON -> Yellow Lagos Danfo Bus (res://assets/vehicles/yellow_danfo.glb)
## - IKOYI PRISON    -> White Lagos Korope Bus (res://assets/vehicles/white_korope.glb)

signal prison_arrival_completed(prison_id: String, banner_text: String)

var _active_vehicle: Node3D = null

func present_prison_assignment(assignment: Dictionary) -> void:
	if _active_vehicle and is_instance_valid(_active_vehicle):
		_active_vehicle.queue_free()

	var prison_id := str(assignment.get("prisonId", "kirikiri_prison"))
	var vehicle_id := str(assignment.get("transportVehicleId", "veh_yellow_danfo"))
	var banner := str(assignment.get("bannerText", "YOU HAVE BEEN SENT TO KIRIKIRI!"))
	var origin_idx := int(assignment.get("originTileIndex", 0))
	var dest_idx := int(assignment.get("destinationTileIndex", 8 if prison_id == "kirikiri_prison" else 24))

	var model_path := "res://assets/vehicles/yellow_danfo.glb" if vehicle_id == "veh_yellow_danfo" else "res://assets/vehicles/white_korope.glb"
	if ResourceLoader.exists(model_path):
		var packed := load(model_path) as PackedScene
		if packed:
			_active_vehicle = packed.instantiate()
			add_child(_active_vehicle)
			var start_pos := LagosBoardController.get_tile_world_position(origin_idx)
			var end_pos := LagosBoardController.get_tile_world_position(dest_idx)
			_active_vehicle.global_position = start_pos
			_active_vehicle.look_at(end_pos, Vector3.UP)
			var tween := create_tween()
			tween.tween_property(_active_vehicle, "global_position", end_pos, 2.8).set_trans(Tween.TRANS_SINE)
			await tween.finished

	prison_arrival_completed.emit(prison_id, banner)

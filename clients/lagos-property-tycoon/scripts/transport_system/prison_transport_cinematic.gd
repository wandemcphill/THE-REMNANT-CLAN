class_name PrisonTransportCinematic
extends Node3D
## Mandatory dual prison-transport cinematics, driven only by the server's `prisonTransit`:
##   kirikiri_prison -> yellow Lagos Danfo bus
##   ikoyi_prison    -> white Lagos Korope bus
## The vehicle is derived from the prison id (never trusted from the payload), so the pairing cannot be
## spoofed or mismatched. A transit is staged at most once per assignmentId (reconnect-safe), and joins
## mid-way (or is skipped) according to the server play clock.

signal cinematic_started(player_id: String, prison_id: String, banner_text: String, focus: Vector3)
signal prison_arrival_completed(player_id: String, prison_id: String, to_tile: int)

const VEHICLES := {
	"kirikiri_prison": {"model": "res://assets/vehicles/yellow_danfo.glb", "label": "Yellow Danfo", "sfx": "danfo", "banner": "YOU HAVE BEEN SENT TO KIRIKIRI!"},
	"ikoyi_prison": {"model": "res://assets/vehicles/white_korope.glb", "label": "White Korope", "sfx": "korope", "banner": "YOU HAVE BEEN SENT TO IKOYI PRISON!"},
}

var audio: AudioDirector
var board: LagosBoardController
var _staged: Dictionary = {}
var _vehicle: Node3D = null
var _active_assignment: String = ""
var _tween: Tween
var _pending_finish: Callable

static func vehicle_for_prison(prison_id: String) -> String:
	return str((VEHICLES.get(prison_id, VEHICLES["kirikiri_prison"]) as Dictionary)["model"])

static func banner_for_prison(prison_id: String) -> String:
	return str((VEHICLES.get(prison_id, VEHICLES["kirikiri_prison"]) as Dictionary)["banner"])

func is_playing() -> bool:
	return _vehicle != null and is_instance_valid(_vehicle)

func active_vehicle_model() -> String:
	return "" if not is_playing() else str(_vehicle.get_meta("model", ""))

## `transit` is snapshot.prisonTransit; `play_clock_ms` is snapshot.clock.playClockMs.
func present(transit: Dictionary, play_clock_ms: int) -> void:
	var assignment := str(transit.get("assignmentId", ""))
	if assignment == "" or _staged.has(assignment):
		return
	_staged[assignment] = true
	var prison_id := str(transit.get("prisonId", "kirikiri_prison"))
	if not VEHICLES.has(prison_id):
		prison_id = "kirikiri_prison"
	var player_id := str(transit.get("playerId", ""))
	var from_tile := int(transit.get("fromTile", 0))
	var to_tile := int(transit.get("toTile", 8 if prison_id == "kirikiri_prison" else 24))
	var duration_ms := maxi(1, int(transit.get("durationMs", 3000)))
	var elapsed_ms := play_clock_ms - int(transit.get("startedPlayMs", play_clock_ms))
	if board:
		board.hold_pawn(player_id, true)

	var spec: Dictionary = VEHICLES[prison_id]
	var banner := str(spec["banner"])
	var start_pos := LagosBoardController.get_tile_world_position(from_tile)
	var end_pos := LagosBoardController.get_tile_world_position(to_tile)
	# Server says the ride is already over (reconnect / late join): no replay, just land the pawn.
	if elapsed_ms >= duration_ms:
		_finish(player_id, prison_id, to_tile)
		return

	var packed := AssetStreamer.get_scene(str(spec["model"]))
	if packed == null:
		_finish(player_id, prison_id, to_tile)
		return
	# A newer transit interrupts the previous ride: land that pawn immediately so it is never left held.
	if _tween and _tween.is_valid():
		_tween.kill()
	if _pending_finish.is_valid():
		var prev := _pending_finish
		_pending_finish = Callable()
		prev.call()
	_clear_vehicle()
	_active_assignment = assignment
	_vehicle = packed.instantiate() as Node3D
	_vehicle.set_meta("model", str(spec["model"]))
	_vehicle.set_meta("prison_id", prison_id)
	add_child(_vehicle)
	var progress0 := clampf(float(elapsed_ms) / float(duration_ms), 0.0, 1.0)
	_vehicle.global_position = start_pos.lerp(end_pos, progress0)
	_vehicle.look_at(end_pos + Vector3(0, 0.0, 0.001), Vector3.UP)
	# Passenger marker in the player's colour so spectators can see who is being taken.
	var pax := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = 0.28
	sph.height = 0.56
	pax.mesh = sph
	var pm := StandardMaterial3D.new()
	pm.albedo_color = Color.WHITE
	pax.material_override = pm
	pax.position = Vector3(0, 1.5, 0)
	_vehicle.add_child(pax)
	cinematic_started.emit(player_id, prison_id, banner, start_pos.lerp(end_pos, 0.5))
	if audio:
		audio.play_sfx(str(spec["sfx"]))
	var remaining := float(duration_ms - elapsed_ms) / 1000.0
	if QualitySettings.reduced_motion:
		remaining = minf(remaining, 0.4)
	_pending_finish = func(): _finish(player_id, prison_id, to_tile)
	_tween = create_tween()
	_tween.tween_property(_vehicle, "global_position", end_pos, remaining).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	_tween.tween_callback(func():
		if _active_assignment == assignment:
			_pending_finish = Callable()
			_finish(player_id, prison_id, to_tile))

func _finish(player_id: String, prison_id: String, to_tile: int) -> void:
	_clear_vehicle()
	if board:
		board.release_pawn(player_id, to_tile)
	if audio:
		audio.play_sfx("prison")
	prison_arrival_completed.emit(player_id, prison_id, to_tile)

func _clear_vehicle() -> void:
	if _vehicle and is_instance_valid(_vehicle):
		_vehicle.queue_free()
	_vehicle = null

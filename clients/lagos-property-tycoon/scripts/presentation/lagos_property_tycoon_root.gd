class_name LagosPropertyTycoonRoot
extends Node3D
## Integration-Ready Root Scene Controller for TRC Lagos Property Tycoon (Godot 4).
## Exposes clear snapshot/event ingestion methods and player action request signals.
## Never computes authoritative balances, rent, dice outcomes, or TRC Coin settlements directly.

signal player_action_requested(action_type: String, actor_id: String, payload: Dictionary)
signal snapshot_applied(snapshot_version: int, state_hash: String)

@export var use_local_demo_adapter: bool = true

@onready var board_controller: Node = $LagosCityBoard
@onready var camera_rig: Node = $CameraRig
@onready var transport_cinematic: Node = $PrisonTransportCinematic
@onready var traffic_controller: Node = $TrafficGridlockController
@onready var event_director: Node = $TheatricalEventDirector
@onready var hud_controller: Control = $CanvasLayer/GameHUD

var _service_adapter: GameServiceAdapter
var _current_snapshot: Dictionary = {}

func _ready() -> void:
	if use_local_demo_adapter:
		_service_adapter = LocalSimulationAdapter.new()
	else:
		_service_adapter = GameServiceAdapter.new()

	TrcWebBridge.authoritative_snapshot_received.connect(receive_game_snapshot)
	TrcWebBridge.public_event_received.connect(receive_public_event)
	TrcWebBridge.runtime_settings_changed.connect(_on_runtime_settings_changed)

	if use_local_demo_adapter:
		receive_game_snapshot(_service_adapter.get_snapshot())

## Public Integration API — Section 24 Contract
func receive_game_snapshot(snapshot: Dictionary) -> void:
	var incoming_ver := int(snapshot.get("snapshotVersion", 0))
	var current_ver := int(_current_snapshot.get("snapshotVersion", 0))
	if incoming_ver > 0 and incoming_ver < current_ver:
		return
	_current_snapshot = snapshot.duplicate(true)
	if board_controller and board_controller.has_method("apply_snapshot"):
		board_controller.apply_snapshot(_current_snapshot)
	if traffic_controller and traffic_controller.has_method("apply_traffic_status"):
		traffic_controller.apply_traffic_status(_current_snapshot.get("traffic", {}))
	if _current_snapshot.get("activePrisonAssignment") != null and transport_cinematic and transport_cinematic.has_method("present_prison_assignment"):
		transport_cinematic.present_prison_assignment(_current_snapshot["activePrisonAssignment"])
	if _current_snapshot.get("activeEvent") != null and event_director and event_director.has_method("present_theatrical_event"):
		event_director.present_theatrical_event(_current_snapshot["activeEvent"])
	if hud_controller and hud_controller.has_method("render_snapshot"):
		hud_controller.render_snapshot(_current_snapshot)
	snapshot_applied.emit(incoming_ver, str(_current_snapshot.get("stateHash", "")))

func receive_public_event(event_data: Dictionary) -> void:
	if event_director and event_director.has_method("present_theatrical_event"):
		event_director.present_theatrical_event(event_data)

func request_action(action_type: String, payload: Dictionary = {}) -> void:
	var actor_id := str(_current_snapshot.get("currentPlayerId", "plr_tunde"))
	player_action_requested.emit(action_type, actor_id, payload)
	if OS.has_feature("web") and not use_local_demo_adapter:
		TrcWebBridge.emit_game_action_request(action_type, actor_id, payload)
		return
	if _service_adapter:
		var response := _service_adapter.dispatch_action(action_type, actor_id, payload)
		if response.has("snapshot"):
			receive_game_snapshot(response["snapshot"])

func _on_runtime_settings_changed(settings: Dictionary) -> void:
	if settings.has("muted"):
		QualitySettings.set_muted(bool(settings["muted"]))
	if settings.has("lowData"):
		QualitySettings.set_low_data_mode(bool(settings["lowData"]))
	if settings.has("reducedMotion"):
		QualitySettings.set_reduced_motion(bool(settings["reducedMotion"]))

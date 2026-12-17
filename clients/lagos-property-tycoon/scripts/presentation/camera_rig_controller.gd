class_name CameraRigController
extends Node3D
## Cinematic and spectator camera controller with the 8 broadcast presets. Auto-director follows the
## action (event / prison transit / traffic / current player) until a spectator picks a preset manually.

enum CameraPreset {
	FULL_BOARD,
	ACTIVE_PROPERTY,
	CURRENT_PLAYER,
	EVENT_CAMERA,
	CITY_OVERVIEW,
	PRISON_TRANSPORT,
	TRAFFIC_CAMERA,
	TOURNAMENT_OVERVIEW,
}

const PRESET_NAMES := {
	"FULL_BOARD": CameraPreset.FULL_BOARD,
	"ACTIVE_PROPERTY": CameraPreset.ACTIVE_PROPERTY,
	"CURRENT_PLAYER": CameraPreset.CURRENT_PLAYER,
	"EVENT_CAMERA": CameraPreset.EVENT_CAMERA,
	"CITY_OVERVIEW": CameraPreset.CITY_OVERVIEW,
	"PRISON_TRANSPORT": CameraPreset.PRISON_TRANSPORT,
	"TRAFFIC_CAMERA": CameraPreset.TRAFFIC_CAMERA,
	"TOURNAMENT_OVERVIEW": CameraPreset.TOURNAMENT_OVERVIEW,
}

@onready var camera: Camera3D = $Camera3D

var auto_director: bool = true
var current_preset: CameraPreset = CameraPreset.FULL_BOARD

var _target_position := Vector3(0.0, 31.0, 35.0)
var _target_look_at := Vector3.ZERO
var _damp_speed := 4.5
var _orbit_yaw := 0.0
var _zoom := 1.0
var _dragging := false

func _ready() -> void:
	set_camera_preset(CameraPreset.FULL_BOARD)
	if camera:
		camera.global_position = _target_position
		camera.look_at(_target_look_at, Vector3.UP)
		camera.make_current()

func _process(delta: float) -> void:
	if camera == null:
		return
	var dt := minf(delta, 0.05)
	var factor := 1.0 if QualitySettings.reduced_motion else 1.0 - exp(-_damp_speed * dt)
	var pos := _target_position
	if _orbit_yaw != 0.0 or _zoom != 1.0:
		var rel := (_target_position - _target_look_at).rotated(Vector3.UP, _orbit_yaw) * _zoom
		pos = _target_look_at + rel
	camera.global_position = camera.global_position.lerp(pos, factor)
	camera.look_at(_target_look_at, Vector3.UP)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP:
			_zoom = clampf(_zoom * 0.92, 0.45, 1.6)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_zoom = clampf(_zoom * 1.08, 0.45, 1.6)
		elif mb.button_index == MOUSE_BUTTON_RIGHT or mb.button_index == MOUSE_BUTTON_MIDDLE:
			_dragging = mb.pressed
	elif event is InputEventMouseMotion and _dragging:
		_orbit_yaw -= (event as InputEventMouseMotion).relative.x * 0.005
	elif event is InputEventScreenDrag:
		_orbit_yaw -= (event as InputEventScreenDrag).relative.x * 0.004

func reset_orbit() -> void:
	_orbit_yaw = 0.0
	_zoom = 1.0

func set_camera_preset_by_name(preset_name: String, focus_point: Vector3 = Vector3.ZERO, manual: bool = true) -> void:
	if not PRESET_NAMES.has(preset_name):
		return
	if manual:
		auto_director = false
	reset_orbit()
	set_camera_preset(PRESET_NAMES[preset_name], focus_point)

## Used by the auto-director; ignored once a spectator takes manual control.
func direct(preset: CameraPreset, focus_point: Vector3 = Vector3.ZERO) -> void:
	if not auto_director:
		return
	set_camera_preset(preset, focus_point)

func set_camera_preset(preset: CameraPreset, focus_point: Vector3 = Vector3.ZERO) -> void:
	current_preset = preset
	match preset:
		CameraPreset.FULL_BOARD:
			_target_position = Vector3(6.0, 26.0, 44.0)
			_target_look_at = Vector3(0.0, 0.6, 1.5)
		CameraPreset.CITY_OVERVIEW:
			_target_position = Vector3(32.0, 18.0, -30.0)
			_target_look_at = Vector3(0.0, 2.0, 0.0)
		CameraPreset.TOURNAMENT_OVERVIEW:
			_target_position = Vector3(-30.0, 34.0, 30.0)
			_target_look_at = Vector3.ZERO
		CameraPreset.ACTIVE_PROPERTY, CameraPreset.CURRENT_PLAYER, CameraPreset.EVENT_CAMERA:
			_target_look_at = focus_point + Vector3(0.0, 1.2, 0.0)
			_target_position = focus_point + Vector3(9.5, 11.5, 10.5)
		CameraPreset.PRISON_TRANSPORT:
			_target_look_at = focus_point + Vector3(0.0, 1.4, 0.0)
			_target_position = focus_point + Vector3(8.0, 10.0, 11.0)
		CameraPreset.TRAFFIC_CAMERA:
			_target_look_at = focus_point
			_target_position = focus_point + Vector3(11.0, 11.5, -8.5)

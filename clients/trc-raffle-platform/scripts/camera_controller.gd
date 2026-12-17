class_name CameraController
extends Node3D
## Controllable Broadcast Virtual Camera System with 10 reusable cinematic presets,
## smooth transitions, and winning-peg impact shake & zoom punch.

signal camera_preset_changed(preset_id: String, label: String)

@export var transition_speed: float = 4.2
@export var handheld_drift_amount: float = 0.038

var presets: Dictionary = {}
var current_preset_id: String = "main_stage"

var _camera: Camera3D = null
var _target_pos: Vector3 = Vector3(0.4, 3.3, 7.2)
var _target_look: Vector3 = Vector3(0.0, 2.2, 0.0)
var _current_look: Vector3 = Vector3(0.0, 2.2, 0.0)
var _target_fov: float = 44.0
var _drift_time: float = 0.0
var _shake_trauma: float = 0.0
var _zoom_punch_offset: float = 0.0


func _ready() -> void:
	_camera = get_node_or_null("BroadcastCamera3D") as Camera3D
	if _camera == null:
		_camera = Camera3D.new()
		_camera.name = "BroadcastCamera3D"
		_camera.current = true
		add_child(_camera)
	_load_presets()
	switch_to_preset("main_stage", true)


func _load_presets() -> void:
	var path: String = "res://data/broadcast_presets/camera_presets.json"
	if FileAccess.file_exists(path):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
		if parsed is Dictionary and parsed.get("presets") is Dictionary:
			presets = parsed["presets"]
	if presets.is_empty():
		presets = {
			"main_stage": {"label": "Main Stage", "position": [0.4, 3.3, 7.2], "target": [0.0, 2.2, 0.0], "fov": 44.0},
		}


func get_preset_ids() -> Array[String]:
	var ids: Array[String] = []
	for k in presets.keys():
		ids.append(str(k))
	return ids


func get_preset_label(preset_id: String) -> String:
	var p: Variant = presets.get(preset_id, null)
	if p is Dictionary:
		return str(p.get("label", preset_id))
	return preset_id


func switch_to_preset(preset_id: String, instant: bool = false) -> bool:
	var p: Variant = presets.get(preset_id, null)
	if not (p is Dictionary):
		return false
	current_preset_id = preset_id
	ApplicationState.active_camera_preset = preset_id
	_target_pos = _vec3_from_arr(p.get("position", [0.0, 3.3, 7.2]))
	_target_look = _vec3_from_arr(p.get("target", [0.0, 2.2, 0.0]))
	_target_fov = float(p.get("fov", 44.0))
	if instant or AppConfig.reduced_motion:
		if _camera != null:
			_camera.position = _target_pos
			_current_look = _target_look
			_camera.fov = _target_fov
			_camera.look_at(_current_look, Vector3.UP)
	camera_preset_changed.emit(preset_id, str(p.get("label", preset_id)))
	return true


func trigger_impact_shake(intensity: float = 0.12, zoom_punch_fov: float = -4.5) -> void:
	if AppConfig.reduced_motion:
		return
	_shake_trauma = clampf(maxf(_shake_trauma, intensity), 0.0, 0.35)
	_zoom_punch_offset = clampf(zoom_punch_fov, -8.0, 4.0)


func _process(delta: float) -> void:
	if _camera == null:
		return
	_drift_time += delta
	var lerp_w: float = 1.0 - exp(-transition_speed * delta)
	var drift := Vector3.ZERO
	if not AppConfig.reduced_motion:
		drift = Vector3(
			sin(_drift_time * 0.65) * handheld_drift_amount,
			cos(_drift_time * 0.45) * handheld_drift_amount * 0.6,
			0.0
		)
	var shake_offset := Vector3.ZERO
	if _shake_trauma > 0.001:
		var mag: float = _shake_trauma * _shake_trauma * 1.4
		shake_offset = Vector3(
			sin(_drift_time * 52.0) * mag,
			cos(_drift_time * 63.0) * mag * 0.85,
			0.0
		)
		_shake_trauma = maxf(0.0, _shake_trauma - delta * 0.55)
	if absf(_zoom_punch_offset) > 0.01:
		_zoom_punch_offset = lerpf(_zoom_punch_offset, 0.0, minf(1.0, delta * 3.8))

	_camera.position = _camera.position.lerp(_target_pos + drift, lerp_w) + shake_offset
	_current_look = _current_look.lerp(_target_look, lerp_w)
	_camera.fov = lerpf(_camera.fov, _target_fov + _zoom_punch_offset, lerp_w)
	if _camera.position.distance_squared_to(_current_look) > 0.001:
		_camera.look_at(_current_look, Vector3.UP)


func _vec3_from_arr(arr: Variant) -> Vector3:
	if arr is Array and arr.size() >= 3:
		return Vector3(float(arr[0]), float(arr[1]), float(arr[2]))
	return Vector3(0.0, 3.3, 7.2)

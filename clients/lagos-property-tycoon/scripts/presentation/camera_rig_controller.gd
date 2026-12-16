class_name CameraRigController
extends Node3D
## Cinematic & Spectator Camera Controller supporting all 8 required broadcast camera presets.

enum CameraPreset {
	FULL_BOARD,
	ACTIVE_PROPERTY,
	CURRENT_PLAYER,
	EVENT_CAMERA,
	CITY_OVERVIEW,
	PRISON_TRANSPORT,
	TRAFFIC_CAMERA,
	TOURNAMENT_OVERVIEW
}

@onready var camera: Camera3D = $Camera3D

var _target_position := Vector3(0.0, 31.0, 35.0)
var _target_look_at := Vector3.ZERO
var _damp_speed := 4.5

func _process(delta: float) -> void:
	var dt := minf(delta, 0.05)
	var factor := 1.0 - exp(-_damp_speed * dt)
	camera.global_position = camera.global_position.lerp(_target_position, factor)
	camera.look_at(_target_look_at, Vector3.UP)

func set_camera_preset(preset: CameraPreset, focus_point: Vector3 = Vector3.ZERO) -> void:
	match preset:
		CameraPreset.FULL_BOARD:
			_target_position = Vector3(0.0, 31.0, 35.0)
			_target_look_at = Vector3.ZERO
		CameraPreset.CITY_OVERVIEW:
			_target_position = Vector3(28.0, 22.0, -28.0)
			_target_look_at = Vector3(0.0, 1.5, 0.0)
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

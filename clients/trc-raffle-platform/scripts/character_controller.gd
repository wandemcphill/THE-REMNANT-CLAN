class_name CharacterController
extends Node3D
## Upgraded 3D Broadcast Host Animation Controller.
## Drives articulated HostTorso, HostHead, HostArm_L, HostArm_R, and vertical broadcast bounce.

enum HostState {
	IDLE,
	GREETING,
	SPEAKING,
	EXCITEMENT,
	ANNOUNCEMENT,
	VICTORY,
	CELEBRATION,
}

var current_state: HostState = HostState.IDLE
var _t: float = 0.0
var _base_y: float = 0.0
var _torso: Node3D = null
var _head: Node3D = null
var _arm_l: Node3D = null
var _arm_r: Node3D = null


func _ready() -> void:
	_base_y = position.y
	_torso = find_child("HostTorso", true, false) as Node3D
	_head = find_child("HostHead", true, false) as Node3D
	_arm_l = find_child("HostArm_L", true, false) as Node3D
	_arm_r = find_child("HostArm_R", true, false) as Node3D


func set_host_state(new_state: HostState) -> void:
	current_state = new_state


func set_host_state_by_name(state_name: String) -> void:
	match state_name.to_upper():
		"GREETING":
			current_state = HostState.GREETING
		"SPEAKING":
			current_state = HostState.SPEAKING
		"EXCITEMENT":
			current_state = HostState.EXCITEMENT
		"ANNOUNCEMENT":
			current_state = HostState.ANNOUNCEMENT
		"VICTORY":
			current_state = HostState.VICTORY
		"CELEBRATION":
			current_state = HostState.CELEBRATION
		_:
			current_state = HostState.IDLE


func _process(delta: float) -> void:
	if AppConfig.reduced_motion:
		return
	_t += delta
	var bounce_y: float = sin(_t * 2.1) * 0.008 # subtle natural breathing
	var torso_pitch: float = sin(_t * 1.5) * 0.02
	var torso_yaw: float = sin(_t * 0.7) * 0.05
	var head_yaw: float = sin(_t * 1.05) * 0.10
	var head_pitch: float = 0.0
	var arm_l_x: float = 0.06
	var arm_l_z: float = 0.14
	var arm_r_x: float = -0.62 # broadcast mic held ready
	var arm_r_z: float = -0.10

	match current_state:
		HostState.IDLE:
			torso_yaw = sin(_t * 0.6) * 0.07
			arm_l_x = 0.04 + sin(_t * 1.2) * 0.04
		HostState.GREETING:
			arm_l_x = -2.25
			arm_l_z = 0.42 + sin(_t * 7.2) * 0.30
			head_yaw = sin(_t * 2.4) * 0.18
			torso_yaw = 0.12
		HostState.SPEAKING:
			# Expressive prime-time host hand sweeps & head nods
			arm_l_x = -0.82 + sin(_t * 4.4) * 0.34
			arm_l_z = 0.25 + cos(_t * 3.1) * 0.18
			arm_r_x = -0.92 + cos(_t * 3.2) * 0.10
			head_pitch = sin(_t * 4.2) * 0.09
			head_yaw = sin(_t * 1.6) * 0.20
			torso_yaw = sin(_t * 1.1) * 0.10
		HostState.EXCITEMENT:
			bounce_y = absf(sin(_t * 5.2)) * 0.045
			torso_pitch = -0.06
			torso_yaw = sin(_t * 3.6) * 0.16
			arm_l_x = -1.75 + sin(_t * 7.5) * 0.32
			arm_r_x = -1.48 + cos(_t * 7.5) * 0.24
		HostState.ANNOUNCEMENT:
			# Gesturing dramatically toward the 3D wheel centre stage
			torso_yaw = -0.28
			head_yaw = -0.16 + sin(_t * 2.0) * 0.08
			arm_l_x = -1.55
			arm_l_z = 0.65
			arm_r_x = -1.05
		HostState.VICTORY, HostState.CELEBRATION:
			# Joyful victory bounce & double-arm celebratory pump
			bounce_y = absf(sin(_t * 6.8)) * 0.085
			arm_l_x = -2.65 + sin(_t * 8.4) * 0.24
			arm_l_z = 0.38 + cos(_t * 4.2) * 0.14
			arm_r_x = -2.45 + cos(_t * 8.4) * 0.24
			arm_r_z = -0.38 - cos(_t * 4.2) * 0.14
			torso_pitch = -0.08 + sin(_t * 6.8) * 0.05
			head_pitch = -0.06

	var s: float = minf(1.0, delta * 9.0)
	position.y = lerpf(position.y, _base_y + bounce_y, s)
	if _torso != null:
		_torso.rotation.x = lerpf(_torso.rotation.x, torso_pitch, s)
		_torso.rotation.y = lerpf(_torso.rotation.y, torso_yaw, s)
	if _head != null:
		_head.rotation.x = lerpf(_head.rotation.x, head_pitch, s)
		_head.rotation.y = lerpf(_head.rotation.y, head_yaw, s)
	if _arm_l != null:
		_arm_l.rotation.x = lerpf(_arm_l.rotation.x, arm_l_x, s)
		_arm_l.rotation.z = lerpf(_arm_l.rotation.z, arm_l_z, s)
	if _arm_r != null:
		_arm_r.rotation.x = lerpf(_arm_r.rotation.x, arm_r_x, s)
		_arm_r.rotation.z = lerpf(_arm_r.rotation.z, arm_r_z, s)

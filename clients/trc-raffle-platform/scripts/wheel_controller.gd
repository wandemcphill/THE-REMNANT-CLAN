class_name WheelController
extends Node3D
## Deterministic 3D Raffle Wheel Presentation Controller.
##
## FUNDAMENTAL RULE:
## This controller NEVER selects a winner, NEVER generates winning tickets,
## and NEVER uses random number generators as raffle authority.
## It strictly animates to the backend-supplied `winnerIndex` / `settledWinners[]`.

signal spin_started(draw_id: String, target_winner_index: int)
signal peg_passed(segment_index: int)
signal winning_peg_locked(winner_index: int)
signal spin_completed(backend_result: Dictionary)

const SEGMENT_COUNT := 12
const SEGMENT_ARC := TAU / float(SEGMENT_COUNT)

@export var spin_duration_seconds: float = 7.4
@export var full_rotations: int = 7

var is_spinning: bool = false
var current_angle: float = 0.0
var last_backend_result: Dictionary = {}
var last_settled_index: int = -1

var _rotor: Node3D = null
var _pointer_flapper: Node3D = null
var _spin_elapsed: float = 0.0
var _start_angle: float = 0.0
var _target_angle: float = 0.0
var _last_peg_bucket: int = 0
var _flapper_angle: float = 0.0
var _flapper_vel: float = 0.0
var _peg_kick_offset: float = 0.0
var _peg_kick_vel: float = 0.0
var _prev_eased: float = 0.0
var _active_result: Dictionary = {}


func _ready() -> void:
	_bind_wheel_nodes()
	_attach_segment_labels()


func _bind_wheel_nodes() -> void:
	_rotor = find_child("WheelRotor", true, false) as Node3D
	_pointer_flapper = find_child("PointerFlapper", true, false) as Node3D


func _attach_segment_labels() -> void:
	if _rotor == null:
		return
	for i in range(SEGMENT_COUNT):
		var lbl := Label3D.new()
		lbl.name = "SegmentLabel_%02d" % i
		lbl.text = "%02d" % (i + 1)
		lbl.font_size = 46
		lbl.outline_size = 10
		lbl.modulate = Color(0.97, 0.97, 0.99) if i % 4 != 1 else Color(0.04, 0.08, 0.18)
		lbl.outline_modulate = Color(0.02, 0.04, 0.09)
		var ang: float = float(i) * SEGMENT_ARC + PI * 0.5
		lbl.position = Vector3(cos(ang) * 1.12, sin(ang) * 1.12, -0.145)
		lbl.rotation.y = PI
		lbl.rotation.z = ang - PI * 0.5
		_rotor.add_child(lbl)


func _process(delta: float) -> void:
	var dt: float = clampf(delta, 0.001, 0.05)
	if is_spinning:
		_spin_elapsed += dt
		var t: float = clampf(_spin_elapsed / maxf(0.1, spin_duration_seconds), 0.0, 1.0)
		var eased: float = _mechanical_ease(t)
		var angular_speed_norm: float = clampf(((eased - _prev_eased) / dt) * 1.35, 0.0, 1.0)
		_prev_eased = eased

		# Subtle tactile peg-resistance micro-kick damped smoothly to zero before t=1.0
		var kick_acc: float = -240.0 * _peg_kick_offset - 22.0 * _peg_kick_vel
		_peg_kick_vel += kick_acc * dt
		_peg_kick_offset += _peg_kick_vel * dt
		var kick_fade: float = clampf((1.0 - t) / 0.06, 0.0, 1.0)

		# Heavy mechanical settle recoil near the final peg (0.90..1.0) landing dead-centre at t=1.0
		var settle_overshoot: float = 0.0
		if not AppConfig.reduced_motion and t > 0.90 and t < 1.0:
			var s_u: float = (t - 0.90) / 0.10
			settle_overshoot = sin(s_u * PI) * 0.024 * (1.0 - s_u) * (1.0 - s_u)

		var base_angle: float = lerpf(_start_angle, _target_angle, eased)
		current_angle = base_angle + settle_overshoot + (_peg_kick_offset * kick_fade if not AppConfig.reduced_motion else 0.0)
		_apply_rotor_angle(current_angle)

		# Physical pointer-peg deflection on every peg boundary crossing
		var peg_bucket: int = int(floor((base_angle + SEGMENT_ARC * 0.5) / SEGMENT_ARC))
		if peg_bucket != _last_peg_bucket:
			_last_peg_bucket = peg_bucket
			var speed_factor: float = clampf(0.32 + angular_speed_norm * 0.68, 0.32, 1.0)
			# Sharper tactile spring snap + subtle wheel resistance kick as peg pushes past pointer
			_flapper_angle = clampf(0.34 + 0.34 * speed_factor, 0.32, 0.72)
			_flapper_vel = -5.6 * speed_factor
			if not AppConfig.reduced_motion and t > 0.45 and t < 0.96:
				_peg_kick_vel = -0.18 * (1.0 - speed_factor * 0.55)
			var seg_idx: int = posmod(peg_bucket, SEGMENT_COUNT)
			peg_passed.emit(seg_idx)
			AudioController.play_wheel_peg_click(angular_speed_norm, false)

		if t >= 1.0:
			is_spinning = false
			_peg_kick_offset = 0.0
			_peg_kick_vel = 0.0
			current_angle = fposmod(_target_angle, TAU)
			_apply_rotor_angle(current_angle)
			last_backend_result = _active_result.duplicate(true)
			last_settled_index = int(_active_result.get("winner_index", 0))
			AudioController.play_wheel_peg_click(0.15, true)
			winning_peg_locked.emit(last_settled_index)
			spin_completed.emit(last_backend_result)

	# Crisp damped harmonic spring physics on the pointer flapper
	if _pointer_flapper != null and (absf(_flapper_angle) > 0.001 or absf(_flapper_vel) > 0.001):
		var spring_k: float = 310.0
		var damping: float = 19.5
		var acc: float = -spring_k * _flapper_angle - damping * _flapper_vel
		_flapper_vel += acc * dt
		_flapper_angle += _flapper_vel * dt
		_pointer_flapper.rotation.z = clampf(_flapper_angle, -0.28, 0.76)


func spin_to_backend_result(backend_result: Dictionary) -> bool:
	if not backend_result.has("winner_index") and not backend_result.has("winnerIndex"):
		ErrorHandler.log_error("WHEEL", "Cannot spin wheel: awaiting backend-supplied winnerIndex.")
		return false

	var winner_idx: int = clampi(
		int(backend_result.get("winner_index", backend_result.get("winnerIndex", 0))),
		0,
		SEGMENT_COUNT - 1
	)
	_active_result = backend_result.duplicate(true)
	_active_result["winner_index"] = winner_idx

	_start_angle = fposmod(current_angle, TAU)
	var stop_mod: float = angle_for_segment(winner_idx)
	var delta_mod: float = fposmod(stop_mod - _start_angle, TAU)
	var rotations_to_do: int = 2 if AppConfig.reduced_motion else full_rotations
	_target_angle = _start_angle + float(rotations_to_do) * TAU + delta_mod
	_spin_elapsed = 0.0
	_prev_eased = 0.0
	_peg_kick_offset = 0.0
	_peg_kick_vel = 0.0
	_last_peg_bucket = int(floor((_start_angle + SEGMENT_ARC * 0.5) / SEGMENT_ARC))
	is_spinning = true

	var draw_id: String = str(backend_result.get("draw_id", backend_result.get("drawId", "")))
	ErrorHandler.log_info("WHEEL", "Presenting backend result for %s -> segment #%d" % [draw_id, winner_idx])
	spin_started.emit(draw_id, winner_idx)
	return true


func snap_to_backend_result(backend_result: Dictionary) -> int:
	var winner_idx: int = clampi(
		int(backend_result.get("winner_index", backend_result.get("winnerIndex", 0))),
		0,
		SEGMENT_COUNT - 1
	)
	is_spinning = false
	_peg_kick_offset = 0.0
	_peg_kick_vel = 0.0
	current_angle = angle_for_segment(winner_idx)
	_apply_rotor_angle(current_angle)
	last_backend_result = backend_result.duplicate(true)
	last_settled_index = winner_idx
	return winner_idx


func angle_for_segment(segment_index: int) -> float:
	var idx: int = clampi(segment_index, 0, SEGMENT_COUNT - 1)
	return fposmod(float(idx) * SEGMENT_ARC, TAU)


func _apply_rotor_angle(angle_rad: float) -> void:
	if _rotor != null:
		_rotor.rotation.z = angle_rad


func _mechanical_ease(t: float) -> float:
	# Heavier wheel spin inertia: deliberate torque ramp-up (0..12%), sustained heavy momentum,
	# then long, dramatic quintic deceleration into the backend-verified winning peg.
	if t < 0.12:
		var u: float = t / 0.12
		return 0.10 * (u * u * u)
	var v: float = (t - 0.12) / 0.88
	var inv: float = 1.0 - v
	return 0.10 + 0.90 * (1.0 - inv * inv * inv * inv * inv)

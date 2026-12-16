class_name PoliceCheckpointController
extends Node3D
## Real 3D alternating red / blue blinking OmniLight3D beacons plus a barrier arm.
## Reduced-motion switches the hard flash to a slow cross-fade (photosensitivity safe).

@export var flash_hz: float = 3.5
@export var lights_active: bool = true
@export var base_energy: float = 5.5

@onready var red_light: OmniLight3D = $RedBeaconLight
@onready var blue_light: OmniLight3D = $BlueBeaconLight
@onready var barrier_pivot: Node3D = $BarrierPivot

var _elapsed: float = 0.0
var _boost: float = 1.0
var _range: float = 9.0

func _ready() -> void:
	add_to_group("police_checkpoint")
	QualitySettings.quality_changed.connect(_on_quality_changed)
	_on_quality_changed(QualitySettings.profile())

func _on_quality_changed(profile: Dictionary) -> void:
	_range = float(profile.get("police_range", 9.0))
	if red_light:
		red_light.omni_range = _range
	if blue_light:
		blue_light.omni_range = _range

func _process(delta: float) -> void:
	if not lights_active:
		return
	_elapsed += minf(delta, 0.05)
	var e := base_energy * _boost
	if QualitySettings.reduced_motion:
		var phase := 0.5 + 0.5 * sin(_elapsed * 1.4)
		if red_light:
			red_light.light_energy = lerpf(0.4, e * 0.6, phase)
		if blue_light:
			blue_light.light_energy = lerpf(0.4, e * 0.6, 1.0 - phase)
		return
	var red_on := int(floor(_elapsed * flash_hz)) % 2 == 0
	if red_light:
		red_light.light_energy = e if red_on else 0.15
	if blue_light:
		blue_light.light_energy = 0.15 if red_on else e

func set_alert(active: bool) -> void:
	_boost = 1.6 if active else 1.0

func set_barrier_open(is_open: bool) -> void:
	if not barrier_pivot:
		return
	var target_deg := 75.0 if is_open else 0.0
	if QualitySettings.reduced_motion:
		barrier_pivot.rotation_degrees.z = target_deg
		return
	var tween := create_tween()
	tween.tween_property(barrier_pivot, "rotation_degrees:z", target_deg, 0.45)

class_name PoliceCheckpointController
extends Node3D
## Drives real 3D alternating red and blue blinking checkpoint lights and barrier arm animation.

@export var flash_hz: float = 3.5
@export var lights_active: bool = true

@onready var red_light: OmniLight3D = $RedBeaconLight
@onready var blue_light: OmniLight3D = $BlueBeaconLight
@onready var barrier_pivot: Node3D = $BarrierPivot

var _elapsed: float = 0.0

func _process(delta: float) -> void:
	if not lights_active:
		return
	_elapsed += minf(delta, 0.05)
	var red_on := int(floor(_elapsed * flash_hz)) % 2 == 0
	if red_light:
		red_light.light_energy = 5.5 if red_on else 0.15
	if blue_light:
		blue_light.light_energy = 0.15 if red_on else 5.5

func set_barrier_open(is_open: bool) -> void:
	if not barrier_pivot:
		return
	var target_deg := 75.0 if is_open else 0.0
	var tween := create_tween()
	tween.tween_property(barrier_pivot, "rotation_degrees:z", target_deg, 0.45)

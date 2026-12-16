class_name AgberoCheckpointController
extends Node3D
## Informal roadside Agbero Union toll gate. The wooden pole rises/falls and a small "chairman" crew
## (procedural figures) paces by the gate while an encounter is active. Levy outcomes come from the server.

signal checkpoint_encounter_started(checkpoint_id: String)
signal checkpoint_encounter_ended(checkpoint_id: String)

@export var checkpoint_id: String = "agbero_oshodi_gate"

var _crew: Node3D
var _active: bool = false
var _t: float = 0.0

func _ready() -> void:
	add_to_group("agbero_gate")

func trigger_encounter() -> void:
	if _active:
		return
	_active = true
	_spawn_crew()
	checkpoint_encounter_started.emit(checkpoint_id)

func end_encounter(paid: bool = true) -> void:
	if not _active:
		return
	_active = false
	if _crew and is_instance_valid(_crew):
		_crew.queue_free()
		_crew = null
	if paid and not QualitySettings.reduced_motion:
		var tween := create_tween()
		tween.tween_property(self, "rotation_degrees:y", rotation_degrees.y + 6.0, 0.15)
		tween.tween_property(self, "rotation_degrees:y", rotation_degrees.y, 0.2)
	checkpoint_encounter_ended.emit(checkpoint_id)

func is_active() -> bool:
	return _active

func _spawn_crew() -> void:
	_crew = Node3D.new()
	_crew.name = "AgberoCrew"
	add_child(_crew)
	var shirt := StandardMaterial3D.new()
	shirt.albedo_color = Color(0.9, 0.78, 0.15)
	for i in range(3):
		var figure := MeshInstance3D.new()
		var capsule := CapsuleMesh.new()
		capsule.radius = 0.2
		capsule.height = 0.95
		figure.mesh = capsule
		figure.material_override = shirt
		figure.position = Vector3(-0.9 + float(i) * 0.9, 0.5, 1.1)
		_crew.add_child(figure)

func _process(delta: float) -> void:
	if not _active or _crew == null or QualitySettings.reduced_motion:
		return
	_t += delta
	var i := 0
	for f in _crew.get_children():
		(f as Node3D).position.x = -0.9 + float(i) * 0.9 + sin(_t * 2.0 + float(i)) * 0.18
		i += 1

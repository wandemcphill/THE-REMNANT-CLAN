class_name AgberoCheckpointController
extends Node3D
## Presents informal roadside Agbero Union toll gates and levy negotiation prompts.

signal checkpoint_encounter_started(checkpoint_id: String)

@export var checkpoint_id: String = "agbero_oshodi_gate"

func trigger_encounter() -> void:
	checkpoint_encounter_started.emit(checkpoint_id)

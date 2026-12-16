class_name PrisonController
extends Node3D
## Displays rule-driven Kirikiri Prison and Ikoyi Prison incarceration state and legal release options.

@export var prison_id: String = "kirikiri_prison"
@export var display_name: String = "KIRIKIRI PRISON"

func get_prison_summary(assignment: Dictionary) -> Dictionary:
	return {
		"prisonId": prison_id,
		"displayName": display_name,
		"turnsRemaining": int(assignment.get("turnsRemaining", 0)),
		"authorisedActions": assignment.get("authorisedActions", ["PAY_BAIL", "SERVE_TURN"])
	}

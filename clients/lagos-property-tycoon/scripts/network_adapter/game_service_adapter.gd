class_name GameServiceAdapter
extends RefCounted
## Abstract Service Boundary separating Godot presentation from authoritative TRC logic.
## Cursor binds TRCProductionAdapter to TRC's live multiplayer, wallet, and tournament backend.

var is_authoritative_production: bool = false
var latest_snapshot: Dictionary = {}

func get_snapshot() -> Dictionary:
	return latest_snapshot.duplicate(true)

func ingest_authoritative_snapshot(incoming: Dictionary) -> bool:
	var incoming_ver := int(incoming.get("snapshotVersion", 0))
	var current_ver := int(latest_snapshot.get("snapshotVersion", 0))
	if incoming_ver <= current_ver:
		return false
	latest_snapshot = incoming.duplicate(true)
	return true

func dispatch_action(_action_type: String, _actor_id: String, _payload: Dictionary = {}) -> Dictionary:
	return {
		"accepted": false,
		"rejectionReason": "TRC Production Backend is not connected in standalone Godot source. Wire TRCProductionAdapter in Cursor.",
		"snapshot": latest_snapshot.duplicate(true)
	}

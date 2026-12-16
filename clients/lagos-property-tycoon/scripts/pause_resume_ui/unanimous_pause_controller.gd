class_name UnanimousPauseController
extends Control
## Displays unanimous pause & resume approvals, original seats, snapshot version, and state hash.

signal pause_approval_sent(player_id: String)
signal resume_approval_sent(player_id: String)

var current_banner: String = "LIVE MATCH"

func apply_pause_state(pause_state: Dictionary, snapshot_version: int, state_hash: String) -> void:
	current_banner = str(pause_state.get("bannerLabel", "LIVE MATCH"))
	set_meta("snapshotVersion", snapshot_version)
	set_meta("stateHash", state_hash)

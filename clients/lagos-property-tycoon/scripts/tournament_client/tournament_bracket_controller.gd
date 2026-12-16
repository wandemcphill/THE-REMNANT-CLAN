class_name TournamentBracketController
extends Control
## Displays authoritative 32-entrant multi-table tournament progression, advancement, and final table.

var _tournament_state: Dictionary = {}

func update_tournament_state(state: Dictionary) -> void:
	_tournament_state = state.duplicate(true)

func get_active_table_count() -> int:
	return _tournament_state.get("tables", []).size()

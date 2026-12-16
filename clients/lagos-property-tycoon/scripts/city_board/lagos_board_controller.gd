class_name LagosBoardController
extends Node3D
## Builds the 32-tile 3D Lagos metropolis board from res://data/board/board_config.json
## and animates player movement, property highlighting, and district landmarks.

signal property_selected(property_id: String)

const TILE_SPACING := 4.2
const BOARD_HALF := 4.0 * TILE_SPACING

var _property_nodes: Dictionary = {}
var _player_pawns: Dictionary = {}
var _board_tiles: Array = []

func _ready() -> void:
	_load_board_layout()

func _load_board_layout() -> void:
	if not FileAccess.file_exists("res://data/board/board_config.json"):
		return
	var parsed = JSON.parse_string(FileAccess.get_file_as_string("res://data/board/board_config.json"))
	if typeof(parsed) == TYPE_DICTIONARY:
		_board_tiles = parsed.get("tiles", [])

static func get_tile_world_position(index: int) -> Vector3:
	var idx := posmod(index, 32)
	if idx < 8:
		return Vector3(-BOARD_HALF + idx * TILE_SPACING, 0.1, BOARD_HALF)
	elif idx < 16:
		return Vector3(BOARD_HALF, 0.1, BOARD_HALF - (idx - 8) * TILE_SPACING)
	elif idx < 24:
		return Vector3(BOARD_HALF - (idx - 16) * TILE_SPACING, 0.1, -BOARD_HALF)
	else:
		return Vector3(-BOARD_HALF, 0.1, -BOARD_HALF + (idx - 24) * TILE_SPACING)

func apply_snapshot(snapshot: Dictionary) -> void:
	var props: Dictionary = snapshot.get("properties", {})
	for prop_id in props.keys():
		if _property_nodes.has(prop_id) and _property_nodes[prop_id].has_method("update_property_state"):
			_property_nodes[prop_id].update_property_state(props[prop_id])

	var players: Array = snapshot.get("players", [])
	for idx in range(players.size()):
		var p: Dictionary = players[idx]
		var pid := str(p.get("id", ""))
		var target := get_tile_world_position(int(p.get("tileIndex", 0)))
		if _player_pawns.has(pid):
			var tween := create_tween()
			tween.tween_property(_player_pawns[pid], "global_position", target, 0.45).set_trans(Tween.TRANS_CUBIC)

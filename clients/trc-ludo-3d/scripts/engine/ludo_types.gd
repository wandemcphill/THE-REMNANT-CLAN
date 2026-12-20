class_name LudoTypes
extends RefCounted
## Core enums, data structures, and configurable ruleset definitions for TRC Ludo 3D.
## Strictly independent of any 3D rendering or UI nodes.

enum PlayerColor {
	RED = 0,
	GREEN = 1,
	YELLOW = 2,
	BLUE = 3,
}

enum RulesetId {
	CLASSIC = 0,
	NAIJA = 1,
}

enum Difficulty {
	EASY = 0,
	NORMAL = 1,
	HARD = 2,
}

enum TurnPhase {
	WAITING_ROLL = 0,
	SELECT_MOVE = 1,
	GAME_OVER = 2,
}

const COLOR_NAMES: Dictionary = {
	PlayerColor.RED: "Red",
	PlayerColor.GREEN: "Green",
	PlayerColor.YELLOW: "Yellow",
	PlayerColor.BLUE: "Blue",
}

const RULESET_NAMES: Dictionary = {
	RulesetId.CLASSIC: "Classic Ludo (1 Die)",
	RulesetId.NAIJA: "Naija Ludo (2 Dice)",
}

const RULESET_VERSIONS: Dictionary = {
	RulesetId.CLASSIC: "classic-1.0",
	RulesetId.NAIJA: "naija-1.0",
}

const DIFFICULTY_NAMES: Dictionary = {
	Difficulty.EASY: "Easy",
	Difficulty.NORMAL: "Normal",
	Difficulty.HARD: "Hard",
}

const TOKENS_PER_PLAYER: int = 4
const OUTER_TRACK_LENGTH: int = 52
const HOME_LANE_START_PROGRESS: int = 51
const HOME_FINISH_PROGRESS: int = 56
const BASE_PROGRESS: int = -1


class RulesetConfig extends RefCounted:
	var ruleset_id: int = RulesetId.CLASSIC
	var version: String = "classic-1.0"
	var display_name: String = "Classic Ludo (1 Die)"
	var dice_count: int = 1
	var release_values: Array[int] = [6]
	var extra_roll_on_six: bool = true
	var extra_roll_on_double_six: bool = false
	var three_sixes_penalty: bool = true
	var safe_squares: Array[int] = [0, 8, 13, 21, 26, 34, 39, 47]
	var enable_blocks: bool = true
	var capture_sends_capturer_home: bool = false
	var extra_roll_on_capture: bool = false
	var exact_home_finish: bool = true
	var capture_on_start_entry: bool = false
	## Naija: both dice must be used whenever any legal sequence uses them (mirrors the server engine).
	var must_use_all_dice: bool = false

	static func create_classic() -> RulesetConfig:
		var cfg := RulesetConfig.new()
		cfg.ruleset_id = RulesetId.CLASSIC
		cfg.version = RULESET_VERSIONS[RulesetId.CLASSIC]
		cfg.display_name = RULESET_NAMES[RulesetId.CLASSIC]
		cfg.dice_count = 1
		cfg.release_values = [6]
		cfg.extra_roll_on_six = true
		cfg.extra_roll_on_double_six = false
		cfg.three_sixes_penalty = true
		cfg.safe_squares = [0, 8, 13, 21, 26, 34, 39, 47]
		cfg.enable_blocks = true
		cfg.capture_sends_capturer_home = false
		cfg.extra_roll_on_capture = false
		cfg.exact_home_finish = true
		cfg.capture_on_start_entry = false
		cfg.must_use_all_dice = false
		return cfg

	static func create_naija() -> RulesetConfig:
		var cfg := RulesetConfig.new()
		cfg.ruleset_id = RulesetId.NAIJA
		cfg.version = RULESET_VERSIONS[RulesetId.NAIJA]
		cfg.display_name = RULESET_NAMES[RulesetId.NAIJA]
		cfg.dice_count = 2
		cfg.release_values = [6]
		cfg.extra_roll_on_six = false
		cfg.extra_roll_on_double_six = true
		cfg.three_sixes_penalty = false
		cfg.safe_squares = []
		cfg.enable_blocks = false
		cfg.capture_sends_capturer_home = true
		cfg.extra_roll_on_capture = false
		cfg.exact_home_finish = true
		cfg.capture_on_start_entry = true
		cfg.must_use_all_dice = true
		return cfg

	static func from_id(id: int) -> RulesetConfig:
		if id == RulesetId.NAIJA:
			return create_naija()
		return create_classic()

	func is_safe_square(outer_index: int) -> bool:
		return safe_squares.has(outer_index)

	func to_dict() -> Dictionary:
		return {
			"ruleset_id": ruleset_id,
			"version": version,
			"display_name": display_name,
			"dice_count": dice_count,
			"release_values": release_values.duplicate(),
			"extra_roll_on_six": extra_roll_on_six,
			"extra_roll_on_double_six": extra_roll_on_double_six,
			"three_sixes_penalty": three_sixes_penalty,
			"safe_squares": safe_squares.duplicate(),
			"enable_blocks": enable_blocks,
			"capture_sends_capturer_home": capture_sends_capturer_home,
			"extra_roll_on_capture": extra_roll_on_capture,
			"exact_home_finish": exact_home_finish,
			"capture_on_start_entry": capture_on_start_entry,
			"must_use_all_dice": must_use_all_dice,
		}


class PlayerConfig extends RefCounted:
	var color: int = PlayerColor.RED
	var name: String = "Player"
	var is_ai: bool = false
	var ai_difficulty: int = Difficulty.NORMAL
	var avatar_index: int = 0
	var profile_photo_url: String = ""

	func _init(p_color: int = 0, p_name: String = "Player", p_is_ai: bool = false, p_diff: int = Difficulty.NORMAL, p_avatar: int = 0, p_profile_photo_url: String = "") -> void:
		color = p_color
		name = p_name
		is_ai = p_is_ai
		ai_difficulty = p_diff
		avatar_index = p_avatar
		profile_photo_url = p_profile_photo_url

	func to_dict() -> Dictionary:
		return {
			"color": color,
			"name": name,
			"is_ai": is_ai,
			"ai_difficulty": ai_difficulty,
			"avatar_index": avatar_index,
		}


class TokenState extends RefCounted:
	var color: int = PlayerColor.RED
	var token_index: int = 0
	var progress: int = BASE_PROGRESS # -1 = base, 0..50 = outer track, 51..55 = home lane, 56 = home

	func _init(p_color: int = 0, p_index: int = 0, p_progress: int = BASE_PROGRESS) -> void:
		color = p_color
		token_index = p_index
		progress = p_progress

	func is_in_base() -> bool:
		return progress == BASE_PROGRESS

	func is_on_outer_track() -> bool:
		return progress >= 0 and progress < HOME_LANE_START_PROGRESS

	func is_in_home_lane() -> bool:
		return progress >= HOME_LANE_START_PROGRESS and progress < HOME_FINISH_PROGRESS

	func is_finished() -> bool:
		return progress == HOME_FINISH_PROGRESS

	func duplicate_state() -> TokenState:
		return TokenState.new(color, token_index, progress)

	func to_dict() -> Dictionary:
		return {
			"color": color,
			"token_index": token_index,
			"progress": progress,
		}


class LegalMove extends RefCounted:
	var color: int = PlayerColor.RED
	var token_index: int = 0
	var die_index: int = 0
	var die_value: int = 1
	var from_progress: int = BASE_PROGRESS
	var to_progress: int = 0
	var is_release: bool = false
	var is_finish: bool = false
	var would_capture: bool = false
	var captured_targets: Array[Dictionary] = [] # [{color, token_index}]

	func to_dict() -> Dictionary:
		return {
			"color": color,
			"token_index": token_index,
			"die_index": die_index,
			"die_value": die_value,
			"from_progress": from_progress,
			"to_progress": to_progress,
			"is_release": is_release,
			"is_finish": is_finish,
			"would_capture": would_capture,
			"captured_targets": captured_targets.duplicate(true),
		}


static func get_colors_for_player_count(count: int, human_color: int = PlayerColor.RED) -> Array[int]:
	match count:
		2:
			# Opposite board positions
			var opp: int = (human_color + 2) % 4
			return [human_color, opp]
		3:
			# Three players clockwise starting from human_color, leaving one unoccupied
			return [human_color, (human_color + 1) % 4, (human_color + 2) % 4]
		_:
			return [
				human_color,
				(human_color + 1) % 4,
				(human_color + 2) % 4,
				(human_color + 3) % 4,
			]

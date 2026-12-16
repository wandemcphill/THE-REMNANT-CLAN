extends Node
## Global state & persistence autoload for TRC Ludo 3D.
## Uses PillowfortStorage to persist player statistics, theme ownership,
## avatar choice, audio settings, and animation speed across reloads.

signal settings_changed
signal theme_changed(theme_id: String)

const STORAGE_KEY := "trc_ludo_profile_v1"

var player_name: String = "Player 1"
var selected_avatar: int = 0 # 0 = avatar_1.png, 1 = avatar_2.png
var selected_theme_id: String = "classic"
var owned_themes: Array[String] = ["classic", "wooden", "marble", "african_heritage"]
var sound_enabled: bool = true
var anim_speed_index: int = 1 # 0 = Normal (1.0x), 1 = Fast (1.4x), 2 = Turbo (2.2x)
var anim_speed_multipliers: Array[float] = [1.0, 1.45, 2.2]

# Persistent statistics
var stats: Dictionary = {
	"games_played": 0,
	"wins": 0,
	"losses": 0,
	"classic_played": 0,
	"naija_played": 0,
	"recent_matches": [], # Array of dicts (up to 15)
}

# Active match configuration passed from MainMenu -> LudoMatch scene
var pending_match_config: Dictionary = {
	"mode": "computer", # "quick", "computer", "private", "tournament"
	"ruleset_id": LudoTypes.RulesetId.NAIJA,
	"player_count": 4,
	"human_color": LudoTypes.PlayerColor.RED,
	"ai_difficulty": LudoTypes.Difficulty.NORMAL,
	"all_human_local": false,
	"custom_names": [],
	"tournament_match_id": "",
}

# Active tournament instance (persists in memory while navigating menu <-> match)
var active_tournament: LudoTournament = null
var _loaded: bool = false


func _ready() -> void:
	_load_profile()


func get_anim_speed() -> float:
	return anim_speed_multipliers[clampi(anim_speed_index, 0, anim_speed_multipliers.size() - 1)]


func get_anim_speed_label() -> String:
	match anim_speed_index:
		0: return "1.0x"
		1: return "1.5x"
		_: return "2.2x"


func cycle_anim_speed() -> void:
	anim_speed_index = (anim_speed_index + 1) % anim_speed_multipliers.size()
	settings_changed.emit()
	save_profile()


func set_sound_enabled(enabled: bool) -> void:
	sound_enabled = enabled
	AudioManager.set_muted(not enabled)
	settings_changed.emit()
	save_profile()


func select_theme(theme_id: String) -> void:
	if not owned_themes.has(theme_id):
		return
	selected_theme_id = theme_id
	theme_changed.emit(theme_id)
	save_profile()


func demo_unlock_theme(theme_id: String) -> void:
	if not owned_themes.has(theme_id):
		owned_themes.append(theme_id)
	selected_theme_id = theme_id
	theme_changed.emit(theme_id)
	save_profile()


func is_theme_owned(theme_id: String) -> bool:
	return owned_themes.has(theme_id)


func get_avatar_texture(idx: int) -> Texture2D:
	var path: String = "res://assets/avatars/avatar_1.png" if (idx % 2 == 0) else "res://assets/avatars/avatar_2.png"
	if ResourceLoader.exists(path):
		return load(path) as Texture2D
	return null


func record_match_result(ruleset_id: int, ruleset_version: String, player_count: int, human_won: bool, winner_name: String, mode_label: String) -> void:
	stats["games_played"] = int(stats.get("games_played", 0)) + 1
	if human_won:
		stats["wins"] = int(stats.get("wins", 0)) + 1
	else:
		stats["losses"] = int(stats.get("losses", 0)) + 1

	if ruleset_id == LudoTypes.RulesetId.CLASSIC:
		stats["classic_played"] = int(stats.get("classic_played", 0)) + 1
	else:
		stats["naija_played"] = int(stats.get("naija_played", 0)) + 1

	var recent: Array = stats.get("recent_matches", [])
	recent.push_front({
		"ruleset": LudoTypes.RULESET_NAMES.get(ruleset_id, "Classic Ludo"),
		"version": ruleset_version,
		"players": player_count,
		"result": "Win" if human_won else "Loss",
		"winner": winner_name,
		"mode": mode_label,
	})
	if recent.size() > 15:
		recent.resize(15)
	stats["recent_matches"] = recent
	save_profile()


func get_win_percentage() -> float:
	var gp: int = int(stats.get("games_played", 0))
	if gp <= 0:
		return 0.0
	return (float(int(stats.get("wins", 0))) / float(gp)) * 100.0


func get_favourite_ruleset() -> String:
	var c: int = int(stats.get("classic_played", 0))
	var n: int = int(stats.get("naija_played", 0))
	if c == 0 and n == 0:
		return "None yet"
	if n >= c:
		return "Naija Ludo (2 Dice)"
	return "Classic Ludo (1 Die)"


func build_players_from_pending_config() -> Array[LudoTypes.PlayerConfig]:
	var count: int = clampi(int(pending_match_config.get("player_count", 4)), 2, 4)
	var human_color: int = int(pending_match_config.get("human_color", LudoTypes.PlayerColor.RED))
	var diff: int = int(pending_match_config.get("ai_difficulty", LudoTypes.Difficulty.NORMAL))
	var all_human: bool = bool(pending_match_config.get("all_human_local", false))
	var custom_names: Array = pending_match_config.get("custom_names", [])

	var colors: Array[int] = LudoTypes.get_colors_for_player_count(count, human_color)
	var ai_names: Array[String] = ["Chidi (CPU)", "Amaka (CPU)", "Tunde (CPU)", "Zainab (CPU)"]
	var result: Array[LudoTypes.PlayerConfig] = []

	for i in range(colors.size()):
		var col: int = colors[i]
		var is_first: bool = (i == 0)
		var p_is_ai: bool = (not is_first) and (not all_human)
		var p_name: String = ""
		if i < custom_names.size() and str(custom_names[i]).strip_edges() != "":
			p_name = str(custom_names[i])
		elif is_first:
			p_name = player_name
		elif all_human:
			p_name = "Player " + str(i + 1)
		else:
			p_name = ai_names[i % ai_names.size()]

		var av_idx: int = selected_avatar if is_first else ((selected_avatar + i) % 2)
		result.append(LudoTypes.PlayerConfig.new(col, p_name, p_is_ai, diff, av_idx))

	return result


func _load_profile() -> void:
	if _loaded:
		return
	_loaded = true
	if not has_node("/root/PillowfortStorage"):
		return
	var res: Dictionary = await PillowfortStorage.get_value(STORAGE_KEY, null)
	if not res.get("ok", false) or not (res.get("data") is Dictionary):
		return
	var raw: Dictionary = res["data"]
	if raw.has("player_name") and str(raw["player_name"]).strip_edges() != "":
		player_name = str(raw["player_name"])
	if raw.has("selected_avatar"):
		selected_avatar = int(raw["selected_avatar"]) % 2
	if raw.has("owned_themes") and raw["owned_themes"] is Array:
		owned_themes.clear()
		for tid in raw["owned_themes"]:
			owned_themes.append(str(tid))
		for starter in ["classic", "wooden", "marble", "african_heritage"]:
			if not owned_themes.has(starter):
				owned_themes.append(starter)
	if raw.has("selected_theme_id"):
		var tid_sel: String = str(raw["selected_theme_id"])
		if owned_themes.has(tid_sel):
			selected_theme_id = tid_sel
	if raw.has("sound_enabled"):
		sound_enabled = bool(raw["sound_enabled"])
		AudioManager.set_muted(not sound_enabled)
	if raw.has("anim_speed_index"):
		anim_speed_index = clampi(int(raw["anim_speed_index"]), 0, 2)
	if raw.has("stats") and raw["stats"] is Dictionary:
		var rs: Dictionary = raw["stats"]
		stats["games_played"] = int(rs.get("games_played", 0))
		stats["wins"] = int(rs.get("wins", 0))
		stats["losses"] = int(rs.get("losses", 0))
		stats["classic_played"] = int(rs.get("classic_played", 0))
		stats["naija_played"] = int(rs.get("naija_played", 0))
		if rs.get("recent_matches") is Array:
			stats["recent_matches"] = rs["recent_matches"].duplicate(true)
	settings_changed.emit()


func save_profile() -> void:
	if not has_node("/root/PillowfortStorage"):
		return
	var payload: Dictionary = {
		"player_name": player_name,
		"selected_avatar": selected_avatar,
		"selected_theme_id": selected_theme_id,
		"owned_themes": owned_themes.duplicate(),
		"sound_enabled": sound_enabled,
		"anim_speed_index": anim_speed_index,
		"stats": stats.duplicate(true),
	}
	PillowfortStorage.set_value(STORAGE_KEY, payload)

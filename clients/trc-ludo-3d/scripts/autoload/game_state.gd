extends Node
## Global state & persistence autoload for TRC Ludo 3D.
##
## Two worlds meet here:
##  * Offline / standalone: profile, settings and practice statistics are stored on this device (user://).
##  * Hosted by TRC: the web app is the single source of truth for identity, owned themes, loadouts and
##    every online result. The game only ever receives them through the verified host bridge and never
##    grants itself ownership or records an online result.

signal settings_changed
signal theme_changed(theme_id: String)

const STORAGE_PATH := "user://trc_ludo_profile_v2.json"
const MATCH_SCENE := "res://scenes/ludo_match.tscn"

## Free starters. Mirrors is_free_starter in the server catalogue (trc_ludo_themes).
const STARTER_THEMES: Array[String] = ["classic", "wooden", "african_heritage"]

var player_name: String = "Player 1"
var player_profile_photo_url: String = ""
var selected_avatar: int = 0 # 0 = avatar_1.png, 1 = avatar_2.png
var selected_theme_id: String = "classic"
var owned_themes: Array[String] = ["classic", "wooden", "african_heritage"]
var sound_enabled: bool = true
var anim_speed_index: int = 1 # 0 = Slow (0.8x), 1 = Normal (1.0x), 2 = Fast (1.25x)
var anim_speed_multipliers: Array[float] = [0.8, 1.0, 1.25]
## Quality tier chosen by the host ("LOW_MOBILE" / "MEDIUM" / "HIGH"). Standalone picks from the platform.
var quality_tier: String = "MEDIUM"

# Offline practice statistics (never mixed with the server-side online record)
var stats: Dictionary = {
	"games_played": 0,
	"wins": 0,
	"losses": 0,
	"classic_played": 0,
	"naija_played": 0,
	"recent_matches": [], # Array of dicts (up to 15)
}

# Active match configuration passed from the menu / host -> LudoMatch scene
var pending_match_config: Dictionary = {
	"mode": "computer", # "computer" (offline) or "online" (host-driven, server-authoritative)
	"ruleset_id": LudoTypes.RulesetId.NAIJA,
	"player_count": 4,
	"human_color": LudoTypes.PlayerColor.RED,
	"ai_difficulty": LudoTypes.Difficulty.NORMAL,
	"all_human_local": false,
	"custom_names": [],
}

## Last authoritative snapshot payload handed over by the host before the match scene was ready.
var pending_snapshot: Dictionary = {}\n## Local practice state transferred from the 2D renderer when switching to 3D.\nvar pending_practice_snapshot: Dictionary = {}
## Loadouts per seat colour for the current online match: {"0": {"board": "classic", ...}}
var seat_loadouts: Dictionary = {}
## Palettes for themes the server says are in use at this table (covers admin-created themes).
var server_theme_palettes: Dictionary = {}

var _loaded: bool = false


func _ready() -> void:
	_load_profile()
	if OS.has_feature("web"):
		quality_tier = "LOW_MOBILE" if _is_mobile_web() else "MEDIUM"
	TrcBridge.host_init_received.connect(_on_host_init)
	TrcBridge.runtime_settings_changed.connect(_on_runtime_settings)
	TrcBridge.match_snapshot_received.connect(_on_match_snapshot)


func _is_mobile_web() -> bool:
	if not OS.has_feature("web"):
		return false
	return bool(JavaScriptBridge.eval("(('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) && Math.min(screen.width, screen.height) < 900", true))


func get_anim_speed() -> float:
	return anim_speed_multipliers[clampi(anim_speed_index, 0, anim_speed_multipliers.size() - 1)]


func get_anim_speed_label() -> String:
	match anim_speed_index:
		0: return "SLOW 0.8x"
		1: return "NORMAL 1.0x"
		_: return "FAST 1.25x"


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


func is_theme_owned(theme_id: String) -> bool:
	return owned_themes.has(theme_id)


func get_avatar_texture(idx: int) -> Texture2D:
	var path: String = "res://assets/avatars/avatar_1.png" if (idx % 2 == 0) else "res://assets/avatars/avatar_2.png"
	if ResourceLoader.exists(path):
		return load(path) as Texture2D
	return null


## Offline practice result only. Online results are recorded by the server.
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
		var photo_url: String = player_profile_photo_url if is_first and not p_is_ai else ""
		result.append(LudoTypes.PlayerConfig.new(col, p_name, p_is_ai, diff, av_idx, photo_url))

	return result


# ----------------------------- host bridge -----------------------------

func _on_host_init(data: Dictionary) -> void:
	var profile: Variant = data.get("profile", {})
	if typeof(profile) == TYPE_DICTIONARY:
		var nm: String = str(profile.get("displayName", "")).strip_edges()
		if nm != "":
			player_name = nm.substr(0, 24)
		var photo: String = str(profile.get("avatarUrl", "")).strip_edges()
		player_profile_photo_url = photo if photo.begins_with("https://") else ""
	# The server is the only authority on ownership. Starters are always available.
	var owned: Array[String] = STARTER_THEMES.duplicate()
	if typeof(data.get("ownedThemeIds")) == TYPE_ARRAY:
		for tid in data["ownedThemeIds"]:
			var s := str(tid)
			if not owned.has(s):
				owned.append(s)
	owned_themes = owned
	var equipped: Variant = data.get("equipped", {})
	if typeof(equipped) == TYPE_DICTIONARY:
		var board_id: String = str(equipped.get("board", ""))
		if board_id != "" and owned_themes.has(board_id):
			selected_theme_id = board_id
	_merge_palettes(data.get("themes", []))
	theme_changed.emit(selected_theme_id)

	var mode: String = str(data.get("mode", "menu"))
	if mode == "offline" and typeof(data.get("offline")) == TYPE_DICTIONARY:
		var off: Dictionary = data["offline"]
		pending_match_config = {
			"mode": "computer",
			"ruleset_id": LudoTypes.RulesetId.CLASSIC if str(off.get("rulesetId", "naija")) == "classic" else LudoTypes.RulesetId.NAIJA,
			"player_count": clampi(int(off.get("playerCount", 2)), 2, 4),
			"human_color": LudoTypes.PlayerColor.RED,
			"ai_difficulty": int(LudoServerAdapter.DIFFICULTIES.get(str(off.get("difficulty", "normal")), 1)),
			"all_human_local": false,
			"custom_names": [],
		}
		pending_practice_snapshot = {}
		var incoming_state: Variant = off.get("initialState", null)
		if typeof(incoming_state) == TYPE_DICTIONARY:
			var browser_players: Array = []
			for player in incoming_state.get("players", []):
				if typeof(player) == TYPE_DICTIONARY:
					browser_players.append({
						"color": int(player.get("color", 0)),
						"displayName": str(player.get("name", "Player")),
						"profilePhotoUrl": "",
					"connected": true,
					"forfeited": false,
					"isAi": bool(player.get("isAi", false)),
				})
			pending_practice_snapshot = {
				"state": incoming_state.duplicate(true),
				"players": browser_players,
				"matchId": str(incoming_state.get("matchId", "trc-ludo-practice")),
			}
		_go_to_match()
	elif mode == "online":
		pending_match_config = {"mode": "online"}
		_go_to_match()


func _on_match_snapshot(data: Dictionary) -> void:
	# Cache the latest payload so a match scene that is still loading never misses its first snapshot.
	pending_snapshot = data
	_merge_palettes(data.get("themes", []))
	if typeof(data.get("seatThemes")) == TYPE_DICTIONARY:
		seat_loadouts = data["seatThemes"]
	if str(pending_match_config.get("mode", "")) != "online":
		pending_match_config = {"mode": "online"}
	var scene := get_tree().current_scene
	if scene == null or scene.scene_file_path != MATCH_SCENE:
		_go_to_match()


func _on_runtime_settings(settings: Dictionary) -> void:
	if settings.has("muted"):
		sound_enabled = not bool(settings["muted"])
		AudioManager.set_muted(not sound_enabled)
	if settings.has("qualityTier"):
		var tier := str(settings["qualityTier"])
		if ["LOW_MOBILE", "MEDIUM", "HIGH"].has(tier):
			quality_tier = tier
	settings_changed.emit()


func _merge_palettes(themes: Variant) -> void:
	if typeof(themes) != TYPE_ARRAY:
		return
	for t in themes:
		if typeof(t) == TYPE_DICTIONARY and t.has("id") and typeof(t.get("palette")) == TYPE_DICTIONARY:
			server_theme_palettes[str(t["id"])] = t["palette"]


func _go_to_match() -> void:
	call_deferred("_deferred_go_to_match")


func _deferred_go_to_match() -> void:
	get_tree().paused = false
	get_tree().change_scene_to_file(MATCH_SCENE)


# ----------------------------- persistence (device only) -----------------------------

func _load_profile() -> void:
	if _loaded:
		return
	_loaded = true
	if not FileAccess.file_exists(STORAGE_PATH):
		return
	var raw_text: String = FileAccess.get_file_as_string(STORAGE_PATH)
	var parsed: Variant = JSON.parse_string(raw_text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var raw: Dictionary = parsed
	if raw.has("player_name") and str(raw["player_name"]).strip_edges() != "":
		player_name = str(raw["player_name"])
	if raw.has("selected_avatar"):
		selected_avatar = int(raw["selected_avatar"]) % 2
	# Ownership is never read back from disk: a tampered file must not unlock paid themes.
	if raw.has("selected_theme_id") and STARTER_THEMES.has(str(raw["selected_theme_id"])):
		selected_theme_id = str(raw["selected_theme_id"])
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
	var payload: Dictionary = {
		"player_name": player_name,
		"selected_avatar": selected_avatar,
		"selected_theme_id": selected_theme_id if STARTER_THEMES.has(selected_theme_id) else "classic",
		"sound_enabled": sound_enabled,
		"anim_speed_index": anim_speed_index,
		"stats": stats.duplicate(true),
	}
	var f := FileAccess.open(STORAGE_PATH, FileAccess.WRITE)
	if f == null:
		return
	f.store_string(JSON.stringify(payload))
	f.close()

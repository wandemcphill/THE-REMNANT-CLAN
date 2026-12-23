class_name LudoServerAdapter
extends RefCounted
## Translates the authoritative server snapshot / event JSON (camelCase, numbers as floats after
## JSON.parse) into the GDScript engine mirror and snake_case events used by the 3D controller.
## Pure functions: unit-tested headless in tests/test_server_adapter.gd.

const PHASES := {"waiting_roll": 0, "select_move": 1, "game_over": 2}
const DIFFICULTIES := {"easy": 0, "normal": 1, "hard": 2}


static func camel_to_snake(key: String) -> String:
	var out := ""
	for i in range(key.length()):
		var ch := key[i]
		if ch != ch.to_lower():
			if i > 0:
				out += "_"
			out += ch.to_lower()
		else:
			out += ch
	return out


## Recursively converts dictionary keys to snake_case and whole-number floats to ints.
static func normalise(value: Variant) -> Variant:
	if typeof(value) == TYPE_DICTIONARY:
		var out := {}
		for k in value.keys():
			out[camel_to_snake(str(k))] = normalise(value[k])
		return out
	if typeof(value) == TYPE_ARRAY:
		var arr: Array = []
		for item in value:
			arr.append(normalise(item))
		return arr
	if typeof(value) == TYPE_FLOAT and is_equal_approx(value, round(value)):
		return int(round(value))
	return value


static func convert_events(events: Array) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for ev in events:
		if typeof(ev) == TYPE_DICTIONARY:
			out.append(normalise(ev))
	return out


static func _ints(arr: Variant) -> Array[int]:
	var out: Array[int] = []
	if typeof(arr) == TYPE_ARRAY:
		for v in arr:
			out.append(int(v))
	return out


static func ruleset_from_server(d: Dictionary) -> LudoTypes.RulesetConfig:
	var rid: int = LudoTypes.RulesetId.NAIJA if str(d.get("rulesetId", "classic")) == "naija" else LudoTypes.RulesetId.CLASSIC
	var cfg: LudoTypes.RulesetConfig = LudoTypes.RulesetConfig.from_id(rid)
	cfg.version = str(d.get("version", cfg.version))
	cfg.display_name = str(d.get("displayName", cfg.display_name))
	cfg.dice_count = int(d.get("diceCount", cfg.dice_count))
	cfg.release_values = _ints(d.get("releaseValues", cfg.release_values))
	cfg.extra_roll_on_six = bool(d.get("extraRollOnSix", cfg.extra_roll_on_six))
	cfg.extra_roll_on_double_six = bool(d.get("extraRollOnDoubleSix", cfg.extra_roll_on_double_six))
	cfg.three_sixes_penalty = bool(d.get("threeSixesPenalty", cfg.three_sixes_penalty))
	cfg.safe_squares = _ints(d.get("safeSquares", cfg.safe_squares))
	cfg.enable_blocks = bool(d.get("enableBlocks", cfg.enable_blocks))
	cfg.capture_sends_capturer_home = bool(d.get("captureSendsCapturerHome", cfg.capture_sends_capturer_home))
	cfg.extra_roll_on_capture = bool(d.get("extraRollOnCapture", cfg.extra_roll_on_capture))
	cfg.exact_home_finish = bool(d.get("exactHomeFinish", cfg.exact_home_finish))
	cfg.capture_on_start_entry = bool(d.get("captureOnStartEntry", cfg.capture_on_start_entry))
	cfg.must_use_all_dice = bool(d.get("mustUseAllDice", cfg.must_use_all_dice))
	return cfg


## Loads `snapshot.state` into the engine mirror. Returns false when the payload is unusable.
## Display names come from the seat list (snapshot.players), which the host has already stripped of user ids.
static func load_snapshot(engine: LudoEngine, snap: Dictionary) -> bool:
	var st: Variant = snap.get("state", null)
	if typeof(st) != TYPE_DICTIONARY:
		return false
	var state: Dictionary = st
	if typeof(state.get("players")) != TYPE_ARRAY or typeof(state.get("tokens")) != TYPE_DICTIONARY:
		return false

	var seat_names := {}
	var seat_photos := {}
	var seat_connected := {}
	if typeof(snap.get("players")) == TYPE_ARRAY:
		for sp in snap["players"]:
			if typeof(sp) == TYPE_DICTIONARY:
				seat_names[int(sp.get("color", -1))] = str(sp.get("displayName", ""))
				seat_photos[int(sp.get("color", -1))] = str(sp.get("profilePhotoUrl", ""))
				seat_connected[int(sp.get("color", -1))] = bool(sp.get("connected", true))

	engine.match_id = str(state.get("matchId", snap.get("matchId", "")))
	engine.ruleset = ruleset_from_server(_ruleset_dict(state, snap))

	var plist: Array[LudoTypes.PlayerConfig] = []
	var idx: int = 0
	for p in state["players"]:
		var color: int = int(p.get("color", 0))
		var nm: String = str(seat_names.get(color, p.get("name", "Player")))
		if nm.strip_edges() == "":
			nm = "Player"
		var cfg := LudoTypes.PlayerConfig.new(
			color,
			nm,
			bool(p.get("isAi", false)),
			int(DIFFICULTIES.get(str(p.get("aiDifficulty", "normal")), 1)),
			idx % 2,
			str(seat_photos.get(color, ""))
		)
		plist.append(cfg)
		idx += 1
	engine.players = plist

	engine.tokens.clear()
	for key in state["tokens"].keys():
		var color_i: int = int(key)
		var arr: Array[LudoTypes.TokenState] = []
		var progs: Array = state["tokens"][key]
		for i in range(progs.size()):
			arr.append(LudoTypes.TokenState.new(color_i, i, int(progs[i])))
		engine.tokens[color_i] = arr

	engine.current_player_idx = clampi(int(state.get("currentPlayerIdx", 0)), 0, maxi(0, plist.size() - 1))
	engine.phase = int(PHASES.get(str(state.get("phase", "waiting_roll")), 0))
	engine.rolled_dice = _ints(state.get("rolledDice", []))
	engine.remaining_dice = _ints(state.get("remainingDice", []))
	engine.consecutive_sixes = int(state.get("consecutiveSixes", 0))
	engine.pending_extra_roll = bool(state.get("pendingExtraRoll", false))
	var win: Variant = state.get("winnerColor", null)
	engine.winner_color = -1 if win == null else int(win)
	engine.turn_number = int(state.get("turnNumber", 1))
	engine.forfeited = _ints(state.get("forfeited", []))
	engine.finish_order = _ints(state.get("finishOrder", []))
	engine.action_seq = int(state.get("actionSeq", 0))
	return true


static func snake_to_camel(key: String) -> String:
	var parts := key.split("_", false)
	if parts.is_empty():
		return key
	var out := parts[0]
	for i in range(1, parts.size()):
		out += parts[i].capitalize()
	return out


static func to_web(value: Variant) -> Variant:
	if typeof(value) == TYPE_DICTIONARY:
		var out := {}
		for k in value.keys():
			out[snake_to_camel(str(k))] = to_web(value[k])
		return out
	if typeof(value) == TYPE_ARRAY:
		var arr: Array = []
		for item in value:
			arr.append(to_web(item))
		return arr
	if typeof(value) == TYPE_FLOAT and is_equal_approx(value, round(value)):
		return int(round(value))
	return value


## Canonical camelCase LudoState consumed by the React 2D engine. No profile or account identifiers are included.
static func practice_state_for_web(engine: LudoEngine) -> Dictionary:
	var raw := engine.get_state_dict()
	var state: Dictionary = to_web(raw)
	var tokens: Dictionary = {}
	var raw_tokens: Dictionary = raw.get("tokens", {})
	for color in raw_tokens.keys():
		var progress: Array = []
		for token in raw_tokens[color]:
			if typeof(token) == TYPE_DICTIONARY:
				progress.append(int(token.get("progress", -1)))
			else:
				progress.append(int(token))
		tokens[str(color)] = progress
	state["tokens"] = tokens
	var phases: Array[String] = ["waiting_roll", "select_move", "game_over"]
	state["phase"] = phases[clampi(int(raw.get("phase", 0)), 0, 2)]
	var winner := int(raw.get("winner_color", -1))
	state["winnerColor"] = null if winner < 0 else winner
	var ruleset: Dictionary = to_web(engine.ruleset.to_dict())
	ruleset["rulesetId"] = "naija" if engine.ruleset.ruleset_id == LudoTypes.RulesetId.NAIJA else "classic"
	state["ruleset"] = ruleset
	var difficulty_names: Array[String] = ["easy", "normal", "hard"]
	var players: Array = []
	for player in engine.players:
		players.append({
			"color": player.color,
			"name": player.name,
			"userId": null,
			"isAi": player.is_ai,
			"aiDifficulty": difficulty_names[clampi(player.ai_difficulty, 0, 2)],
		})
	state["players"] = players
	return state


static func _ruleset_dict(state: Dictionary, snap: Dictionary) -> Dictionary:
	var d: Dictionary = {}
	if typeof(state.get("ruleset")) == TYPE_DICTIONARY:
		d = state["ruleset"].duplicate()
	if not d.has("rulesetId"):
		d["rulesetId"] = str(snap.get("rulesetId", "classic"))
	return d


## Seat metadata (connected / forfeited flags) keyed by colour, for the HUD.
static func seat_flags(snap: Dictionary) -> Dictionary:
	var out := {}
	if typeof(snap.get("players")) == TYPE_ARRAY:
		for sp in snap["players"]:
			if typeof(sp) == TYPE_DICTIONARY:
				out[int(sp.get("color", -1))] = {
					"connected": bool(sp.get("connected", true)),
					"forfeited": bool(sp.get("forfeited", false)),
					"is_ai": bool(sp.get("isAi", false)),
				}
	return out

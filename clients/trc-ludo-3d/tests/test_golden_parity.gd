extends Node
## Replays tests/golden/engine_vectors.json (generated from the server TypeScript engine by
## src/lib/games/ludo/golden-vectors.test.ts) in GDScript and compares a fingerprint hash plus the
## legal-move count after EVERY step. Any rules drift between the two engines fails here.

const VECTORS_PATH := "res://tests/golden/engine_vectors.json"

var _passed: int = 0
var _failed: int = 0


func _assert(cond: bool, label: String) -> void:
	if cond:
		_passed += 1
	else:
		_failed += 1
		push_error("FAIL: " + label)
		print("FAIL: " + label)


func run_all() -> int:
	print("=== GOLDEN PARITY (TS server engine vs GDScript) ===")
	var text: String = FileAccess.get_file_as_string(VECTORS_PATH)
	_assert(text != "", "golden vectors file is present")
	var parsed: Variant = JSON.parse_string(text)
	_assert(typeof(parsed) == TYPE_DICTIONARY and parsed.has("vectors"), "golden vectors parse")
	if typeof(parsed) != TYPE_DICTIONARY:
		return _failed
	var total_steps: int = 0
	for v in parsed["vectors"]:
		total_steps += _replay(v)
	_assert(total_steps > 2000, "replayed more than 2000 steps (%d)" % total_steps)
	print("=== PARITY: %d checks passed, %d failed over %d steps ===" % [_passed, _failed, total_steps])
	return _failed


func _replay(v: Dictionary) -> int:
	var ruleset: LudoTypes.RulesetConfig = LudoTypes.RulesetConfig.create_naija() if str(v["ruleset"]) == "naija" else LudoTypes.RulesetConfig.create_classic()
	var count: int = int(v["players"])
	var cols: Array[int] = LudoTypes.get_colors_for_player_count(count, LudoTypes.PlayerColor.RED)
	var players: Array[LudoTypes.PlayerConfig] = []
	for i in range(cols.size()):
		players.append(LudoTypes.PlayerConfig.new(cols[i], "P" + str(i + 1), false))
	var eng := LudoEngine.new()
	eng.setup_match(players, ruleset, int(v["start"]), "golden")

	var name: String = str(v["name"])
	_assert(_h(eng.fingerprint()) == str(v["init"]), "%s: initial state" % name)
	var idx: int = 0
	for s in v["steps"]:
		var op: String = str(s["op"])
		var ok: bool = true
		match op:
			"roll":
				var dice: Array[int] = []
				for d in s["d"]:
					dice.append(int(d))
				ok = bool(eng.roll_dice(dice).get("ok", false))
			"move":
				ok = bool(eng.apply_move(int(s["t"]), int(s["i"])).get("ok", false))
			"forfeit":
				ok = bool(eng.forfeit_seat(int(s["c"]), "resigned").get("ok", false))
			_:
				ok = false
		var got: String = _h(eng.fingerprint())
		var legal: int = eng.get_legal_moves().size()
		var good: bool = ok and got == str(s["h"]) and legal == int(s["l"])
		_assert(good, "%s step %d (%s): ok=%s hash %s vs %s legal %d vs %d" % [name, idx, op, str(ok), got, str(s["h"]), legal, int(s["l"])])
		if not good:
			print("  fingerprint: ", eng.fingerprint())
			return idx # stop this vector at the first divergence, the rest would be noise
		idx += 1
	return idx


func _h(text: String) -> String:
	return text.sha1_text().substr(0, 12)

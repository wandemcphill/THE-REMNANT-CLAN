extends Node
## Comprehensive automated test suite for TRC Ludo 3D pure rules engine, AI, and tournaments.
## Run via staged headless Godot autoload to verify 100% rules compliance.

var _passed: int = 0
var _failed: int = 0


func _ready() -> void:
	call_deferred("_run_all")


func _assert(cond: bool, label: String) -> void:
	if cond:
		_passed += 1
	else:
		_failed += 1
		push_error("FAIL: " + label)
		print("FAIL: " + label)


func _make_players(count: int) -> Array[LudoTypes.PlayerConfig]:
	var cols: Array[int] = LudoTypes.get_colors_for_player_count(count, LudoTypes.PlayerColor.RED)
	var arr: Array[LudoTypes.PlayerConfig] = []
	for i in range(cols.size()):
		arr.append(LudoTypes.PlayerConfig.new(cols[i], "P" + str(i + 1), false))
	return arr


func _run_all() -> void:
	print("=== TRC LUDO 3D AUTOMATED TEST SUITE ===")
	_test_classic_release_and_no_release()
	_test_classic_safe_squares_and_capture()
	_test_classic_blocks()
	_test_classic_three_consecutive_sixes()
	_test_classic_exact_home_and_overshoot()
	_test_naija_release_and_split_moves()
	_test_naija_sequential_and_intermediate_capture()
	_test_naija_capture_sends_capturer_home()
	_test_naija_start_square_entry_capture()
	_test_naija_double_six_extra_rolls()
	_test_naija_exact_home_and_forfeit()
	_test_player_configurations_and_rotations()
	_test_game_victory()
	_test_ai_move_legality_all_difficulties()
	_test_tournament_brackets()

	print("=== RESULTS: %d passed, %d failed ===" % [_passed, _failed])
	get_tree().quit(0 if _failed == 0 else 1)


func _test_classic_release_and_no_release() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_classic(), 0)

	# Roll 4 with all tokens in base -> no legal moves, turn advances
	var r1: Dictionary = eng.roll_dice([4])
	_assert(r1["ok"] and r1["legal_moves"].is_empty(), "Classic: cannot release token without 6")
	_assert(eng.current_player_idx == 1, "Classic: turn advances when no legal moves")

	# Player 2 rolls 6 -> can release any of 4 tokens, and earns extra roll
	var r2: Dictionary = eng.roll_dice([6])
	_assert(r2["legal_moves"].size() == 4, "Classic: rolling 6 allows releasing all 4 base tokens")
	var m_illegal: Dictionary = eng.apply_move(99, 0)
	_assert(not m_illegal["ok"], "Classic: illegal token index rejected")

	var m_ok: Dictionary = eng.apply_move(0, 0)
	_assert(m_ok["ok"], "Classic: legal release succeeds")
	var p2_col: int = eng.players[1].color
	_assert(eng.tokens[p2_col][0].progress == 0, "Classic: released token moves to progress 0")
	_assert(eng.current_player_idx == 1 and eng.phase == LudoTypes.TurnPhase.WAITING_ROLL, "Classic: rolling 6 grants extra roll")


func _test_classic_safe_squares_and_capture() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_classic(), 0)
	# Red (start 0) vs Yellow (start 26)
	# Place Yellow token 0 on outer index 8 (a Classic safe star square): Yellow progress = (8 - 26 + 52) % 52 = 34
	eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress = 34
	# Place Red token 0 on outer index 5 (progress 5) and roll 3 -> lands on outer index 8 (SAFE)
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 5
	eng.roll_dice([3])
	eng.apply_move(0, 0)
	_assert(eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress == 34, "Classic: safe square protects opponent from capture")

	# Now place Yellow token 0 on outer index 9 (UNSAFE): progress 35
	eng.current_player_idx = 0
	eng.phase = LudoTypes.TurnPhase.WAITING_ROLL
	eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress = 35
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 6
	eng.roll_dice([3]) # 6 + 3 = 9 (outer index 9)
	eng.apply_move(0, 0)
	_assert(eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress == LudoTypes.BASE_PROGRESS, "Classic: unprotected opponent captured and sent to base")
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][0].progress == 9, "Classic: capturing token remains on square")


func _test_classic_blocks() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_classic(), 0)
	# Place 2 Yellow tokens on outer index 10 (Yellow progress = 36) forming a block
	eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress = 36
	eng.tokens[LudoTypes.PlayerColor.YELLOW][1].progress = 36
	# Red token at progress 8 -> rolling 4 (to 12) must be blocked because it passes outer index 10!
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 8
	var res: Dictionary = eng.roll_dice([4])
	_assert(res["legal_moves"].is_empty(), "Classic: 2-token opponent block prevents passing over")


func _test_classic_three_consecutive_sixes() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_classic(), 0)
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 1

	eng.roll_dice([6])
	eng.apply_move(0, 0)
	_assert(eng.current_player_idx == 0 and eng.consecutive_sixes == 1, "Classic: 1st six grants extra roll")

	eng.roll_dice([6])
	eng.apply_move(0, 0)
	_assert(eng.current_player_idx == 0 and eng.consecutive_sixes == 2, "Classic: 2nd six grants extra roll")

	var r3: Dictionary = eng.roll_dice([6])
	var has_penalty: bool = false
	for ev in r3["events"]:
		if ev["type"] == "THREE_SIXES_PENALTY":
			has_penalty = true
	_assert(has_penalty and eng.current_player_idx == 1, "Classic: 3 consecutive sixes trigger penalty and end turn")


func _test_classic_exact_home_and_overshoot() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_classic(), 0)
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 53 # Needs exact 3 to reach 56

	var r_over: Dictionary = eng.roll_dice([5])
	_assert(r_over["legal_moves"].is_empty(), "Classic: overshooting home (53+5 > 56) is illegal")

	eng.current_player_idx = 0
	eng.phase = LudoTypes.TurnPhase.WAITING_ROLL
	eng.roll_dice([3])
	eng.apply_move(0, 0)
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][0].is_finished(), "Classic: exact count (53+3 == 56) finishes token")


func _test_naija_release_and_split_moves() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_naija(), 0)

	# All in base, roll [3, 5] -> cannot release
	var r0: Dictionary = eng.roll_dice([3, 5])
	_assert(r0["legal_moves"].is_empty() and eng.current_player_idx == 1, "Naija: cannot release without 6")

	# Player 2 rolls [6, 4] -> release token 0 with 6, then move token 0 by 4!
	eng.roll_dice([6, 4])
	var m1: Dictionary = eng.apply_move(0, 0) # die 6
	_assert(m1["ok"] and eng.remaining_dice.size() == 1 and eng.remaining_dice[0] == 4, "Naija: release with 6 leaves other die (4)")
	var m2: Dictionary = eng.apply_move(0, 0) # die 4 on newly released token
	var p2_col: int = eng.players[1].color
	_assert(m2["ok"] and eng.tokens[p2_col][0].progress == 4, "Naija: second die can advance newly released token")

	# Split movement across two different tokens
	eng.current_player_idx = 0
	eng.phase = LudoTypes.TurnPhase.WAITING_ROLL
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 2
	eng.tokens[LudoTypes.PlayerColor.RED][1].progress = 10
	eng.roll_dice([3, 5])
	eng.apply_move(0, 0) # token 0 + 3 -> 5
	eng.apply_move(1, 0) # token 1 + 5 -> 15
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][0].progress == 5 and eng.tokens[LudoTypes.PlayerColor.RED][1].progress == 15, "Naija: split two dice across separate tokens")


func _test_naija_sequential_and_intermediate_capture() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_naija(), 0)
	# Red token 0 at progress 2, Red token 1 at progress 20
	# Yellow token 0 at outer index 5 (Yellow progress = 31)
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 2
	eng.tokens[LudoTypes.PlayerColor.RED][1].progress = 20
	eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress = 31

	# Red rolls [3, 4]. Using die 3 on token 0 lands on outer index 5 -> INTERMEDIATE CAPTURE!
	eng.roll_dice([3, 4])
	eng.apply_move(0, 0) # die 3 -> lands on 5 -> captures Yellow 0 AND sends Red 0 directly HOME (56)!
	_assert(eng.tokens[LudoTypes.PlayerColor.YELLOW][0].is_in_base(), "Naija: intermediate landing captures opponent")
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][0].is_finished(), "Naija: capturing token goes directly Home on intermediate capture")
	_assert(eng.remaining_dice.size() == 1 and eng.remaining_dice[0] == 4, "Naija: second die remains usable for another token")
	eng.apply_move(1, 0)
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][1].progress == 24, "Naija: second die moves second token cleanly")


func _test_naija_capture_sends_capturer_home() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_naija(), 0)
	# Outer index 8 (would be safe in Classic, NOT safe in Naija!)
	eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress = 34 # outer 8
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 5
	eng.roll_dice([3, 2])
	eng.apply_move(0, 0) # lands on outer 8
	_assert(eng.tokens[LudoTypes.PlayerColor.YELLOW][0].is_in_base(), "Naija: no safe squares on outer track")
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][0].is_finished(), "Naija: capturing token goes directly Home")


func _test_naija_start_square_entry_capture() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_naija(), 0)
	# Yellow sitting on Red's starting square (outer index 0 -> Yellow progress 26)
	eng.tokens[LudoTypes.PlayerColor.YELLOW][0].progress = 26
	eng.roll_dice([6, 2])
	eng.apply_move(0, 0) # Red releases onto occupied starting square 0
	_assert(eng.tokens[LudoTypes.PlayerColor.YELLOW][0].is_in_base(), "Naija: entering on occupied start square captures opponent")
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][0].is_finished(), "Naija: start-entry capturer goes directly Home")


func _test_naija_double_six_extra_rolls() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_naija(), 0)
	# First double six
	eng.roll_dice([6, 6])
	eng.apply_move(0, 0)
	eng.apply_move(1, 0)
	_assert(eng.current_player_idx == 0 and eng.phase == LudoTypes.TurnPhase.WAITING_ROLL, "Naija: double six grants extra roll")
	# Repeated double six (should still grant extra roll, no 3-sixes penalty!)
	eng.roll_dice([6, 6])
	eng.apply_move(0, 0)
	eng.apply_move(1, 0)
	_assert(eng.current_player_idx == 0 and eng.phase == LudoTypes.TurnPhase.WAITING_ROLL, "Naija: repeated double six grants another roll")


func _test_naija_exact_home_and_forfeit() -> void:
	var eng := LudoEngine.new()
	eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.create_naija(), 0)
	eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 54 # Needs exact 2
	eng.roll_dice([2, 5])
	var legal: Array[LudoTypes.LegalMove] = eng.get_legal_moves()
	_assert(legal.size() == 1 and legal[0].die_value == 2, "Naija: overshooting die (5) is illegal, exact die (2) is legal")
	eng.apply_move(0, 0) # uses 2 -> finishes; remaining 5 cannot be used -> forfeited and turn ends
	_assert(eng.tokens[LudoTypes.PlayerColor.RED][0].is_finished(), "Naija: exact die finishes token")
	_assert(eng.current_player_idx == 1, "Naija: unusable remaining die is forfeited and turn advances")


func _test_player_configurations_and_rotations() -> void:
	# 2 players: opposite corners (RED=0, YELLOW=2)
	var p2: Array[LudoTypes.PlayerConfig] = _make_players(2)
	_assert(p2[0].color == LudoTypes.PlayerColor.RED and p2[1].color == LudoTypes.PlayerColor.YELLOW, "2P uses opposite corners")

	# 3 players: RED, GREEN, YELLOW (BLUE unoccupied)
	var p3: Array[LudoTypes.PlayerConfig] = _make_players(3)
	var eng3 := LudoEngine.new()
	eng3.setup_match(p3, LudoTypes.RulesetConfig.create_classic(), 0)
	_assert(not eng3.tokens.has(LudoTypes.PlayerColor.BLUE), "3P leaves 4th colour unoccupied")
	eng3.roll_dice([2]) # P0 -> P1
	_assert(eng3.current_player_idx == 1, "3P rotation 0 -> 1")
	eng3.roll_dice([2]) # P1 -> P2
	_assert(eng3.current_player_idx == 2, "3P rotation 1 -> 2")
	eng3.roll_dice([2]) # P2 -> P0
	_assert(eng3.current_player_idx == 0, "3P rotation 2 -> 0")


func _test_game_victory() -> void:
	for rid in [LudoTypes.RulesetId.CLASSIC, LudoTypes.RulesetId.NAIJA]:
		var eng := LudoEngine.new()
		eng.setup_match(_make_players(2), LudoTypes.RulesetConfig.from_id(rid), 0)
		eng.tokens[LudoTypes.PlayerColor.RED][0].progress = 56
		eng.tokens[LudoTypes.PlayerColor.RED][1].progress = 56
		eng.tokens[LudoTypes.PlayerColor.RED][2].progress = 56
		eng.tokens[LudoTypes.PlayerColor.RED][3].progress = 54
		var roll_arr: Array[int] = [2]
		if rid == LudoTypes.RulesetId.NAIJA:
			roll_arr = [2, 3]
		eng.roll_dice(roll_arr)
		eng.apply_move(3, 0)
		_assert(eng.phase == LudoTypes.TurnPhase.GAME_OVER and eng.winner_color == LudoTypes.PlayerColor.RED, "Victory detected in ruleset " + str(rid))


func _test_ai_move_legality_all_difficulties() -> void:
	for rid in [LudoTypes.RulesetId.CLASSIC, LudoTypes.RulesetId.NAIJA]:
		for diff in [LudoTypes.Difficulty.EASY, LudoTypes.Difficulty.NORMAL, LudoTypes.Difficulty.HARD]:
			var eng := LudoEngine.new()
			var ps: Array[LudoTypes.PlayerConfig] = _make_players(4)
			for p in ps:
				p.is_ai = true
				p.ai_difficulty = diff
			eng.setup_match(ps, LudoTypes.RulesetConfig.from_id(rid), 0)
			var all_ok: bool = true
			for _step in range(180):
				if eng.phase == LudoTypes.TurnPhase.GAME_OVER:
					break
				if eng.phase == LudoTypes.TurnPhase.WAITING_ROLL:
					var rr: Dictionary = eng.roll_dice()
					if not rr["ok"]:
						all_ok = false
						break
				elif eng.phase == LudoTypes.TurnPhase.SELECT_MOVE:
					var mv: LudoTypes.LegalMove = LudoAI.choose_move(eng, diff)
					if mv == null:
						all_ok = false
						break
					var mr: Dictionary = eng.apply_move(mv.token_index, mv.die_index)
					if not mr["ok"]:
						all_ok = false
						break
			_assert(all_ok, "AI legality verified for ruleset=%d diff=%d" % [rid, diff])


func _test_tournament_brackets() -> void:
	for sz in [8, 16, 32]:
		var tour := LudoTournament.new()
		tour.create_tournament(sz, LudoTypes.RulesetId.NAIJA, "You")
		var guard: int = 0
		while tour.champion == "" and guard < 10:
			tour.simulate_remaining_in_current_round(false)
			guard += 1
		_assert(tour.champion != "", "Tournament bracket size %d completes with verified champion" % sz)

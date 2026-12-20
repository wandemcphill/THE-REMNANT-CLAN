extends Node
## Scene smoke tests: the real match scene boots in both modes, and the online mirror obeys snapshots.

var _passed: int = 0
var _failed: int = 0


func _assert(cond: bool, label: String) -> void:
	if cond:
		_passed += 1
	else:
		_failed += 1
		push_error("FAIL: " + label)
		print("FAIL: " + label)


func _frames(n: int) -> void:
	for i in range(n):
		await get_tree().process_frame


func _online_snapshot(seq: int, red_token0: int) -> Dictionary:
	var text := '{"snapshot":{"matchId":"m1","rulesetId":"naija","yourColor":0,"yourTurn":true,"turnDeadlineAtMs":null,"serverTimeMs":1000,"state":{"matchId":"m1","ruleset":{"rulesetId":"naija","version":"naija-1.0","displayName":"Naija Ludo (2 Dice)","diceCount":2,"releaseValues":[6],"extraRollOnSix":false,"extraRollOnDoubleSix":true,"threeSixesPenalty":false,"safeSquares":[],"enableBlocks":false,"captureSendsCapturerHome":true,"extraRollOnCapture":false,"exactHomeFinish":true,"captureOnStartEntry":true,"mustUseAllDice":true},"players":[{"color":0,"name":"Ada","userId":null,"isAi":false,"aiDifficulty":"normal"},{"color":2,"name":"Bot","userId":null,"isAi":true,"aiDifficulty":"hard"}],"tokens":{"0":[%d,-1,-1,-1],"2":[-1,-1,-1,-1]},"currentPlayerIdx":0,"phase":"waiting_roll","rolledDice":[],"remainingDice":[],"consecutiveSixes":0,"pendingExtraRoll":false,"winnerColor":null,"finishOrder":[],"forfeited":[],"turnNumber":1,"actionSeq":%d},"players":[{"seat":0,"color":0,"displayName":"Ada","isAi":false,"connected":true,"forfeited":false},{"seat":1,"color":2,"displayName":"Computer","isAi":true,"connected":true,"forfeited":false}]},"events":[],"resync":true}' % [red_token0, seq]
	return JSON.parse_string(text)


func run_all() -> int:
	print("=== MATCH SCENE SMOKE ===")
	await _test_offline()
	await _test_online()
	print("=== SCENE: %d passed, %d failed ===" % [_passed, _failed])
	return _failed


func _test_offline() -> void:
	GameState.pending_match_config = {
		"mode": "computer",
		"ruleset_id": LudoTypes.RulesetId.NAIJA,
		"player_count": 2,
		"human_color": LudoTypes.PlayerColor.RED,
		"ai_difficulty": LudoTypes.Difficulty.EASY,
		"all_human_local": false,
		"custom_names": [],
	}
	var scene: Node = load("res://scenes/ludo_match.tscn").instantiate()
	add_child(scene)
	await _frames(3)
	_assert(scene._world_ready and not scene._online, "offline match boots in computer mode")
	_assert(scene._token_nodes.size() == 8, "two players spawn eight tokens")
	_assert(scene._dice_nodes.size() == 2, "naija spawns two dice")
	_assert(is_equal_approx(GameState.anim_speed_multipliers[1], 1.0), "normal animation speed is the default preset")

	var original_engine: LudoEngine = scene.engine
	var die_engine := LudoEngine.new()
	die_engine.setup_match(GameState.build_players_from_pending_config(), LudoTypes.RulesetConfig.from_id(LudoTypes.RulesetId.NAIJA), 0, "die-choice-regression")
	die_engine.current_player_idx = 0
	die_engine.phase = LudoTypes.TurnPhase.SELECT_MOVE
	die_engine.remaining_dice = [5, 3]
	var test_tokens: Array = die_engine.get_player_tokens(LudoTypes.PlayerColor.RED)
	test_tokens[0].progress = LudoTypes.HOME_FINISH_PROGRESS - 3
	scene.engine = die_engine
	scene._selected_die_idx = 0
	scene._try_select_human_token(LudoTypes.PlayerColor.RED, 0)
	_assert(test_tokens[0].progress == LudoTypes.HOME_FINISH_PROGRESS - 3, "selected die 5 does not silently substitute die 3")
	_assert(die_engine.remaining_dice == [5, 3], "both dice remain untouched after an invalid selected-die choice")
	scene.engine = original_engine

	scene._trigger_roll()
	var waited: int = 0
	while scene._is_animating and waited < 600:
		await _frames(1)
		waited += 1
	_assert(scene.engine.action_seq >= 1, "a roll was applied by the local engine")
	scene.queue_free()
	await _frames(2)


func _test_online() -> void:
	GameState.pending_match_config = {"mode": "online"}
	GameState.pending_snapshot = _online_snapshot(5, 10)
	var scene: Node = load("res://scenes/ludo_match.tscn").instantiate()
	add_child(scene)
	await _frames(3)
	_assert(scene._online and scene._world_ready, "online match mirrors the first snapshot")
	_assert(scene._my_color == 0, "viewer colour comes from the server")
	_assert(scene.engine.tokens[0][0].progress == 10 and scene._remote_seq == 5, "mirror holds server token state")
	_assert(not scene._roll_button.disabled, "roll enabled on the viewer's turn")

	# A roll request must NOT change local state: only a snapshot may.
	var before_seq: int = scene.engine.action_seq
	scene._trigger_roll()
	await _frames(2)
	_assert(scene.engine.action_seq == before_seq, "requesting a roll does not alter the mirrored state")

	# A stale snapshot is ignored; a newer one is applied.
	scene._on_remote_snapshot(_online_snapshot(4, 99))
	await _frames(3)
	_assert(scene.engine.tokens[0][0].progress == 10, "stale snapshot ignored")
	scene._on_remote_snapshot(_online_snapshot(6, 20))
	await _frames(3)
	_assert(scene.engine.tokens[0][0].progress == 20 and scene._remote_seq == 6, "newer snapshot applied")
	scene.queue_free()
	await _frames(2)
	GameState.pending_snapshot = {}
	GameState.pending_match_config = {"mode": "computer"}

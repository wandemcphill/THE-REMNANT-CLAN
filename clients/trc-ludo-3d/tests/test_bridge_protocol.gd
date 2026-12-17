extends Node
## Bridge security rules + server adapter. Mirrors the TypeScript host tests (src/lib/ludo/client/bridge-host.test.ts).

var _passed: int = 0
var _failed: int = 0


func _assert(cond: bool, label: String) -> void:
	if cond:
		_passed += 1
	else:
		_failed += 1
		push_error("FAIL: " + label)
		print("FAIL: " + label)


func _msg(type: String, nonce: String, data: Dictionary = {}) -> String:
	return JSON.stringify({
		"source": LudoBridgeProtocol.HOST_SOURCE,
		"protocol": LudoBridgeProtocol.PROTOCOL,
		"type": type,
		"nonce": nonce,
		"data": data,
	})


func run_all() -> int:
	print("=== BRIDGE PROTOCOL + SERVER ADAPTER ===")
	_test_origins()
	_test_handshake_and_nonce()
	_test_outbound_envelopes()
	_test_adapter()
	print("=== BRIDGE: %d passed, %d failed ===" % [_passed, _failed])
	return _failed


func _test_origins() -> void:
	_assert(LudoBridgeProtocol.origin_is_valid("https://www.trc.example"), "https origin accepted")
	_assert(LudoBridgeProtocol.origin_is_valid("http://localhost:3000"), "localhost origin accepted")
	_assert(not LudoBridgeProtocol.origin_is_valid("*"), "wildcard origin rejected")
	_assert(not LudoBridgeProtocol.origin_is_valid(""), "empty origin rejected")
	_assert(not LudoBridgeProtocol.origin_is_valid("javascript:alert(1)"), "javascript: origin rejected")
	_assert(not LudoBridgeProtocol.origin_is_valid("https://evil.com/path"), "origin with a path rejected")
	_assert(LudoBridgeProtocol.origin_matches("https://a.com", "https://a.com"), "exact origin matches")
	_assert(not LudoBridgeProtocol.origin_matches("https://a.com", "https://b.com"), "different origin does not match")
	_assert(not LudoBridgeProtocol.origin_matches("https://a.com", "*"), "wildcard expectation never matches")


func _test_handshake_and_nonce() -> void:
	var session := {"nonce": ""}
	var nonce := "abcdef0123456789abcdef"
	_assert(not LudoBridgeProtocol.parse_inbound(_msg("MATCH_SNAPSHOT", nonce), session)["ok"], "snapshot before HOST_INIT rejected")
	_assert(not LudoBridgeProtocol.parse_inbound(_msg("HOST_INIT", "short"), session)["ok"], "short nonce rejected")
	var init := LudoBridgeProtocol.parse_inbound(_msg("HOST_INIT", nonce), session)
	_assert(init["ok"] and init["nonce"] == nonce, "valid HOST_INIT accepted")
	session["nonce"] = nonce
	_assert(not LudoBridgeProtocol.parse_inbound(_msg("HOST_INIT", "another_nonce_value_123"), session)["ok"], "second HOST_INIT cannot rebind the session")
	_assert(LudoBridgeProtocol.parse_inbound(_msg("MATCH_SNAPSHOT", nonce), session)["ok"], "snapshot with the right nonce accepted")
	_assert(not LudoBridgeProtocol.parse_inbound(_msg("MATCH_SNAPSHOT", "wrongwrongwrongwrong"), session)["ok"], "wrong nonce rejected")
	_assert(not LudoBridgeProtocol.parse_inbound(_msg("GAME_SNAPSHOT", nonce), session)["ok"], "unknown inbound type rejected")
	_assert(not LudoBridgeProtocol.parse_inbound("not json", session)["ok"], "non-JSON rejected")
	_assert(not LudoBridgeProtocol.parse_inbound(42, session)["ok"], "non-string rejected")
	var wrong_source := JSON.stringify({"source": "evil", "protocol": LudoBridgeProtocol.PROTOCOL, "type": "MATCH_SNAPSHOT", "nonce": nonce, "data": {}})
	_assert(not LudoBridgeProtocol.parse_inbound(wrong_source, session)["ok"], "wrong source rejected")
	var wrong_proto := JSON.stringify({"source": LudoBridgeProtocol.HOST_SOURCE, "protocol": "other/1", "type": "MATCH_SNAPSHOT", "nonce": nonce, "data": {}})
	_assert(not LudoBridgeProtocol.parse_inbound(wrong_proto, session)["ok"], "wrong protocol rejected")
	var huge := "x".repeat(LudoBridgeProtocol.MAX_MESSAGE_CHARS + 1)
	_assert(not LudoBridgeProtocol.parse_inbound(huge, session)["ok"], "oversized message rejected")


func _test_outbound_envelopes() -> void:
	_assert(LudoBridgeProtocol.game_action("n", 1, "REQUEST_ROLL", {}, "id1").has("action"), "REQUEST_ROLL allowed")
	_assert(LudoBridgeProtocol.game_action("n", 1, "SELECT_MOVE", {"tokenIndex": 1, "dieIndex": 0}, "id2").has("action"), "SELECT_MOVE allowed")
	_assert(LudoBridgeProtocol.game_action("n", 1, "SET_DICE", {"dice": [6, 6]}, "id3").is_empty(), "there is no way to send dice")
	_assert(LudoBridgeProtocol.game_action("n", 1, "GRANT_COINS", {}, "id4").is_empty(), "unknown intent rejected")
	var env := LudoBridgeProtocol.game_action("n", 1, "SELECT_MOVE", {"tokenIndex": 1, "userId": "u1", "nested": {"seatToken": "t", "ok": 1}}, "id5")
	var payload: Dictionary = env["action"]["payload"]
	_assert(not payload.has("userId") and not payload["nested"].has("seatToken") and payload["nested"].has("ok"), "identity keys are stripped at every depth")
	_assert(LudoBridgeProtocol.ui_request("n", 2, "LEAVE_MATCH", {}).has("kind"), "LEAVE_MATCH ui request allowed")
	_assert(LudoBridgeProtocol.ui_request("n", 2, "WIRE_MONEY", {}).is_empty(), "unknown ui request rejected")


func _sample_snapshot() -> Dictionary:
	var text := '{"matchId":"m1","rulesetId":"naija","state":{"matchId":"m1","ruleset":{"rulesetId":"naija","version":"naija-1.0","displayName":"Naija Ludo (2 Dice)","diceCount":2,"releaseValues":[6],"extraRollOnSix":false,"extraRollOnDoubleSix":true,"threeSixesPenalty":false,"safeSquares":[],"enableBlocks":false,"captureSendsCapturerHome":true,"extraRollOnCapture":false,"exactHomeFinish":true,"captureOnStartEntry":true,"mustUseAllDice":true},"players":[{"color":0,"name":"Ada","userId":null,"isAi":false,"aiDifficulty":"normal"},{"color":2,"name":"Bot","userId":null,"isAi":true,"aiDifficulty":"hard"}],"tokens":{"0":[0,-1,10,56],"2":[-1,-1,-1,3]},"currentPlayerIdx":1,"phase":"select_move","rolledDice":[6,2],"remainingDice":[6,2],"consecutiveSixes":0,"pendingExtraRoll":true,"winnerColor":null,"finishOrder":[],"forfeited":[],"turnNumber":9,"actionSeq":21},"players":[{"seat":0,"color":0,"displayName":"Ada Obi","isAi":false,"connected":true,"forfeited":false},{"seat":1,"color":2,"displayName":"Computer","isAi":true,"connected":true,"forfeited":false}]}'
	return JSON.parse_string(text)


func _test_adapter() -> void:
	_assert(LudoServerAdapter.camel_to_snake("capturerGoesHome") == "capturer_goes_home", "camel_to_snake")
	var events := LudoServerAdapter.convert_events([
		{"type": "TOKEN_MOVED", "color": 0.0, "tokenIndex": 2.0, "fromProgress": 4.0, "toProgress": 10.0, "isRelease": false},
		{"type": "TOKEN_CAPTURED", "capturerColor": 1, "captured": [{"color": 2, "tokenIndex": 1, "fromProgress": 7}], "capturerGoesHome": true},
	])
	_assert(events.size() == 2 and events[0]["token_index"] == 2 and typeof(events[0]["token_index"]) == TYPE_INT, "events use snake_case keys and int values")
	_assert(events[1]["captured"][0]["from_progress"] == 7 and events[1]["capturer_goes_home"] == true, "nested capture events converted")

	var eng := LudoEngine.new()
	var ok := LudoServerAdapter.load_snapshot(eng, _sample_snapshot())
	_assert(ok, "sample snapshot loads")
	_assert(eng.ruleset.must_use_all_dice and eng.ruleset.dice_count == 2 and eng.ruleset.capture_sends_capturer_home, "ruleset flags mirrored")
	_assert(eng.players.size() == 2 and eng.players[0].name == "Ada Obi" and eng.players[1].is_ai, "players and display names mirrored")
	_assert(eng.tokens[0][3].progress == 56 and eng.tokens[2][3].progress == 3 and eng.tokens[0][1].progress == -1, "token progress mirrored")
	_assert(eng.current_player_idx == 1 and eng.phase == LudoTypes.TurnPhase.SELECT_MOVE, "turn and phase mirrored")
	_assert(eng.remaining_dice == [6, 2] and eng.action_seq == 21 and eng.turn_number == 9 and eng.pending_extra_roll, "dice, seq and counters mirrored")
	_assert(not eng.get_legal_moves().is_empty(), "mirror computes legal moves from the authoritative state")

	var bad := LudoEngine.new()
	_assert(not LudoServerAdapter.load_snapshot(bad, {"state": {"players": 1}}), "malformed snapshot rejected")
	_assert(not LudoServerAdapter.load_snapshot(bad, {}), "empty snapshot rejected")

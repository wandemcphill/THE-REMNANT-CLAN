class_name LudoEngine
extends RefCounted
## Pure, deterministic, rendering-independent Ludo rules engine.
## Supports both Classic Ludo (1 die) and Naija Ludo (2 dice), 2-4 players,
## full serialisable state, and server-ready action validation.

var match_id: String = ""
var ruleset: LudoTypes.RulesetConfig
var players: Array[LudoTypes.PlayerConfig] = []
var tokens: Dictionary = {} # color (int) -> Array[LudoTypes.TokenState]

var current_player_idx: int = 0
var phase: int = LudoTypes.TurnPhase.WAITING_ROLL
var rolled_dice: Array[int] = []
var remaining_dice: Array[int] = []
var consecutive_sixes: int = 0
var pending_extra_roll: bool = false
var winner_color: int = -1
var turn_number: int = 1
var action_log: Array[Dictionary] = []

var _rng: RandomNumberGenerator = RandomNumberGenerator.new()


func _init() -> void:
	_rng.randomize()
	ruleset = LudoTypes.RulesetConfig.create_classic()


func setup_match(
	p_players: Array[LudoTypes.PlayerConfig],
	p_ruleset: LudoTypes.RulesetConfig,
	p_starting_player_idx: int = -1,
	p_match_id: String = ""
) -> void:
	ruleset = p_ruleset
	players = p_players.duplicate()
	match_id = p_match_id if p_match_id != "" else ("TRC-" + str(Time.get_unix_time_from_system()) + "-" + str(_rng.randi_range(1000, 9999)))
	tokens.clear()
	for p in players:
		var arr: Array[LudoTypes.TokenState] = []
		for i in range(LudoTypes.TOKENS_PER_PLAYER):
			arr.append(LudoTypes.TokenState.new(p.color, i, LudoTypes.BASE_PROGRESS))
		tokens[p.color] = arr

	if p_starting_player_idx >= 0 and p_starting_player_idx < players.size():
		current_player_idx = p_starting_player_idx
	else:
		current_player_idx = _rng.randi_range(0, max(0, players.size() - 1))

	phase = LudoTypes.TurnPhase.WAITING_ROLL
	rolled_dice.clear()
	remaining_dice.clear()
	consecutive_sixes = 0
	pending_extra_roll = false
	winner_color = -1
	turn_number = 1
	action_log.clear()


func get_current_player() -> LudoTypes.PlayerConfig:
	if players.is_empty():
		return null
	return players[current_player_idx]


func get_player_by_color(color: int) -> LudoTypes.PlayerConfig:
	for p in players:
		if p.color == color:
			return p
	return null


func get_player_tokens(color: int) -> Array:
	if tokens.has(color):
		return tokens[color]
	return []


func get_finished_count(color: int) -> int:
	var count: int = 0
	for t in get_player_tokens(color):
		if t.is_finished():
			count += 1
	return count


func roll_dice(forced_values: Array[int] = []) -> Dictionary:
	if phase != LudoTypes.TurnPhase.WAITING_ROLL:
		return {"ok": false, "error": "Not in WAITING_ROLL phase"}

	var current_p: LudoTypes.PlayerConfig = get_current_player()
	var dice: Array[int] = []
	if forced_values.size() == ruleset.dice_count:
		for v in forced_values:
			dice.append(clampi(v, 1, 6))
	else:
		for _i in range(ruleset.dice_count):
			dice.append(_rng.randi_range(1, 6))

	rolled_dice = dice.duplicate()
	remaining_dice = dice.duplicate()
	pending_extra_roll = false

	var events: Array[Dictionary] = []
	events.append({
		"type": "DICE_ROLLED",
		"color": current_p.color,
		"dice": dice.duplicate(),
	})

	# Check Classic 3-consecutive-sixes penalty & extra roll rules
	if ruleset.dice_count == 1:
		if dice[0] == 6:
			consecutive_sixes += 1
			if ruleset.three_sixes_penalty and consecutive_sixes >= 3:
				remaining_dice.clear()
				consecutive_sixes = 0
				pending_extra_roll = false
				events.append({
					"type": "THREE_SIXES_PENALTY",
					"color": current_p.color,
				})
				_advance_turn(events)
				_record_action({"type": "ROLL", "color": current_p.color, "dice": dice})
				return {"ok": true, "dice": dice, "events": events, "legal_moves": []}
			if ruleset.extra_roll_on_six:
				pending_extra_roll = true
		else:
			consecutive_sixes = 0
	else:
		# Naija two-dice rules: double six grants another roll (including repeated double sixes)
		if dice.size() == 2 and dice[0] == 6 and dice[1] == 6:
			if ruleset.extra_roll_on_double_six:
				pending_extra_roll = true
				events.append({
					"type": "DOUBLE_SIX_BONUS",
					"color": current_p.color,
				})

	var legal: Array[LudoTypes.LegalMove] = get_legal_moves()
	if legal.is_empty():
		var forfeited: Array[int] = remaining_dice.duplicate()
		remaining_dice.clear()
		events.append({
			"type": "NO_LEGAL_MOVES",
			"color": current_p.color,
			"forfeited_dice": forfeited,
		})
		if pending_extra_roll:
			pending_extra_roll = false
			phase = LudoTypes.TurnPhase.WAITING_ROLL
			events.append({
				"type": "EXTRA_ROLL_GRANTED",
				"color": current_p.color,
			})
		else:
			_advance_turn(events)
	else:
		phase = LudoTypes.TurnPhase.SELECT_MOVE

	_record_action({"type": "ROLL", "color": current_p.color, "dice": dice})
	return {"ok": true, "dice": dice, "events": events, "legal_moves": legal}


func get_legal_moves() -> Array[LudoTypes.LegalMove]:
	var moves: Array[LudoTypes.LegalMove] = []
	if phase == LudoTypes.TurnPhase.GAME_OVER or remaining_dice.is_empty():
		return moves

	var current_p: LudoTypes.PlayerConfig = get_current_player()
	if current_p == null:
		return moves

	var p_tokens: Array = get_player_tokens(current_p.color)
	for die_idx in range(remaining_dice.size()):
		var die_val: int = remaining_dice[die_idx]
		for t in p_tokens:
			var mv: LudoTypes.LegalMove = _evaluate_token_move(t, die_idx, die_val)
			if mv != null:
				moves.append(mv)
	return moves


func _evaluate_token_move(token: LudoTypes.TokenState, die_idx: int, die_val: int) -> LudoTypes.LegalMove:
	if token.is_finished():
		return null

	var mv := LudoTypes.LegalMove.new()
	mv.color = token.color
	mv.token_index = token.token_index
	mv.die_index = die_idx
	mv.die_value = die_val
	mv.from_progress = token.progress

	if token.is_in_base():
		if not ruleset.release_values.has(die_val):
			return null
		var start_outer: int = LudoBoardCoords.get_outer_track_index(token.color, 0)
		if ruleset.enable_blocks and _is_blocked_for_player(start_outer, token.color):
			return null
		mv.to_progress = 0
		mv.is_release = true
		if ruleset.capture_on_start_entry and not ruleset.is_safe_square(start_outer):
			var opps: Array[Dictionary] = _get_opponent_tokens_at_outer(start_outer, token.color)
			if not opps.is_empty():
				mv.would_capture = true
				mv.captured_targets = opps
				if ruleset.capture_sends_capturer_home:
					mv.is_finish = true
		return mv

	# Token is already on the board (outer track or home lane)
	var target_progress: int = token.progress + die_val
	if target_progress > LudoTypes.HOME_FINISH_PROGRESS:
		if ruleset.exact_home_finish:
			return null
		target_progress = LudoTypes.HOME_FINISH_PROGRESS

	# Check opponent blocks along intermediate and landing outer squares (Classic)
	if ruleset.enable_blocks:
		for step_p in range(token.progress + 1, min(target_progress, LudoTypes.HOME_LANE_START_PROGRESS - 1) + 1):
			var outer_idx: int = LudoBoardCoords.get_outer_track_index(token.color, step_p)
			if _is_blocked_for_player(outer_idx, token.color):
				return null

	mv.to_progress = target_progress
	mv.is_finish = (target_progress == LudoTypes.HOME_FINISH_PROGRESS)

	# Check capture on outer track landing
	if target_progress < LudoTypes.HOME_LANE_START_PROGRESS:
		var land_outer: int = LudoBoardCoords.get_outer_track_index(token.color, target_progress)
		if not ruleset.is_safe_square(land_outer):
			var opps: Array[Dictionary] = _get_opponent_tokens_at_outer(land_outer, token.color)
			if not opps.is_empty():
				mv.would_capture = true
				mv.captured_targets = opps
				if ruleset.capture_sends_capturer_home:
					mv.is_finish = true

	return mv


func apply_move(token_index: int, die_index: int = 0) -> Dictionary:
	if phase != LudoTypes.TurnPhase.SELECT_MOVE:
		return {"ok": false, "error": "Not in SELECT_MOVE phase"}

	var legal: Array[LudoTypes.LegalMove] = get_legal_moves()
	var chosen: LudoTypes.LegalMove = null
	for mv in legal:
		if mv.token_index == token_index and mv.die_index == die_index:
			chosen = mv
			break

	if chosen == null:
		return {"ok": false, "error": "Illegal move requested"}

	var current_p: LudoTypes.PlayerConfig = get_current_player()
	var token: LudoTypes.TokenState = tokens[current_p.color][token_index]
	var events: Array[Dictionary] = []

	# Consume the selected die
	remaining_dice.remove_at(die_index)

	var from_p: int = token.progress
	token.progress = chosen.to_progress

	events.append({
		"type": "TOKEN_MOVED",
		"color": token.color,
		"token_index": token.token_index,
		"die_value": chosen.die_value,
		"from_progress": from_p,
		"to_progress": chosen.to_progress,
		"is_release": chosen.is_release,
	})

	# Handle capture on landing (outer track)
	var captured_any: bool = false
	if chosen.would_capture and not chosen.captured_targets.is_empty():
		captured_any = true
		var captured_list: Array[Dictionary] = []
		for target in chosen.captured_targets:
			var opp_color: int = target["color"]
			var opp_idx: int = target["token_index"]
			var opp_token: LudoTypes.TokenState = tokens[opp_color][opp_idx]
			var opp_from: int = opp_token.progress
			opp_token.progress = LudoTypes.BASE_PROGRESS
			captured_list.append({
				"color": opp_color,
				"token_index": opp_idx,
				"from_progress": opp_from,
			})
		events.append({
			"type": "TOKEN_CAPTURED",
			"capturer_color": token.color,
			"capturer_token": token.token_index,
			"captured": captured_list,
			"capturer_goes_home": ruleset.capture_sends_capturer_home,
		})

		# Naija rule: capturing token goes directly to its own home!
		if ruleset.capture_sends_capturer_home:
			var cap_from: int = token.progress
			token.progress = LudoTypes.HOME_FINISH_PROGRESS
			events.append({
				"type": "TOKEN_FINISHED",
				"color": token.color,
				"token_index": token.token_index,
				"from_progress": cap_from,
				"via_capture": true,
			})

		if ruleset.extra_roll_on_capture:
			pending_extra_roll = true

	# Standard home finish (not already triggered via Naija capture)
	if token.is_finished() and not (captured_any and ruleset.capture_sends_capturer_home):
		events.append({
			"type": "TOKEN_FINISHED",
			"color": token.color,
			"token_index": token.token_index,
			"from_progress": from_p,
			"via_capture": false,
		})

	_record_action({
		"type": "MOVE",
		"color": current_p.color,
		"token_index": token_index,
		"die_value": chosen.die_value,
	})

	# Check victory immediately
	if get_finished_count(current_p.color) == LudoTypes.TOKENS_PER_PLAYER:
		winner_color = current_p.color
		phase = LudoTypes.TurnPhase.GAME_OVER
		remaining_dice.clear()
		events.append({
			"type": "GAME_OVER",
			"winner_color": winner_color,
			"winner_name": current_p.name,
		})
		return {"ok": true, "events": events, "legal_moves": []}

	# Check if remaining dice still exist (Naija two-dice mode)
	if not remaining_dice.is_empty():
		var next_legal: Array[LudoTypes.LegalMove] = get_legal_moves()
		if not next_legal.is_empty():
			phase = LudoTypes.TurnPhase.SELECT_MOVE
			return {"ok": true, "events": events, "legal_moves": next_legal}
		else:
			var forfeited: Array[int] = remaining_dice.duplicate()
			remaining_dice.clear()
			events.append({
				"type": "DICE_FORFEITED",
				"color": current_p.color,
				"forfeited_dice": forfeited,
			})

	# All dice used or forfeited: grant extra roll or advance turn
	if pending_extra_roll:
		pending_extra_roll = false
		phase = LudoTypes.TurnPhase.WAITING_ROLL
		events.append({
			"type": "EXTRA_ROLL_GRANTED",
			"color": current_p.color,
		})
	else:
		_advance_turn(events)

	return {"ok": true, "events": events, "legal_moves": []}


func _advance_turn(events: Array[Dictionary]) -> void:
	consecutive_sixes = 0
	pending_extra_roll = false
	rolled_dice.clear()
	remaining_dice.clear()
	current_player_idx = (current_player_idx + 1) % players.size()
	turn_number += 1
	phase = LudoTypes.TurnPhase.WAITING_ROLL
	events.append({
		"type": "TURN_CHANGED",
		"color": players[current_player_idx].color,
		"turn_number": turn_number,
	})


func _get_opponent_tokens_at_outer(outer_index: int, my_color: int) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for p in players:
		if p.color == my_color:
			continue
		for t in tokens[p.color]:
			if t.is_on_outer_track():
				var idx: int = LudoBoardCoords.get_outer_track_index(t.color, t.progress)
				if idx == outer_index:
					result.append({"color": t.color, "token_index": t.token_index})
	return result


func _is_blocked_for_player(outer_index: int, my_color: int) -> bool:
	for p in players:
		if p.color == my_color:
			continue
		var count: int = 0
		for t in tokens[p.color]:
			if t.is_on_outer_track():
				var idx: int = LudoBoardCoords.get_outer_track_index(t.color, t.progress)
				if idx == outer_index:
					count += 1
		if count >= 2:
			return true
	return false


func get_tokens_at_same_tile(color: int, progress: int) -> Array[LudoTypes.TokenState]:
	var result: Array[LudoTypes.TokenState] = []
	if progress == LudoTypes.BASE_PROGRESS or progress == LudoTypes.HOME_FINISH_PROGRESS:
		return result
	if progress >= LudoTypes.HOME_LANE_START_PROGRESS:
		for t in get_player_tokens(color):
			if t.progress == progress:
				result.append(t)
		return result

	var target_outer: int = LudoBoardCoords.get_outer_track_index(color, progress)
	for p in players:
		for t in tokens[p.color]:
			if t.is_on_outer_track():
				if LudoBoardCoords.get_outer_track_index(t.color, t.progress) == target_outer:
					result.append(t)
	return result


func clone_engine() -> LudoEngine:
	var copy := LudoEngine.new()
	copy.match_id = match_id
	copy.ruleset = LudoTypes.RulesetConfig.from_id(ruleset.ruleset_id)
	copy.ruleset.safe_squares = ruleset.safe_squares.duplicate()
	copy.ruleset.enable_blocks = ruleset.enable_blocks
	copy.ruleset.three_sixes_penalty = ruleset.three_sixes_penalty
	copy.ruleset.capture_sends_capturer_home = ruleset.capture_sends_capturer_home
	copy.ruleset.extra_roll_on_capture = ruleset.extra_roll_on_capture
	copy.players = players.duplicate()
	for c in tokens.keys():
		var arr: Array[LudoTypes.TokenState] = []
		for t in tokens[c]:
			arr.append(t.duplicate_state())
		copy.tokens[c] = arr
	copy.current_player_idx = current_player_idx
	copy.phase = phase
	copy.rolled_dice = rolled_dice.duplicate()
	copy.remaining_dice = remaining_dice.duplicate()
	copy.consecutive_sixes = consecutive_sixes
	copy.pending_extra_roll = pending_extra_roll
	copy.winner_color = winner_color
	copy.turn_number = turn_number
	return copy


func get_state_dict() -> Dictionary:
	var p_arr: Array = []
	for p in players:
		p_arr.append(p.to_dict())
	var t_dict: Dictionary = {}
	for c in tokens.keys():
		var arr: Array = []
		for t in tokens[c]:
			arr.append(t.to_dict())
		t_dict[str(c)] = arr
	return {
		"match_id": match_id,
		"ruleset": ruleset.to_dict(),
		"players": p_arr,
		"tokens": t_dict,
		"current_player_idx": current_player_idx,
		"phase": phase,
		"rolled_dice": rolled_dice.duplicate(),
		"remaining_dice": remaining_dice.duplicate(),
		"consecutive_sixes": consecutive_sixes,
		"pending_extra_roll": pending_extra_roll,
		"winner_color": winner_color,
		"turn_number": turn_number,
	}


func _record_action(action: Dictionary) -> void:
	action["turn"] = turn_number
	action_log.append(action)

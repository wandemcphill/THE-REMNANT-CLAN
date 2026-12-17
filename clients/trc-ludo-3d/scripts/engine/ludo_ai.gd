class_name LudoAI
extends RefCounted
## Pure local deterministic/heuristic computer opponent for TRC Ludo 3D.
## Strictly selects from engine.get_legal_moves() — never cheats or manipulates dice.

static func choose_move(engine: LudoEngine, difficulty: int) -> LudoTypes.LegalMove:
	var legal: Array[LudoTypes.LegalMove] = engine.get_legal_moves()
	if legal.is_empty():
		return null
	if legal.size() == 1:
		return legal[0]

	match difficulty:
		LudoTypes.Difficulty.EASY:
			return _choose_easy(legal)
		LudoTypes.Difficulty.NORMAL:
			return _choose_normal(engine, legal)
		LudoTypes.Difficulty.HARD:
			return _choose_hard(engine, legal)
		_:
			return _choose_normal(engine, legal)


static func _choose_easy(legal: Array[LudoTypes.LegalMove]) -> LudoTypes.LegalMove:
	# Easy: understands releasing tokens, otherwise mostly random legal moves
	var releases: Array[LudoTypes.LegalMove] = []
	for mv in legal:
		if mv.is_release:
			releases.append(mv)
	if not releases.is_empty() and randf() < 0.75:
		return releases[randi() % releases.size()]
	return legal[randi() % legal.size()]


static func _choose_normal(engine: LudoEngine, legal: Array[LudoTypes.LegalMove]) -> LudoTypes.LegalMove:
	var best_mv: LudoTypes.LegalMove = legal[0]
	var best_score: float = -1e9
	for mv in legal:
		var score: float = _score_single_move(engine, mv, false) + randf_range(-1.5, 1.5)
		if score > best_score:
			best_score = score
			best_mv = mv
	return best_mv


static func _choose_hard(engine: LudoEngine, legal: Array[LudoTypes.LegalMove]) -> LudoTypes.LegalMove:
	# Hard evaluates full 2-die lookahead in Naija mode and deep threat evaluation in Classic
	var best_mv: LudoTypes.LegalMove = legal[0]
	var best_score: float = -1e9

	for mv in legal:
		var score: float = _score_single_move(engine, mv, true)
		if engine.remaining_dice.size() > 1:
			# Simulate applying this move and find best follow-up die move
			var sim: LudoEngine = engine.clone_engine()
			var res: Dictionary = sim.apply_move(mv.token_index, mv.die_index)
			if res.get("ok", false):
				if sim.winner_color == mv.color:
					score += 500.0
				elif sim.phase == LudoTypes.TurnPhase.SELECT_MOVE:
					var next_legal: Array[LudoTypes.LegalMove] = sim.get_legal_moves()
					var best_followup: float = -25.0
					for next_mv in next_legal:
						var fscore: float = _score_single_move(sim, next_mv, true)
						if fscore > best_followup:
							best_followup = fscore
					if not next_legal.is_empty():
						score += best_followup * 0.85
		if score > best_score:
			best_score = score
			best_mv = mv
	return best_mv


static func _score_single_move(engine: LudoEngine, mv: LudoTypes.LegalMove, strategic: bool) -> float:
	var score: float = 0.0
	var rules: LudoTypes.RulesetConfig = engine.ruleset

	# 1. Capturing an opponent (huge in Naija because capturer also finishes immediately!)
	if mv.would_capture:
		score += 140.0 if rules.capture_sends_capturer_home else 85.0

	# 2. Reaching Home (finishing a token)
	if mv.is_finish:
		score += 110.0

	# 3. Releasing a token from base
	if mv.is_release:
		var active_count: int = 0
		for t in engine.get_player_tokens(mv.color):
			if not t.is_in_base() and not t.is_finished():
				active_count += 1
		score += 62.0 if active_count < 2 else 38.0

	# 4. Entering the protected home lane
	if mv.from_progress < LudoTypes.HOME_LANE_START_PROGRESS and mv.to_progress >= LudoTypes.HOME_LANE_START_PROGRESS:
		score += 55.0

	# 5. Advancing forward (prefer tokens further along)
	score += float(mv.to_progress) * 0.65 + float(mv.die_value) * 1.4

	# 6. Safe squares & blocks (Classic)
	if mv.to_progress >= 0 and mv.to_progress < LudoTypes.HOME_LANE_START_PROGRESS:
		var dest_outer: int = LudoBoardCoords.get_outer_track_index(mv.color, mv.to_progress)
		if rules.is_safe_square(dest_outer):
			score += 28.0
		if rules.enable_blocks and strategic:
			var allies_there: int = _count_allies_at_outer(engine, mv.color, dest_outer, mv.token_index)
			if allies_there == 1:
				score += 22.0 # Forms a protective block

		# 7. Danger assessment (risk of being captured by opponent behind us)
		if not rules.is_safe_square(dest_outer) and not (mv.would_capture and rules.capture_sends_capturer_home):
			var dest_danger: float = _assess_danger(engine, mv.color, dest_outer)
			score -= dest_danger * (26.0 if strategic else 14.0)

	# 8. Escaping current danger
	if mv.from_progress >= 0 and mv.from_progress < LudoTypes.HOME_LANE_START_PROGRESS:
		var cur_outer: int = LudoBoardCoords.get_outer_track_index(mv.color, mv.from_progress)
		if not rules.is_safe_square(cur_outer):
			var cur_danger: float = _assess_danger(engine, mv.color, cur_outer)
			score += cur_danger * (24.0 if strategic else 12.0)

	return score


static func _count_allies_at_outer(engine: LudoEngine, color: int, outer_idx: int, exclude_token: int) -> int:
	var c: int = 0
	for t in engine.get_player_tokens(color):
		if t.token_index == exclude_token:
			continue
		if t.is_on_outer_track() and LudoBoardCoords.get_outer_track_index(color, t.progress) == outer_idx:
			c += 1
	return c


static func _assess_danger(engine: LudoEngine, my_color: int, outer_idx: int) -> float:
	var threat: float = 0.0
	var max_reach: int = 12 if engine.ruleset.dice_count == 2 else 6
	for p in engine.players:
		if p.color == my_color:
			continue
		for t in engine.get_player_tokens(p.color):
			if not t.is_on_outer_track():
				continue
			var opp_outer: int = LudoBoardCoords.get_outer_track_index(p.color, t.progress)
			var dist: int = (outer_idx - opp_outer + LudoTypes.OUTER_TRACK_LENGTH) % LudoTypes.OUTER_TRACK_LENGTH
			if dist >= 1 and dist <= max_reach:
				# Check opponent wouldn't turn into their home lane before reaching us
				if t.progress + dist < LudoTypes.HOME_LANE_START_PROGRESS:
					threat += 1.0 if dist <= 6 else 0.45
	return threat

class_name TestSponsorMinigamesUnit
extends RefCounted
## Automated unit tests for Affiliate Trivia scoring/streaks, 25s Signal Catch mini-game,
## Instant-Win Scratch Card Gold/Silver/Bronze tiers, and SponsorRewardContract validation.


static func run() -> Array[String]:
	var failures: Array[String] = []

	# 1. Trivia bank loading & 5-question round setup
	var bank: Dictionary = SponsorTriviaLogic.load_trivia_bank()
	if bank.is_empty():
		failures.append("sponsor_trivia.json failed to load.")
		return failures
	var trivia := SponsorTriviaLogic.new()
	var started: bool = trivia.start_round(bank, "lagos_meridian")
	if not started or trivia.questions.size() != 5:
		failures.append("Expected 5 trivia questions per round, got %d." % trivia.questions.size())

	# 2. Trivia scoring, streak bonuses, and perfect 5/5 bonus entries (+25 TRC)
	var prev_points: int = 0
	for i in range(5):
		var q: Dictionary = trivia.get_current_question()
		var cidx: int = int(q.get("correctIndex", 0))
		var res: Dictionary = trivia.submit_answer(cidx)
		if not bool(res.get("is_correct", false)):
			failures.append("Question %d should have been marked correct." % (i + 1))
		var pts: int = int(res.get("earned_points", 0))
		if i > 0 and pts <= prev_points:
			failures.append("Expected streak bonus to increase points on consecutive correct answer %d." % (i + 1))
		prev_points = pts
		trivia.advance_question()
	if not trivia.round_finished:
		failures.append("Trivia round did not finish after 5 questions.")
	if trivia.best_streak != 5 or trivia.calculate_bonus_entries_trc() != 25:
		failures.append("Expected perfect 5/5 trivia streak to award +25 TRC, got %d." % trivia.calculate_bonus_entries_trc())

	# 3. Trivia timeout handling resets streak and awards minimum participation bonus (+5 TRC)
	var trivia_to := SponsorTriviaLogic.new()
	trivia_to.start_round(bank, "eko_solar")
	var timed_out: bool = trivia_to.tick(16.0)
	if not timed_out or not bool(trivia_to.last_answer_result.get("is_timeout", false)):
		failures.append("Trivia question did not time out after 15s.")
	if trivia_to.calculate_bonus_entries_trc() != 5:
		failures.append("Expected 0-correct trivia round to award +5 TRC participation bonus.")

	# 4. Signal Catch 25s mini-game scoring, combo multiplier, and hazard penalty
	var sig := SignalCatchLogic.new()
	sig.start_round("lagos_meridian", "Lagos Meridian Fibre Affiliates")
	for _i in range(6):
		sig.handle_token_tap(SignalCatchLogic.TOKEN_SIGNAL)
	var score_after_6: int = sig.score
	if score_after_6 <= 60:
		failures.append("Expected Signal Catch combo multiplier to push 6-hit score above 60, got %d." % score_after_6)
	var haz: Dictionary = sig.handle_token_tap(SignalCatchLogic.TOKEN_HAZARD)
	if not bool(haz.get("is_hazard", false)) or sig.combo != 0 or sig.score != score_after_6 - SignalCatchLogic.PENALTY_HAZARD:
		failures.append("Signal Catch hazard tap did not penalise score and reset combo.")
	var finished_now: bool = sig.tick(25.1)
	if not finished_now or not sig.is_finished:
		failures.append("Signal Catch did not complete after 25s.")
	var sig_bonus: int = sig.calculate_bonus_entries_trc()
	if sig_bonus < SponsorRewardContract.MIN_BONUS_TRC or sig_bonus > SponsorRewardContract.MAX_BONUS_TRC:
		failures.append("Signal Catch bonus entries out of valid range: %d." % sig_bonus)

	# 5. Instant-Win Scratch Card Gold / Silver / Bronze tier logic
	for tier_cfg in [
		[ScratchCardLogic.TIER_GOLD, 25],
		[ScratchCardLogic.TIER_SILVER, 15],
		[ScratchCardLogic.TIER_BRONZE, 8],
		[ScratchCardLogic.TIER_CONSOLATION, 5],
	]:
		var tier_code: String = str(tier_cfg[0])
		var expected_trc: int = int(tier_cfg[1])
		var cells: Array[String] = ScratchCardLogic.build_card_cells_for_tier(tier_code, 12345)
		var sc := ScratchCardLogic.new()
		var loaded: bool = sc.load_card({
			"card_id": "MOCK-SCR-TEST",
			"affiliate_id": "lagos_meridian",
			"affiliate_name": "Lagos Meridian Fibre Affiliates",
			"tier": tier_code,
			"cells": cells,
		})
		if not loaded:
			failures.append("Scratch card failed to load for tier %s." % tier_code)
			continue
		if sc.get_resolved_tier() != tier_code:
			failures.append("Scratch card resolved tier mismatch: expected %s, got %s." % [tier_code, sc.get_resolved_tier()])
		if sc.calculate_bonus_entries_trc() != expected_trc:
			failures.append("Scratch card reward mismatch for %s: expected %d, got %d." % [tier_code, expected_trc, sc.calculate_bonus_entries_trc()])
		if not sc.scratch_cell(0, 1.0) or sc.get_revealed_count() != 1:
			failures.append("Scratching cell 0 did not reveal exactly 1 cell.")
		sc.reveal_all()
		if not sc.is_completed or sc.get_revealed_count() != 9:
			failures.append("reveal_all() did not complete all 9 scratch card panels.")

	# 6. SponsorRewardContract validation
	var bad_claim := SponsorRewardContract.new()
	bad_claim.claim_id = ""
	bad_claim.game_type = "unknown_game"
	if bool(bad_claim.validate().get("ok", true)):
		failures.append("Invalid SponsorRewardContract should have failed validation.")

	return failures

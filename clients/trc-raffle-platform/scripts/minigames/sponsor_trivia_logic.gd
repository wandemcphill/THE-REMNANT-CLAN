class_name SponsorTriviaLogic
extends RefCounted
## Pure logic for TRC Affiliate-Branded Trivia Rounds.
## 5 questions per round, 15s per question, streak bonuses, and +5 to +25 TRC bonus entry calculation.

const DEFAULT_QUESTIONS_PER_ROUND: int = 5
const DEFAULT_SECONDS_PER_QUESTION: float = 15.0
const BASE_POINTS_CORRECT: int = 100
const SPEED_BONUS_PER_SEC: int = 5
const STREAK_BONUS_STEP: int = 40

var affiliate_id: String = "lagos_meridian"
var affiliate_name: String = "Lagos Meridian Fibre Affiliates"
var accent_hex: String = "#D4AF37"

var questions: Array[Dictionary] = []
var current_index: int = 0
var score: int = 0
var correct_count: int = 0
var current_streak: int = 0
var best_streak: int = 0
var time_remaining: float = DEFAULT_SECONDS_PER_QUESTION
var question_answered: bool = false
var round_finished: bool = false
var last_answer_result: Dictionary = {}


static func load_trivia_bank(path: String = "res://data/sponsors/sponsor_trivia.json") -> Dictionary:
	if not FileAccess.file_exists(path):
		return {}
	var text: String = FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary:
		return parsed
	return {}


func start_round(bank: Dictionary, p_affiliate_id: String = "lagos_meridian") -> bool:
	affiliate_id = p_affiliate_id
	affiliate_name = "Lagos Meridian Fibre Affiliates"
	accent_hex = "#D4AF37"

	var affiliates_raw: Variant = bank.get("affiliates", [])
	if affiliates_raw is Array:
		for aff in affiliates_raw:
			if aff is Dictionary and str(aff.get("affiliateId", "")) == p_affiliate_id:
				affiliate_name = str(aff.get("affiliateName", affiliate_name))
				accent_hex = str(aff.get("accentHex", accent_hex))
				break

	var all_q: Array[Dictionary] = []
	var matching_q: Array[Dictionary] = []
	var q_raw: Variant = bank.get("questions", [])
	if q_raw is Array:
		for q in q_raw:
			if q is Dictionary:
				all_q.append(q)
				if str(q.get("affiliateId", "")) == p_affiliate_id:
					matching_q.append(q)

	var target_count: int = int(bank.get("roundQuestionCount", DEFAULT_QUESTIONS_PER_ROUND))
	questions.clear()
	for q in matching_q:
		if questions.size() < target_count:
			questions.append(q)
	for q in all_q:
		if questions.size() >= target_count:
			break
		if not questions.has(q):
			questions.append(q)

	current_index = 0
	score = 0
	correct_count = 0
	current_streak = 0
	best_streak = 0
	time_remaining = float(bank.get("secondsPerQuestion", DEFAULT_SECONDS_PER_QUESTION))
	question_answered = false
	round_finished = questions.is_empty()
	last_answer_result = {}
	return not questions.is_empty()


func get_current_question() -> Dictionary:
	if current_index < 0 or current_index >= questions.size():
		return {}
	return questions[current_index]


func tick(delta: float) -> bool:
	## Advances countdown timer. Returns true if the current question just timed out.
	if round_finished or question_answered:
		return false
	time_remaining = maxf(0.0, time_remaining - maxf(0.0, delta))
	if time_remaining <= 0.0:
		submit_answer(-1)
		return true
	return false


func submit_answer(selected_index: int) -> Dictionary:
	if round_finished or question_answered:
		return last_answer_result
	var q: Dictionary = get_current_question()
	if q.is_empty():
		return {}
	question_answered = true
	var correct_idx: int = int(q.get("correctIndex", 0))
	var is_timeout: bool = selected_index < 0
	var is_correct: bool = (not is_timeout) and (selected_index == correct_idx)
	var earned_points: int = 0
	var streak_bonus: int = 0
	var speed_bonus: int = 0

	if is_correct:
		correct_count += 1
		current_streak += 1
		best_streak = maxi(best_streak, current_streak)
		speed_bonus = int(floor(time_remaining)) * SPEED_BONUS_PER_SEC
		streak_bonus = maxi(0, current_streak - 1) * STREAK_BONUS_STEP
		earned_points = BASE_POINTS_CORRECT + speed_bonus + streak_bonus
		score += earned_points
	else:
		current_streak = 0

	last_answer_result = {
		"selected_index": selected_index,
		"correct_index": correct_idx,
		"is_correct": is_correct,
		"is_timeout": is_timeout,
		"earned_points": earned_points,
		"speed_bonus": speed_bonus,
		"streak_bonus": streak_bonus,
		"current_streak": current_streak,
		"explanation": str(q.get("explanation", "")),
	}
	return last_answer_result


func advance_question(seconds_per_q: float = DEFAULT_SECONDS_PER_QUESTION) -> bool:
	## Moves to the next question. Returns true if another question is available, false if round finished.
	if round_finished:
		return false
	current_index += 1
	if current_index >= questions.size():
		round_finished = true
		return false
	question_answered = false
	time_remaining = seconds_per_q
	last_answer_result = {}
	return true


func calculate_bonus_entries_trc() -> int:
	## Maps round performance to +5 to +25 TRC non-withdrawable Entry Balance bonus.
	if correct_count >= 5 and best_streak >= 5:
		return 25
	if correct_count >= 4:
		return 20
	if correct_count >= 3:
		return 15
	if correct_count >= 2:
		return 10
	return 5


func get_tier_label() -> String:
	var bonus: int = calculate_bonus_entries_trc()
	if bonus >= 25:
		return "PERFECT AFFILIATE SCHOLAR"
	if bonus >= 20:
		return "GOLD STUDIO ANALYST"
	if bonus >= 15:
		return "SILVER BROADCAST CONTENDER"
	if bonus >= 10:
		return "BRONZE STUDIO PARTICIPANT"
	return "PARTICIPATION BONUS"

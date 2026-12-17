class_name SignalCatchLogic
extends RefCounted
## Pure logic for the fast-paced 25-second sponsor-branded mini-game ("Meridian Signal Catch").
## Players tap sponsor signal tokens while avoiding crimson static hazards to build combo & score.

const ROUND_DURATION_SECONDS: float = 25.0
const TOKEN_SIGNAL: String = "signal"
const TOKEN_BOOST: String = "boost"
const TOKEN_HAZARD: String = "hazard"

const POINTS_SIGNAL: int = 10
const POINTS_BOOST: int = 20
const PENALTY_HAZARD: int = 15

var affiliate_id: String = "lagos_meridian"
var affiliate_name: String = "Lagos Meridian Fibre Affiliates"
var time_remaining: float = ROUND_DURATION_SECONDS
var score: int = 0
var combo: int = 0
var best_combo: int = 0
var signals_caught: int = 0
var boosts_caught: int = 0
var hazards_hit: int = 0
var is_running: bool = false
var is_finished: bool = false


func start_round(p_affiliate_id: String = "lagos_meridian", p_affiliate_name: String = "Lagos Meridian Fibre Affiliates") -> void:
	affiliate_id = p_affiliate_id
	affiliate_name = p_affiliate_name
	time_remaining = ROUND_DURATION_SECONDS
	score = 0
	combo = 0
	best_combo = 0
	signals_caught = 0
	boosts_caught = 0
	hazards_hit = 0
	is_running = true
	is_finished = false


func tick(delta: float) -> bool:
	## Advances the 25-second timer. Returns true on the frame the round finishes.
	if not is_running or is_finished:
		return false
	time_remaining = maxf(0.0, time_remaining - maxf(0.0, delta))
	if time_remaining <= 0.0:
		is_running = false
		is_finished = true
		return true
	return false


func handle_token_tap(token_kind: String) -> Dictionary:
	if not is_running or is_finished:
		return {"delta_score": 0, "is_hazard": false, "combo": combo}

	if token_kind == TOKEN_HAZARD:
		hazards_hit += 1
		combo = 0
		var before: int = score
		score = maxi(0, score - PENALTY_HAZARD)
		return {
			"delta_score": score - before,
			"is_hazard": true,
			"combo": 0,
			"label": "-%d STATIC!" % PENALTY_HAZARD,
		}

	combo += 1
	best_combo = maxi(best_combo, combo)
	var multiplier: int = mini(3, 1 + (combo / 5))
	var base_pts: int = POINTS_BOOST if token_kind == TOKEN_BOOST else POINTS_SIGNAL
	if token_kind == TOKEN_BOOST:
		boosts_caught += 1
	else:
		signals_caught += 1
	var gained: int = base_pts * multiplier
	score += gained
	return {
		"delta_score": gained,
		"is_hazard": false,
		"combo": combo,
		"multiplier": multiplier,
		"label": "+%d%s" % [gained, (" x%d!" % multiplier) if multiplier > 1 else ""],
	}


func calculate_bonus_entries_trc() -> int:
	## Maps 25-second mini-game score to +5 to +25 TRC non-withdrawable Entry Balance bonus.
	if score >= 320:
		return 25
	if score >= 220:
		return 20
	if score >= 140:
		return 15
	if score >= 70:
		return 10
	return 5


func get_tier_label() -> String:
	var bonus: int = calculate_bonus_entries_trc()
	if bonus >= 25:
		return "GOLD SIGNAL MASTER"
	if bonus >= 20:
		return "SILVER FIBRE ACE"
	if bonus >= 15:
		return "BRONZE RELAY PRO"
	if bonus >= 10:
		return "STUDIO SIGNAL CATCHER"
	return "PARTICIPATION BONUS"

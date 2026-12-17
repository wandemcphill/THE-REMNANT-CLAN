class_name SponsorRewardContract
extends RefCounted
## Mock Backend Contract for Sponsor Mini-Game, Trivia, and Scratch-Card Bonus Entry Claims.
##
## STRICT FINANCIAL & INTEGRITY RULES:
## - Credits ONLY non-withdrawable Entry Balance (never Withdrawable Prize Balance).
## - Never alters settled draw outcomes, winning tickets, or historical draw ledgers.
## - Every claim uses a unique idempotent `claim_id` so replays never double-credit.
## - Clearly labelled as MOCK DEMO (`is_mock = true`).

const VALID_GAME_TYPES: Array[String] = ["trivia", "signal_catch", "scratch_card"]
const MIN_BONUS_TRC: int = 5
const MAX_BONUS_TRC: int = 25

var claim_id: String = ""
var game_type: String = ""
var affiliate_id: String = ""
var affiliate_name: String = ""
var score: int = 0
var tier_label: String = ""
var bonus_entries_trc: int = 0
var summary_text: String = ""
var is_mock: bool = true


static func create_claim(
	p_game_type: String,
	p_affiliate_id: String,
	p_affiliate_name: String,
	p_score: int,
	p_bonus_trc: int,
	p_tier_label: String,
	p_summary: String,
	sequence_id: int
) -> SponsorRewardContract:
	var c := SponsorRewardContract.new()
	c.game_type = p_game_type
	c.affiliate_id = p_affiliate_id
	c.affiliate_name = p_affiliate_name
	c.score = maxi(0, p_score)
	c.bonus_entries_trc = clampi(p_bonus_trc, MIN_BONUS_TRC, MAX_BONUS_TRC)
	c.tier_label = p_tier_label
	c.summary_text = p_summary
	c.claim_id = "MOCK-CLM-%s-%d-%d" % [p_game_type.to_upper(), Time.get_unix_time_from_system(), sequence_id]
	c.is_mock = true
	return c


func validate() -> Dictionary:
	if claim_id.strip_edges().is_empty():
		return {"ok": false, "reason": "Missing idempotent claim_id."}
	if not VALID_GAME_TYPES.has(game_type):
		return {"ok": false, "reason": "Unsupported sponsor mini-game type '%s'." % game_type}
	if bonus_entries_trc < MIN_BONUS_TRC or bonus_entries_trc > MAX_BONUS_TRC:
		return {"ok": false, "reason": "Bonus entries must be between %d and %d TRC." % [MIN_BONUS_TRC, MAX_BONUS_TRC]}
	if not is_mock:
		return {"ok": false, "reason": "Demo sponsor claims must be explicitly marked is_mock=true."}
	return {"ok": true, "reason": "Valid mock sponsor reward contract."}


func to_dict() -> Dictionary:
	return {
		"claim_id": claim_id,
		"game_type": game_type,
		"affiliate_id": affiliate_id,
		"affiliate_name": affiliate_name,
		"score": score,
		"tier_label": tier_label,
		"bonus_entries_trc": bonus_entries_trc,
		"summary_text": summary_text,
		"credit_target": "AVAILABLE_ENTRY_BALANCE_NON_WITHDRAWABLE",
		"is_mock": is_mock,
	}

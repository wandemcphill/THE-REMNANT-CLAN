class_name MockBackendService
extends RefCounted
## Clearly labelled MOCK backend adapter for Pillowfort demonstration and automated testing.
##
## IMPORTANT:
## - Never represents a mock transaction as a real payment or real TRC ledger entry.
## - Deterministically supplies settled outcomes to the Godot 3D wheel (never randomises client-side).
## - Enforces idempotency keys so retried/reconciled requests never double-charge or duplicate tickets.

var _idempotency_cache: Dictionary = {}
var _bonus_claim_cache: Dictionary = {}
var _scratch_card_counter: int = 100
var _ticket_counter: int = 44210
var _mock_outcomes_by_draw: Dictionary = {}
var _mock_verifications_by_draw: Dictionary = {}
var _mock_historical_results: Array[Dictionary] = []


func _init() -> void:
	_seed_deterministic_outcomes()
	_seed_historical_results()


func _seed_deterministic_outcomes() -> void:
	# Deterministic backend-supplied outcomes for each of the 7 daily draws.
	# The Godot 3D wheel strictly animates to these supplied winnerIndex values.
	var configs: Array[Dictionary] = [
		{"drawId": "TRC-2026-12-13-D1", "idx": 2, "w1": "Ngozi_O***", "w2": "Tunde_B***", "w3": "Amina_K***", "p1": 66600, "p2": 39960, "p3": 26640, "ver": "VERIFICATION_PENDING", "set": "NOT_STARTED"},
		{"drawId": "TRC-2026-12-13-D2", "idx": 5, "w1": "Ibrahim_M***", "w2": "Chioma_E***", "w3": "Segun_F***", "p1": 227700, "p2": 115920, "p3": 70380, "ver": "VERIFICATION_PENDING", "set": "NOT_STARTED"},
		{"drawId": "TRC-2026-12-13-D3", "idx": 8, "w1": "Kelechi_U***", "w2": "Zainab_S***", "w3": "Dayo_A***", "p1": 221760, "p2": 120960, "p3": 60480, "ver": "VERIFICATION_PENDING", "set": "NOT_STARTED"},
		{"drawId": "TRC-2026-12-13-D4", "idx": 7, "w1": "Oluwaseun_D***", "w2": "Halima_Y***", "w3": "Emeka_C***", "p1": 621000, "p2": 258750, "p3": 155250, "ver": "VERIFIED", "set": "SETTLEMENT_PENDING"},
		{"drawId": "TRC-2026-12-13-D5", "idx": 10, "w1": "Babatunde_R***", "w2": "Favour_N***", "w3": "Musa_G***", "p1": 664200, "p2": 276750, "p3": 166050, "ver": "VERIFICATION_PENDING", "set": "NOT_STARTED"},
		{"drawId": "TRC-2026-12-13-D6", "idx": 3, "w1": "Amaka_I***", "w2": "Yusuf_L***", "w3": "Tobi_O***", "p1": 864000, "p2": 360000, "p3": 216000, "ver": "VERIFICATION_PENDING", "set": "NOT_STARTED"},
		{"drawId": "TRC-2026-12-13-D7", "idx": 11, "w1": "Chidinma_V***", "w2": "Sadiq_H***", "w3": "Femi_W***", "p1": 1257750, "p2": 425700, "p3": 251550, "ver": "VERIFIED", "set": "PRIZE_CREDITED"},
	]
	for cfg in configs:
		var did: String = str(cfg["drawId"])
		var idx: int = int(cfg["idx"])
		var idx2: int = (idx + 4) % 12
		var idx3: int = (idx + 8) % 12
		_mock_outcomes_by_draw[did] = {
			"drawId": did,
			"winnerIndex": idx,
			"winningTicketId": "TRC-%s-T%04d" % [did.right(2), 1100 + idx * 37],
			"winningPlayerId": "PLY-PUBLIC-HASH-%02d" % idx,
			"verificationStatus": str(cfg["ver"]),
			"settlementStatus": str(cfg["set"]),
			"isMock": true,
			"settledWinners": [
				{
					"position": 1,
					"positionLabel": "1st Prize",
					"winnerIndex": idx,
					"winningTicketId": "TRC-%s-T%04d" % [did.right(2), 1100 + idx * 37],
					"publicDisplayName": str(cfg["w1"]),
					"prizeAmount": int(cfg["p1"]),
					"verificationStatus": str(cfg["ver"]),
					"settlementStatus": str(cfg["set"]),
				},
				{
					"position": 2,
					"positionLabel": "2nd Prize",
					"winnerIndex": idx2,
					"winningTicketId": "TRC-%s-T%04d" % [did.right(2), 2200 + idx2 * 29],
					"publicDisplayName": str(cfg["w2"]),
					"prizeAmount": int(cfg["p2"]),
					"verificationStatus": str(cfg["ver"]),
					"settlementStatus": str(cfg["set"]),
				},
				{
					"position": 3,
					"positionLabel": "3rd Prize",
					"winnerIndex": idx3,
					"winningTicketId": "TRC-%s-T%04d" % [did.right(2), 3300 + idx3 * 19],
					"publicDisplayName": str(cfg["w3"]),
					"prizeAmount": int(cfg["p3"]),
					"verificationStatus": str(cfg["ver"]),
					"settlementStatus": str(cfg["set"]),
				},
			],
		}
		_mock_verifications_by_draw[did] = {
			"drawId": did,
			"ticketSnapshotStatus": "FROZEN" if did.ends_with("D4") or did.ends_with("D6") or did.ends_with("D7") else "OPEN_ACCEPTING_ENTRIES",
			"eligibleTicketCount": 1150 if did.ends_with("D4") else (320 if did.ends_with("D6") else 640),
			"commitmentHash": "[MOCK-DEMO-REF] backend-commitment-awaiting-live-api" if not did.ends_with("D4") else "[MOCK-DEMO-REF] backend-supplied-record-D4",
			"seedCommitment": "[MOCK-DEMO-REF] Supplied by TRC Backend Service",
			"seedReveal": "[MOCK-DEMO-REF] Revealed after Snapshot Freeze (D4)" if did.ends_with("D4") else "Not revealed while draw is open",
			"winnerVerification": str(cfg["ver"]),
			"drawTimestampWat": "2026-12-13 19:30:00 WAT" if did.ends_with("D4") else "Scheduled per WAT timetable",
			"settlementReference": "MOCK-SETTLE-20261213-D4" if did.ends_with("D4") else "Pending backend settlement",
			"isMock": true,
		}


func _seed_historical_results() -> void:
	_mock_historical_results = [
		{
			"draw_id": "TRC-2026-12-12-D7",
			"draw_date": "2026-12-12",
			"denomination": 10000,
			"winning_ticket_number": "TRC-D7-T8842",
			"public_winner_name": "Kolawole_T***",
			"prize_position": "1st Prize",
			"prize_amount": 1320000,
			"participant_count": 152,
			"verification_status": "VERIFIED",
			"settlement_status": "PRIZE_CREDITED",
			"timestamp_wat": "2026-12-12 21:05 WAT",
			"is_mock": true,
		},
		{
			"draw_id": "TRC-2026-12-12-D6",
			"draw_date": "2026-12-12",
			"denomination": 5000,
			"winning_ticket_number": "TRC-D6-T4129",
			"public_winner_name": "Chiamaka_P***",
			"prize_position": "1st Prize",
			"prize_amount": 810000,
			"participant_count": 180,
			"verification_status": "VERIFIED",
			"settlement_status": "PRIZE_CREDITED",
			"timestamp_wat": "2026-12-12 20:35 WAT",
			"is_mock": true,
		},
		{
			"draw_id": "TRC-2026-12-12-D5",
			"draw_date": "2026-12-12",
			"denomination": 3000,
			"winning_ticket_number": "TRC-D5-T3091",
			"public_winner_name": "Usman_B***",
			"prize_position": "1st Prize",
			"prize_amount": 648000,
			"participant_count": 240,
			"verification_status": "VERIFIED",
			"settlement_status": "PRIZE_CREDITED",
			"timestamp_wat": "2026-12-12 20:05 WAT",
			"is_mock": true,
		},
		{
			"draw_id": "TRC-2026-12-12-D4",
			"draw_date": "2026-12-12",
			"denomination": 1000,
			"winning_ticket_number": "TRC-D4-T7730",
			"public_winner_name": "Anonymous_TRC_419",
			"prize_position": "1st Prize",
			"prize_amount": 594000,
			"participant_count": 550,
			"verification_status": "VERIFIED",
			"settlement_status": "SETTLEMENT_PENDING",
			"timestamp_wat": "2026-12-12 19:35 WAT",
			"is_mock": true,
		},
		{
			"draw_id": "TRC-2026-12-12-D3",
			"draw_date": "2026-12-12",
			"denomination": 700,
			"winning_ticket_number": "TRC-D3-T2014",
			"public_winner_name": "Efe_O***",
			"prize_position": "1st Prize",
			"prize_amount": 215600,
			"participant_count": 308,
			"verification_status": "VERIFIED",
			"settlement_status": "PRIZE_CREDITED",
			"timestamp_wat": "2026-12-12 19:05 WAT",
			"is_mock": true,
		},
		{
			"draw_id": "TRC-2026-12-12-D2",
			"draw_date": "2026-12-12",
			"denomination": 500,
			"winning_ticket_number": "TRC-D2-T5582",
			"public_winner_name": "Fatima_Z***",
			"prize_position": "1st Prize",
			"prize_amount": 231000,
			"participant_count": 462,
			"verification_status": "VERIFIED",
			"settlement_status": "PRIZE_CREDITED",
			"timestamp_wat": "2026-12-12 18:35 WAT",
			"is_mock": true,
		},
		{
			"draw_id": "TRC-2026-12-12-D1",
			"draw_date": "2026-12-12",
			"denomination": 100,
			"winning_ticket_number": "TRC-D1-T9041",
			"public_winner_name": "Chinedu_A***",
			"prize_position": "1st Prize",
			"prize_amount": 63000,
			"participant_count": 700,
			"verification_status": "VERIFIED",
			"settlement_status": "PRIZE_CREDITED",
			"timestamp_wat": "2026-12-12 18:05 WAT",
			"is_mock": true,
		},
	]


func get_broadcast_outcome(draw_id: String) -> Dictionary:
	if _mock_outcomes_by_draw.has(draw_id):
		return _mock_outcomes_by_draw[draw_id].duplicate(true)
	return _mock_outcomes_by_draw["TRC-2026-12-13-D4"].duplicate(true)


func get_verification_record(draw_id: String) -> Dictionary:
	if _mock_verifications_by_draw.has(draw_id):
		return _mock_verifications_by_draw[draw_id].duplicate(true)
	return _mock_verifications_by_draw["TRC-2026-12-13-D4"].duplicate(true)


func get_historical_results() -> Array[Dictionary]:
	var copy: Array[Dictionary] = []
	for item in _mock_historical_results:
		copy.append(item.duplicate(true))
	return copy


func process_mock_purchase(tx: TransactionContract, available_entry_balance: int, simulate_offline: bool, simulate_timeout: bool) -> Dictionary:
	# Idempotency check: never create duplicate tickets or double deductions.
	if _idempotency_cache.has(tx.idempotency_key):
		return _idempotency_cache[tx.idempotency_key].duplicate(true)

	if simulate_offline:
		return {
			"ok": false,
			"state": TransactionContract.State.NETWORK_INTERRUPTED,
			"message": "Network connection interrupted during submission. Request held for reconciliation — no duplicate charge will occur.",
			"requires_reconciliation": true,
			"is_mock": true,
		}

	if simulate_timeout:
		# Simulate backend having received request but response timed out -> reconciliation recovers same tickets!
		var pending_tickets: Array[String] = _issue_tickets(tx.draw_id, tx.ticket_quantity)
		var confirmed_record: Dictionary = {
			"ok": true,
			"state": TransactionContract.State.SUCCESS,
			"transaction_id": tx.transaction_id,
			"idempotency_key": tx.idempotency_key,
			"charged_amount": tx.display_total_cost,
			"issued_tickets": pending_tickets,
			"timestamp_wat": _now_wat_string(),
			"message": "Reconciled with TRC Mock Backend: original transaction was confirmed once.",
			"is_mock": true,
		}
		_idempotency_cache[tx.idempotency_key] = confirmed_record
		return {
			"ok": false,
			"state": TransactionContract.State.RECONCILIATION_REQUIRED,
			"message": "Request timed out awaiting confirmation. Tap 'Reconcile Transaction' to query authoritative status safely.",
			"requires_reconciliation": true,
			"is_mock": true,
		}

	if available_entry_balance < tx.display_total_cost:
		return {
			"ok": false,
			"state": TransactionContract.State.INSUFFICIENT_BALANCE,
			"message": "Insufficient non-withdrawable Entry Balance (%s required). Prize Balance cannot be spent directly without transfer." % TRCApiContracts.format_trc(tx.display_total_cost),
			"is_mock": true,
		}

	var tickets: Array[String] = _issue_tickets(tx.draw_id, tx.ticket_quantity)
	var response: Dictionary = {
		"ok": true,
		"state": TransactionContract.State.SUCCESS,
		"transaction_id": tx.transaction_id,
		"idempotency_key": tx.idempotency_key,
		"charged_amount": tx.display_total_cost,
		"issued_tickets": tickets,
		"timestamp_wat": _now_wat_string(),
		"message": "MOCK DEMONSTRATION: %d ticket(s) issued by TRC Mock Backend." % tickets.size(),
		"is_mock": true,
	}
	_idempotency_cache[tx.idempotency_key] = response
	return response.duplicate(true)


func reconcile_transaction(idempotency_key: String) -> Dictionary:
	if _idempotency_cache.has(idempotency_key):
		return _idempotency_cache[idempotency_key].duplicate(true)
	return {
		"ok": false,
		"state": TransactionContract.State.FAILED,
		"message": "Backend confirmed no charge was recorded for this idempotency key. Safe to submit a new request.",
		"is_mock": true,
	}


func _issue_tickets(draw_id: String, qty: int) -> Array[String]:
	var issued: Array[String] = []
	var suffix: String = draw_id.right(2)
	for _i in range(qty):
		_ticket_counter += 1
		issued.append("TRC-%s-%05d" % [suffix, _ticket_counter])
	return issued


func claim_sponsor_bonus_reward(claim: SponsorRewardContract, simulate_offline: bool = false) -> Dictionary:
	## Idempotent MOCK DEMO bonus entry claim.
	## Credits ONLY non-withdrawable Entry Balance; never alters draws, winning tickets, or Prize Balance.
	if claim == null:
		return {"ok": false, "message": "Missing sponsor reward claim contract.", "is_mock": true}
	var check: Dictionary = claim.validate()
	if not bool(check.get("ok", false)):
		return {"ok": false, "message": str(check.get("reason", "Invalid claim contract.")), "is_mock": true}

	# Idempotency check: replaying the same claim_id returns the exact cached receipt with already_claimed=true.
	if _bonus_claim_cache.has(claim.claim_id):
		var cached: Dictionary = _bonus_claim_cache[claim.claim_id].duplicate(true)
		cached["already_claimed"] = true
		cached["message"] = "MOCK DEMO: Claim %s was already credited once (idempotent replay protected)." % claim.claim_id
		return cached

	if simulate_offline:
		return {
			"ok": false,
			"offline": true,
			"claim_id": claim.claim_id,
			"message": "Connection offline — reconnect to submit mock bonus claim %s." % claim.claim_id,
			"is_mock": true,
		}

	var receipt: Dictionary = {
		"ok": true,
		"already_claimed": false,
		"claim_id": claim.claim_id,
		"game_type": claim.game_type,
		"affiliate_id": claim.affiliate_id,
		"affiliate_name": claim.affiliate_name,
		"score": claim.score,
		"tier_label": claim.tier_label,
		"credited_trc": claim.bonus_entries_trc,
		"credit_target": "AVAILABLE_ENTRY_BALANCE_NON_WITHDRAWABLE",
		"summary_text": claim.summary_text,
		"timestamp_wat": _now_wat_string(),
		"message": "MOCK DEMO: +%s credited to non-withdrawable Entry Balance (%s)." % [
			TRCApiContracts.format_trc(claim.bonus_entries_trc),
			claim.affiliate_name,
		],
		"is_mock": true,
	}
	_bonus_claim_cache[claim.claim_id] = receipt
	return receipt.duplicate(true)


func issue_mock_scratch_card(affiliate_id: String = "lagos_meridian", affiliate_name: String = "Lagos Meridian Fibre Affiliates", forced_tier: String = "") -> Dictionary:
	## Issues a MOCK DEMO instant-win digital scratch card with Gold, Silver, or Bronze tiers.
	_scratch_card_counter += 1
	var tier: String = forced_tier
	if tier.is_empty():
		# Weighted cycle showcasing Gold, Silver, and Bronze tiers cleanly in demo mode
		var roll: int = _scratch_card_counter % 10
		if roll == 0 or roll == 5:
			tier = ScratchCardLogic.TIER_GOLD
		elif roll == 1 or roll == 3 or roll == 7:
			tier = ScratchCardLogic.TIER_SILVER
		else:
			tier = ScratchCardLogic.TIER_BRONZE
	var cells: Array[String] = ScratchCardLogic.build_card_cells_for_tier(tier, _scratch_card_counter * 7919 + 17)
	return {
		"ok": true,
		"card_id": "MOCK-SCR-%04d" % _scratch_card_counter,
		"affiliate_id": affiliate_id,
		"affiliate_name": affiliate_name,
		"tier": tier,
		"bonus_trc": int(ScratchCardLogic.REWARD_BY_TIER.get(tier, 5)),
		"cells": cells,
		"timestamp_wat": _now_wat_string(),
		"is_mock": true,
	}


func _now_wat_string() -> String:
	var dt: Dictionary = Time.get_datetime_dict_from_system(true)
	var hour_wat: int = (int(dt.get("hour", 12)) + 1) % 24
	return "%04d-%02d-%02d %02d:%02d:%02d WAT" % [
		int(dt.get("year", 2026)),
		int(dt.get("month", 12)),
		int(dt.get("day", 13)),
		hour_wat,
		int(dt.get("minute", 0)),
		int(dt.get("second", 0)),
	]

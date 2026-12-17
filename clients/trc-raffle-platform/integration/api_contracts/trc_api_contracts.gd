class_name TRCApiContracts
extends RefCounted
## API integration contracts and response adapters translating backend JSON into internal Godot models.
##
## The TRC backend remains the sole authority for draws, tickets, balances,
## winner selection, verification, and prize settlement.

const MIN_BACKEND_API_VERSION := "1.0.0"

const ENDPOINTS := {
	"auth_session": "/v1/auth/session",
	"auth_refresh": "/v1/auth/refresh",
	"user_profile": "/v1/users/me",
	"balances": "/v1/users/me/balances",
	"daily_claim": "/v1/users/me/daily-claim",
	"draws_list": "/v1/raffles/draws",
	"draw_detail": "/v1/raffles/draws/{drawId}",
	"ticket_purchase": "/v1/raffles/draws/{drawId}/tickets/purchase",
	"ticket_reconcile": "/v1/raffles/transactions/{transactionId}",
	"my_tickets": "/v1/users/me/tickets",
	"draw_results": "/v1/raffles/results",
	"draw_verification": "/v1/raffles/draws/{drawId}/verification",
	"broadcast_outcome": "/v1/raffles/draws/{drawId}/broadcast-outcome",
	"settlement_status": "/v1/raffles/draws/{drawId}/settlement",
	"sponsored_rounds": "/v1/raffles/sponsored-rounds",
	"sponsor_reward_claim": "/v1/raffles/sponsors/bonus-claims",
	"sponsor_scratch_issue": "/v1/raffles/sponsors/scratch-cards/issue",
	"spectator_events": "/v1/broadcast/spectator/events",
	"gifts_send": "/v1/broadcast/gifts",
}


static func adapt_draw(raw: Dictionary) -> Dictionary:
	var dist_raw: Variant = raw.get("prizeDistribution", [])
	var distribution: Array = []
	if dist_raw is Array:
		for entry in dist_raw:
			if entry is Dictionary:
				distribution.append({
					"position": int(entry.get("position", 1)),
					"label": str(entry.get("label", "Prize")),
					"share_percent": int(entry.get("sharePercent", 0)),
					"amount": int(entry.get("amount", 0)),
				})
	return {
		"draw_id": str(raw.get("drawId", "")),
		"draw_number": int(raw.get("drawNumber", 0)),
		"title": str(raw.get("title", "TRC Daily Draw")),
		"denomination": int(raw.get("denomination", 100)),
		"accent_hex": str(raw.get("accentHex", "#D4AF37")),
		"draw_date": str(raw.get("drawDate", "2026-12-13")),
		"open_time_wat": str(raw.get("openTimeWat", "08:00 WAT")),
		"close_time_wat": str(raw.get("closeTimeWat", "20:00 WAT")),
		"countdown_seconds": maxi(0, int(raw.get("countdownSeconds", 0))),
		"ticket_quantity": maxi(0, int(raw.get("ticketQuantity", 0))),
		"max_tickets": maxi(1, int(raw.get("maxTickets", 1000))),
		"eligible_participants": maxi(0, int(raw.get("eligibleParticipants", 0))),
		"prize_pool": maxi(0, int(raw.get("prizePool", 0))),
		"winner_quantity": maxi(1, int(raw.get("winnerQuantity", 1))),
		"prize_distribution": distribution,
		"draw_status": str(raw.get("drawStatus", "OPEN")),
		"verification_status": str(raw.get("verificationStatus", "PENDING_SNAPSHOT")),
		"settlement_status": str(raw.get("settlementStatus", "NOT_STARTED")),
		"description": str(raw.get("description", "")),
		"is_mock": bool(raw.get("isMock", true)),
	}


static func adapt_broadcast_outcome(raw: Dictionary) -> Dictionary:
	var winners_raw: Variant = raw.get("settledWinners", [])
	var winners: Array = []
	if winners_raw is Array:
		for w in winners_raw:
			if w is Dictionary:
				winners.append({
					"position": int(w.get("position", 1)),
					"position_label": str(w.get("positionLabel", "1st Prize")),
					"winner_index": clampi(int(w.get("winnerIndex", 0)), 0, 11),
					"winning_ticket_id": str(w.get("winningTicketId", "")),
					"public_display_name": str(w.get("publicDisplayName", "Anonymous Participant")),
					"prize_amount": maxi(0, int(w.get("prizeAmount", 0))),
					"verification_status": str(w.get("verificationStatus", "VERIFICATION_PENDING")),
					"settlement_status": str(w.get("settlementStatus", "SETTLEMENT_PENDING")),
				})
	return {
		"draw_id": str(raw.get("drawId", "")),
		"winner_index": clampi(int(raw.get("winnerIndex", 0)), 0, 11),
		"winning_ticket_id": str(raw.get("winningTicketId", "")),
		"winning_player_id": str(raw.get("winningPlayerId", "")),
		"verification_status": str(raw.get("verificationStatus", "VERIFICATION_PENDING")),
		"settlement_status": str(raw.get("settlementStatus", "SETTLEMENT_PENDING")),
		"settled_winners": winners,
		"is_mock": bool(raw.get("isMock", true)),
	}


static func adapt_verification_record(raw: Dictionary) -> Dictionary:
	return {
		"draw_id": str(raw.get("drawId", "")),
		"ticket_snapshot_status": str(raw.get("ticketSnapshotStatus", "NOT_FROZEN")),
		"eligible_ticket_count": maxi(0, int(raw.get("eligibleTicketCount", 0))),
		"commitment_hash": str(raw.get("commitmentHash", "Awaiting backend publication")),
		"seed_commitment": str(raw.get("seedCommitment", "Awaiting backend publication")),
		"seed_reveal": str(raw.get("seedReveal", "Pending draw closure")),
		"winner_verification": str(raw.get("winnerVerification", "PENDING")),
		"draw_timestamp_wat": str(raw.get("drawTimestampWat", "Pending")),
		"settlement_reference": str(raw.get("settlementReference", "Not yet settled")),
		"is_mock": bool(raw.get("isMock", true)),
	}


static func format_trc(amount: int) -> String:
	var neg: bool = amount < 0
	var s: String = str(absi(amount))
	var out: String = ""
	var count: int = 0
	for i in range(s.length() - 1, -1, -1):
		if count > 0 and count % 3 == 0:
			out = "," + out
		out = s[i] + out
		count += 1
	return ("-" if neg else "") + out + " TRC"


static func format_countdown(total_seconds: int) -> String:
	var sec: int = maxi(0, total_seconds)
	var h: int = sec / 3600
	var m: int = (sec % 3600) / 60
	var s: int = sec % 60
	return "%02d:%02d:%02d" % [h, m, s]

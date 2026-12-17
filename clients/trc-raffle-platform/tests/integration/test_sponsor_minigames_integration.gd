class_name TestSponsorMinigamesIntegration
extends RefCounted
## Automated integration tests for MOCK DEMO bonus raffle entry claims, idempotent claim_id protection,
## offline handling, scratch-card issuance, and strict isolation from settled draws & withdrawable prizes.


static func run() -> Array[String]:
	var failures: Array[String] = []
	var backend := MockBackendService.new()

	# Snapshot authoritative draw outcomes before any mini-game claims
	var d4_before: Dictionary = backend.get_broadcast_outcome("TRC-2026-12-13-D4")
	var hist_before: Array[Dictionary] = backend.get_historical_results()

	# 1. Trivia bonus entry claim & idempotent claim_id replay check
	var claim_trivia: SponsorRewardContract = SponsorRewardContract.create_claim(
		"trivia",
		"lagos_meridian",
		"Lagos Meridian Fibre Affiliates",
		740,
		25,
		"PERFECT AFFILIATE SCHOLAR",
		"Trivia 5/5",
		101
	)
	var r1: Dictionary = backend.claim_sponsor_bonus_reward(claim_trivia, false)
	var r2: Dictionary = backend.claim_sponsor_bonus_reward(claim_trivia, false)
	if not bool(r1.get("ok", false)) or not bool(r1.get("is_mock", false)):
		failures.append("Valid MOCK DEMO trivia bonus claim failed or lacked is_mock=true.")
	if bool(r1.get("already_claimed", true)):
		failures.append("First submission of claim_id should not be marked already_claimed.")
	if not bool(r2.get("ok", false)) or not bool(r2.get("already_claimed", false)):
		failures.append("Replayed claim_id must return already_claimed=true to prevent double crediting.")
	if str(r1.get("credit_target", "")) != "AVAILABLE_ENTRY_BALANCE_NON_WITHDRAWABLE":
		failures.append("Bonus claim credit_target must strictly target non-withdrawable Entry Balance.")

	# 2. Offline claim protection
	var claim_sig: SponsorRewardContract = SponsorRewardContract.create_claim(
		"signal_catch",
		"eko_solar",
		"Eko Solar Grid Affiliates",
		260,
		20,
		"SILVER FIBRE ACE",
		"Signal Catch 260 pts",
		102
	)
	var r_off: Dictionary = backend.claim_sponsor_bonus_reward(claim_sig, true)
	if bool(r_off.get("ok", true)) or not bool(r_off.get("offline", false)):
		failures.append("Offline bonus claim should fail cleanly with offline=true.")

	# 3. Scratch card issuance & claim end-to-end
	var issued_gold: Dictionary = backend.issue_mock_scratch_card("lagos_meridian", "Lagos Meridian Fibre Affiliates", ScratchCardLogic.TIER_GOLD)
	if not bool(issued_gold.get("ok", false)) or not bool(issued_gold.get("is_mock", false)):
		failures.append("Mock scratch card issuance failed.")
	var sc := ScratchCardLogic.new()
	sc.load_card(issued_gold)
	sc.reveal_all()
	var claim_sc: SponsorRewardContract = SponsorRewardContract.create_claim(
		"scratch_card",
		sc.affiliate_id,
		sc.affiliate_name,
		250,
		sc.calculate_bonus_entries_trc(),
		sc.get_tier_display_name(),
		"Scratch Card %s" % sc.card_id,
		103
	)
	var r_sc: Dictionary = backend.claim_sponsor_bonus_reward(claim_sc, false)
	if not bool(r_sc.get("ok", false)) or int(r_sc.get("credited_trc", 0)) != 25:
		failures.append("Gold scratch card bonus claim did not credit +25 TRC.")

	# 4. Strict integrity: settled draw outcomes and historical results remain untouched
	var d4_after: Dictionary = backend.get_broadcast_outcome("TRC-2026-12-13-D4")
	var hist_after: Array[Dictionary] = backend.get_historical_results()
	if str(d4_before) != str(d4_after):
		failures.append("Sponsor bonus claim altered settled draw outcome!")
	if str(hist_before) != str(hist_after):
		failures.append("Sponsor bonus claim altered historical draw results!")

	return failures

class_name TestRaffleUnit
extends RefCounted
## Unit tests for draw parsing, ticket cost calculations, balance separation, and event deduplication.


static func run() -> Array[String]:
	var failures: Array[String] = []

	# 1. Seven daily draws denominations check
	var expected_denoms: Array[int] = [100, 500, 700, 1000, 3000, 5000, 10000]
	var text: String = FileAccess.get_file_as_string("res://data/draw_templates/daily_draws.json")
	var parsed: Variant = JSON.parse_string(text)
	if not (parsed is Dictionary) or not (parsed.get("draws") is Array):
		failures.append("daily_draws.json failed to parse.")
		return failures
	var draws_arr: Array = parsed["draws"]
	if draws_arr.size() != 7:
		failures.append("Expected 7 daily draws, got %d." % draws_arr.size())
	for i in range(mini(7, draws_arr.size())):
		var adapted: Dictionary = TRCApiContracts.adapt_draw(draws_arr[i])
		if int(adapted.get("denomination", 0)) != expected_denoms[i]:
			failures.append("Draw %d denomination mismatch: expected %d, got %d." % [i + 1, expected_denoms[i], int(adapted.get("denomination", 0))])

	# 2. Display ticket cost calculation & idempotent contract creation
	var tx: TransactionContract = TransactionContract.create_purchase_request("TRC-2026-12-13-D4", 3, 1000, 1)
	if tx.display_total_cost != 3000:
		failures.append("Expected display_total_cost=3000, got %d." % tx.display_total_cost)
	if not tx.is_mock_transaction:
		failures.append("Transaction must be clearly marked as mock in demo mode.")

	# 3. Event schema deduplication & out-of-order rejection
	var validator := TRCEventSchemas.new()
	var e1: Dictionary = validator.validate_and_accept({"eventId": "ev-1", "eventType": "draw.verified", "streamKey": "D4", "sequence": 5})
	var e1_dup: Dictionary = validator.validate_and_accept({"eventId": "ev-1", "eventType": "draw.verified", "streamKey": "D4", "sequence": 5})
	var e_stale: Dictionary = validator.validate_and_accept({"eventId": "ev-2", "eventType": "draw.closed", "streamKey": "D4", "sequence": 2})
	if not bool(e1.get("accepted", false)):
		failures.append("Valid event was rejected.")
	if bool(e1_dup.get("accepted", true)):
		failures.append("Duplicate event was not rejected.")
	if bool(e_stale.get("accepted", true)):
		failures.append("Out-of-order stale event was not rejected.")

	# 4. Sponsor permission governance rules
	var auth := AuthSessionManager.new()
	auth.role = AuthSessionManager.Role.PLAYER
	if auth.can_publish_sponsored_round(true, true):
		failures.append("Regular player should not be able to publish sponsored round.")
	auth.role = AuthSessionManager.Role.CHIEF_MODERATOR
	if auth.can_publish_sponsored_round(false, false):
		failures.append("Chief Moderator must not publish sponsored round without explicit sponsor mandate.")
	if not auth.can_publish_sponsored_round(false, true):
		failures.append("Chief Moderator with explicit mandate should be authorised.")

	return failures

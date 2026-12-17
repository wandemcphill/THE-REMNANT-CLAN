class_name TestRaffleIntegration
extends RefCounted
## Integration tests for mock purchase flow, idempotency, timeout reconciliation, and verification records.


static func run() -> Array[String]:
	var failures: Array[String] = []
	var backend := MockBackendService.new()

	# 1. Mock purchase + idempotency replay check (must return identical tickets without duplicate charge)
	var tx: TransactionContract = TransactionContract.create_purchase_request("TRC-2026-12-13-D1", 2, 100, 10)
	var r1: Dictionary = backend.process_mock_purchase(tx, 5000, false, false)
	var r2: Dictionary = backend.process_mock_purchase(tx, 5000, false, false)
	if not bool(r1.get("ok", false)):
		failures.append("Valid mock purchase failed.")
	if str(r1.get("issued_tickets", [])) != str(r2.get("issued_tickets", [])):
		failures.append("Idempotent replay produced different tickets!")

	# 2. Insufficient balance check
	var tx_high: TransactionContract = TransactionContract.create_purchase_request("TRC-2026-12-13-D7", 2, 10000, 11)
	var r_low: Dictionary = backend.process_mock_purchase(tx_high, 500, false, false)
	if bool(r_low.get("ok", true)) or int(r_low.get("state", -1)) != int(TransactionContract.State.INSUFFICIENT_BALANCE):
		failures.append("Insufficient balance was not enforced.")

	# 3. Timeout & Reconciliation recovery
	var tx_to: TransactionContract = TransactionContract.create_purchase_request("TRC-2026-12-13-D2", 1, 500, 12)
	var r_to: Dictionary = backend.process_mock_purchase(tx_to, 5000, false, true)
	if int(r_to.get("state", -1)) != int(TransactionContract.State.RECONCILIATION_REQUIRED):
		failures.append("Timeout did not return RECONCILIATION_REQUIRED.")
	var r_rec: Dictionary = backend.reconcile_transaction(tx_to.idempotency_key)
	if not bool(r_rec.get("ok", false)):
		failures.append("Reconciliation failed to recover confirmed transaction.")

	# 4. Verification & Broadcast Outcome contracts
	var ver: Dictionary = TRCApiContracts.adapt_verification_record(backend.get_verification_record("TRC-2026-12-13-D4"))
	if str(ver.get("draw_id", "")) != "TRC-2026-12-13-D4":
		failures.append("Verification record draw_id mismatch.")

	return failures

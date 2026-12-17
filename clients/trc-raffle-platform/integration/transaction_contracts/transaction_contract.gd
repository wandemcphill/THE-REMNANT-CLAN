class_name TransactionContract
extends RefCounted
## Idempotent ticket purchase transaction contract and state machine.
## Client calculates display totals for convenience only; backend remains authoritative.

enum State {
	READY,
	INSUFFICIENT_BALANCE,
	PROCESSING,
	PENDING_CONFIRMATION,
	SUCCESS,
	FAILED,
	NETWORK_INTERRUPTED,
	RECONCILIATION_REQUIRED,
}

var idempotency_key: String = ""
var transaction_id: String = ""
var draw_id: String = ""
var ticket_quantity: int = 1
var unit_denomination: int = 100
var display_total_cost: int = 100
var state: State = State.READY
var issued_ticket_numbers: Array[String] = []
var receipt_timestamp_wat: String = ""
var status_message: String = ""
var is_mock_transaction: bool = true


static func create_purchase_request(p_draw_id: String, p_qty: int, p_unit_denomination: int, p_seq: int) -> TransactionContract:
	var tx := TransactionContract.new()
	tx.draw_id = p_draw_id
	tx.ticket_quantity = clampi(p_qty, 1, 20)
	tx.unit_denomination = maxi(1, p_unit_denomination)
	tx.display_total_cost = tx.ticket_quantity * tx.unit_denomination
	tx.idempotency_key = "IDEMP-%s-%d-%d" % [p_draw_id, p_seq, Time.get_ticks_msec()]
	tx.transaction_id = "MOCK-TX-%06d" % (100000 + (p_seq * 73 % 899999))
	tx.state = State.READY
	tx.is_mock_transaction = true
	return tx


static func state_label(s: State) -> String:
	match s:
		State.READY:
			return "Ready to Purchase"
		State.INSUFFICIENT_BALANCE:
			return "Insufficient Entry Balance"
		State.PROCESSING:
			return "Processing Request..."
		State.PENDING_CONFIRMATION:
			return "Pending Backend Confirmation"
		State.SUCCESS:
			return "Purchase Confirmed (Mock)"
		State.FAILED:
			return "Purchase Failed"
		State.NETWORK_INTERRUPTED:
			return "Network Interrupted — Do Not Retry Blindly"
		State.RECONCILIATION_REQUIRED:
			return "Reconciliation Required"
		_:
			return "Unknown"


func to_receipt_dict() -> Dictionary:
	return {
		"transaction_id": transaction_id,
		"idempotency_key": idempotency_key,
		"draw_id": draw_id,
		"ticket_quantity": ticket_quantity,
		"unit_denomination": unit_denomination,
		"total_cost": display_total_cost,
		"issued_ticket_numbers": issued_ticket_numbers.duplicate(),
		"timestamp_wat": receipt_timestamp_wat,
		"status": state_label(state),
		"is_mock": is_mock_transaction,
	}

extends Node
## High-level Raffle Platform Coordinator Autoload (RaffleManager).
## Coordinates ticket purchase contracts, deterministic backend outcome delivery, and broadcast triggers.

signal purchase_state_changed(tx: TransactionContract)
signal broadcast_outcome_ready(outcome: Dictionary)
signal reveal_sequence_requested(draw_id: String, winner_position_index: int)
signal celebration_requested(draw_id: String, winner_data: Dictionary)

var _tx_seq: int = 1


func begin_ticket_selection(draw_id: String) -> void:
	ApplicationState.navigate_to("ticket_selection", {"draw_id": draw_id})


func prepare_purchase(draw_id: String, qty: int) -> TransactionContract:
	var draw: Dictionary = ApplicationState.get_draw_by_id(draw_id)
	var denom: int = int(draw.get("denomination", 100))
	_tx_seq += 1
	var tx: TransactionContract = TransactionContract.create_purchase_request(draw_id, qty, denom, _tx_seq)
	if ApplicationState.available_entry_balance < tx.display_total_cost:
		tx.state = TransactionContract.State.INSUFFICIENT_BALANCE
		tx.status_message = "Insufficient Entry Balance (%s required)." % TRCApiContracts.format_trc(tx.display_total_cost)
	ApplicationState.pending_transaction = tx
	purchase_state_changed.emit(tx)
	return tx


func confirm_pending_purchase() -> Dictionary:
	var tx: TransactionContract = ApplicationState.pending_transaction
	if tx == null:
		return {"ok": false, "message": "No pending ticket purchase found."}
	var res: Dictionary = NetworkManager.submit_ticket_purchase(tx)
	purchase_state_changed.emit(tx)
	if bool(res.get("ok", false)):
		AudioController.play_sfx("ui_confirm")
	else:
		AudioController.play_sfx("ui_error")
	return res


func reconcile_current_purchase() -> Dictionary:
	var tx: TransactionContract = ApplicationState.pending_transaction
	if tx == null:
		return {"ok": false, "message": "No pending transaction to reconcile."}
	var res: Dictionary = NetworkManager.reconcile_pending_purchase(tx)
	purchase_state_changed.emit(tx)
	if bool(res.get("ok", false)):
		AudioController.play_sfx("ui_confirm")
	else:
		AudioController.play_sfx("ui_error")
	return res


func request_backend_outcome(draw_id: String) -> Dictionary:
	var outcome: Dictionary = NetworkManager.fetch_broadcast_outcome(draw_id)
	broadcast_outcome_ready.emit(outcome)
	return outcome


func trigger_winner_reveal(draw_id: String, winner_position_index: int = 0) -> void:
	ApplicationState.active_broadcast_draw_id = draw_id
	reveal_sequence_requested.emit(draw_id, winner_position_index)


func trigger_celebration(draw_id: String, winner_data: Dictionary) -> void:
	celebration_requested.emit(draw_id, winner_data)

class_name ScreenPurchaseConfirmation
extends Control
## Screen 5: Purchase Confirmation — Idempotent transaction review, mock confirmation, failure/timeout/reconciliation states.

var _content_box: VBoxContainer


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	RaffleManager.purchase_state_changed.connect(func(_tx: TransactionContract) -> void:
		if visible:
			_build_ui()
	)
	_build_ui()


func on_screen_entered(_params: Dictionary, _studio: BroadcastController) -> void:
	if ApplicationState.pending_transaction == null:
		RaffleManager.prepare_purchase(ApplicationState.selected_draw_id, 1)
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	var tx: TransactionContract = ApplicationState.pending_transaction
	if tx == null:
		_content_box.add_child(TRCUIFactory.make_body("No pending purchase request. Select a draw first.", 15, TRCTheme.COL_AMBER))
		return

	var d: Dictionary = ApplicationState.get_draw_by_id(tx.draw_id)
	_content_box.add_child(TRCUIFactory.make_heading("Confirm Ticket Purchase (Mock Demonstration)", 24, TRCTheme.COL_WHITE))

	var state_col: Color = TRCTheme.COL_GOLD_LIGHT
	match tx.state:
		TransactionContract.State.SUCCESS:
			state_col = TRCTheme.COL_EMERALD
		TransactionContract.State.INSUFFICIENT_BALANCE, TransactionContract.State.FAILED:
			state_col = TRCTheme.COL_CRIMSON
		TransactionContract.State.NETWORK_INTERRUPTED, TransactionContract.State.RECONCILIATION_REQUIRED, TransactionContract.State.PENDING_CONFIRMATION:
			state_col = TRCTheme.COL_AMBER

	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, state_col, 20, 18)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	card.add_child(vb)

	var top_badges := HBoxContainer.new()
	top_badges.add_theme_constant_override("separation", 8)
	top_badges.add_child(TRCUIFactory.make_badge("STATE: " + TransactionContract.state_label(tx.state).to_upper(), state_col))
	top_badges.add_child(TRCUIFactory.make_badge("MOCK TRANSACTION — NOT A REAL PAYMENT", TRCTheme.COL_AMBER))
	vb.add_child(top_badges)

	vb.add_child(TRCUIFactory.make_body("Draw: %s (%s)" % [str(d.get("title", "")), tx.draw_id], 15, TRCTheme.COL_WHITE))
	vb.add_child(TRCUIFactory.make_mono("Transaction ID: %s" % tx.transaction_id, 13, TRCTheme.COL_MUTED))
	vb.add_child(TRCUIFactory.make_mono("Idempotency Key: %s" % tx.idempotency_key, 13, TRCTheme.COL_MUTED))
	vb.add_child(TRCUIFactory.make_mono("Quantity: %d x %s = %s" % [
		tx.ticket_quantity,
		TRCApiContracts.format_trc(tx.unit_denomination),
		TRCApiContracts.format_trc(tx.display_total_cost),
	], 17, TRCTheme.COL_GOLD_LIGHT))

	if not tx.status_message.is_empty():
		vb.add_child(TRCUIFactory.make_body(tx.status_message, 14, state_col))

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 10)

	if tx.state == TransactionContract.State.READY:
		actions.add_child(TRCUIFactory.make_primary_button("Confirm Mock Purchase", func() -> void:
			var res: Dictionary = RaffleManager.confirm_pending_purchase()
			if bool(res.get("ok", false)):
				ApplicationState.navigate_to("ticket_receipt")
			else:
				_build_ui()
		))
	elif tx.state == TransactionContract.State.NETWORK_INTERRUPTED or tx.state == TransactionContract.State.RECONCILIATION_REQUIRED:
		actions.add_child(TRCUIFactory.make_primary_button("Reconcile Transaction Safely", func() -> void:
			var res: Dictionary = RaffleManager.reconcile_current_purchase()
			if bool(res.get("ok", false)):
				ApplicationState.navigate_to("ticket_receipt")
			else:
				_build_ui()
		))
	elif tx.state == TransactionContract.State.SUCCESS:
		actions.add_child(TRCUIFactory.make_primary_button("View Ticket Receipt ->", func() -> void:
			ApplicationState.navigate_to("ticket_receipt")
		))

	actions.add_child(TRCUIFactory.make_secondary_button("Back to Selection", func() -> void:
		ApplicationState.navigate_to("ticket_selection", {"draw_id": tx.draw_id})
	))
	vb.add_child(actions)
	_content_box.add_child(card)

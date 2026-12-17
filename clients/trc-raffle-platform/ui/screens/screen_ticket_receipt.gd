class_name ScreenTicketReceipt
extends Control
## Screen 6: Ticket Receipt — Displays issued mock ticket numbers, transaction ID, and WAT timestamp.

var _content_box: VBoxContainer


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()


func on_screen_entered(_params: Dictionary, _studio: BroadcastController) -> void:
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	var r: Dictionary = ApplicationState.last_receipt
	if r.is_empty() and not ApplicationState.purchase_receipts.is_empty():
		r = ApplicationState.purchase_receipts[0]

	_content_box.add_child(TRCUIFactory.make_heading("Official Ticket Receipt (Mock Demonstration)", 24, TRCTheme.COL_WHITE))

	if r.is_empty():
		_content_box.add_child(TRCUIFactory.make_body("No ticket receipt generated yet in this session. Select a draw to complete a mock purchase.", 15, TRCTheme.COL_MUTED))
		_content_box.add_child(TRCUIFactory.make_primary_button("Browse Seven Daily Draws", func() -> void:
			ApplicationState.navigate_to("seven_draws")
		))
		return

	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_EMERALD, 20, 18)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	card.add_child(vb)

	var b_row := HBoxContainer.new()
	b_row.add_theme_constant_override("separation", 8)
	b_row.add_child(TRCUIFactory.make_badge("ISSUED BY TRC MOCK BACKEND", TRCTheme.COL_EMERALD))
	b_row.add_child(TRCUIFactory.make_badge("DEMONSTRATION RECEIPT ONLY", TRCTheme.COL_AMBER))
	vb.add_child(b_row)

	vb.add_child(TRCUIFactory.make_heading(str(r.get("draw_title", "")), 20, TRCTheme.COL_WHITE))
	vb.add_child(TRCUIFactory.make_mono("Transaction ID: %s" % str(r.get("transaction_id", "")), 14, TRCTheme.COL_GOLD_LIGHT))
	vb.add_child(TRCUIFactory.make_mono("Idempotency Key: %s" % str(r.get("idempotency_key", "")), 13, TRCTheme.COL_MUTED))
	vb.add_child(TRCUIFactory.make_body("Issued At: %s  |  Total Charged: %s" % [
		str(r.get("timestamp_wat", "")),
		TRCApiContracts.format_trc(int(r.get("total_cost", 0))),
	], 14, TRCTheme.COL_WHITE))

	vb.add_child(TRCUIFactory.make_heading("Issued Ticket Numbers", 16, TRCTheme.COL_GOLD_LIGHT))
	var tickets: Variant = r.get("issued_ticket_numbers", [])
	var t_flow := HFlowContainer.new()
	t_flow.add_theme_constant_override("h_separation", 8)
	t_flow.add_theme_constant_override("v_separation", 8)
	if tickets is Array:
		for t in tickets:
			t_flow.add_child(TRCUIFactory.make_badge(str(t), TRCTheme.COL_CYAN))
	vb.add_child(t_flow)

	var cta := HBoxContainer.new()
	cta.add_theme_constant_override("separation", 10)
	cta.add_child(TRCUIFactory.make_primary_button("View My Tickets", func() -> void:
		ApplicationState.navigate_to("my_tickets")
	))
	cta.add_child(TRCUIFactory.make_secondary_button("Enter 3D Broadcast Studio", func() -> void:
		ApplicationState.navigate_to("broadcast_studio")
	))
	vb.add_child(cta)
	_content_box.add_child(card)

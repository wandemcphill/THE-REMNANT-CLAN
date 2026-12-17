class_name ScreenMyHistory
extends Control
## Screen 8: My Raffle History — Personal winning history and mock purchase receipts ledger.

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

	_content_box.add_child(TRCUIFactory.make_heading("My Raffle & Winning History", 24, TRCTheme.COL_WHITE))

	_content_box.add_child(TRCUIFactory.make_heading("Personal Winning History (Withdrawable Prize Credits)", 18, TRCTheme.COL_GOLD_LIGHT))
	for w in ApplicationState.my_winning_history:
		var p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_EMERALD, 16, 12)
		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 6)
		p.add_child(vb)
		var top := HBoxContainer.new()
		top.add_child(TRCUIFactory.make_mono("%s  •  %s" % [str(w.get("ticket_number", "")), str(w.get("prize_position", ""))], 16, TRCTheme.COL_GOLD_LIGHT))
		var sp := Control.new()
		sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		top.add_child(sp)
		top.add_child(TRCUIFactory.make_badge(str(w.get("verification_status", "")), TRCTheme.COL_EMERALD))
		top.add_child(TRCUIFactory.make_badge(str(w.get("settlement_status", "")), TRCTheme.COL_EMERALD))
		vb.add_child(top)
		vb.add_child(TRCUIFactory.make_body("Draw: %s  |  Prize: %s  |  Settled: %s" % [
			str(w.get("draw_id", "")),
			TRCApiContracts.format_trc(int(w.get("prize_amount", 0))),
			str(w.get("settled_timestamp_wat", "")),
		], 14, TRCTheme.COL_WHITE))
		_content_box.add_child(p)

	_content_box.add_child(TRCUIFactory.make_heading("Session Purchase Receipts (%d)" % ApplicationState.purchase_receipts.size(), 18, TRCTheme.COL_CYAN))
	if ApplicationState.purchase_receipts.is_empty():
		_content_box.add_child(TRCUIFactory.make_body("No new mock ticket purchases recorded in this session yet.", 14, TRCTheme.COL_MUTED))
	else:
		for r in ApplicationState.purchase_receipts:
			var rp := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 14, 10)
			var rvb := VBoxContainer.new()
			rvb.add_theme_constant_override("separation", 4)
			rp.add_child(rvb)
			rvb.add_child(TRCUIFactory.make_mono("%s  —  %s (%d ticket(s))" % [
				str(r.get("transaction_id", "")),
				str(r.get("draw_title", "")),
				int(r.get("ticket_quantity", 0)),
			], 14, TRCTheme.COL_WHITE))
			rvb.add_child(TRCUIFactory.make_body("Charged: %s  |  %s  |  %s" % [
				TRCApiContracts.format_trc(int(r.get("total_cost", 0))),
				str(r.get("timestamp_wat", "")),
				str(r.get("status", "")),
			], 12, TRCTheme.COL_MUTED))
			_content_box.add_child(rp)

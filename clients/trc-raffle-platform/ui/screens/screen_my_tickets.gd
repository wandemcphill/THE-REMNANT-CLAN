class_name ScreenMyTickets
extends Control
## Screen 7: My Tickets — Displays all owned tickets with draw metadata, WAT timestamp, and eligibility state.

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

	var hdr := HBoxContainer.new()
	hdr.add_child(TRCUIFactory.make_heading("My Tickets (%d)" % ApplicationState.my_tickets.size(), 24, TRCTheme.COL_WHITE))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hdr.add_child(sp)
	hdr.add_child(TRCUIFactory.make_primary_button("+ Buy More Tickets", func() -> void:
		ApplicationState.navigate_to("seven_draws")
	))
	_content_box.add_child(hdr)

	if ApplicationState.my_tickets.is_empty():
		_content_box.add_child(TRCUIFactory.make_body("You do not hold any active raffle tickets yet.", 15, TRCTheme.COL_MUTED))
		return

	for t in ApplicationState.my_tickets:
		var p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 16, 12)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 14)
		p.add_child(row)

		var left := VBoxContainer.new()
		left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		left.add_theme_constant_override("separation", 4)
		left.add_child(TRCUIFactory.make_mono(str(t.get("ticket_number", "")), 17, TRCTheme.COL_GOLD_LIGHT))
		left.add_child(TRCUIFactory.make_body("%s  •  %s  •  Tx: %s" % [
			str(t.get("draw_title", "")),
			TRCApiContracts.format_trc(int(t.get("denomination", 100))),
			str(t.get("transaction_id", "")),
		], 13, TRCTheme.COL_WHITE))
		left.add_child(TRCUIFactory.make_body("Issued: %s" % str(t.get("purchase_timestamp_wat", "")), 12, TRCTheme.COL_MUTED))
		row.add_child(left)

		var st: String = str(t.get("status", "ACTIVE"))
		row.add_child(TRCUIFactory.make_badge(st.replace("_", " "), TRCTheme.status_colour(st)))
		_content_box.add_child(p)

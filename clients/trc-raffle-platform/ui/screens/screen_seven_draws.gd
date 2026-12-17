class_name ScreenSevenDraws
extends Control
## Screen 2: Seven-Draw Overview — Complete breakdown of all 7 independent daily TRC draws.

var _content_box: VBoxContainer
var _countdown_labels: Dictionary = {}


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()


func on_screen_entered(_params: Dictionary, _studio: BroadcastController) -> void:
	_build_ui()


func _process(_delta: float) -> void:
	if not visible:
		return
	for d in ApplicationState.draws:
		var did: String = str(d.get("draw_id", ""))
		if _countdown_labels.has(did):
			var lbl: Label = _countdown_labels[did]
			if is_instance_valid(lbl):
				var cd: int = int(d.get("countdown_seconds", 0))
				lbl.text = TRCApiContracts.format_countdown(cd) if cd > 0 else "WINDOW CLOSED"


func _build_ui() -> void:
	_countdown_labels.clear()
	for c in _content_box.get_children():
		c.queue_free()

	_content_box.add_child(TRCUIFactory.make_heading("Seven Daily TRC Raffle Draws", 24, TRCTheme.COL_WHITE))
	_content_box.add_child(TRCUIFactory.make_body(
		"Each draw operates independently with its own denomination (100 to 10,000 TRC), schedule in West Africa Time (WAT), eligible ticket pool, prize distribution, verification record, and settlement status.",
		14, TRCTheme.COL_MUTED
	))

	for d in ApplicationState.draws:
		var accent := Color(str(d.get("accent_hex", "#D4AF37")))
		var row_panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, accent, 16, 14)
		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 8)
		row_panel.add_child(vb)

		var hdr := HBoxContainer.new()
		hdr.add_theme_constant_override("separation", 10)
		hdr.add_child(TRCUIFactory.make_badge("DRAW %d" % int(d.get("draw_number", 1)), accent))
		hdr.add_child(TRCUIFactory.make_heading(str(d.get("title", "")), 18, TRCTheme.COL_WHITE))
		var sp := Control.new()
		sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hdr.add_child(sp)
		var st: String = str(d.get("draw_status", "OPEN"))
		hdr.add_child(TRCUIFactory.make_badge(st.replace("_", " "), TRCTheme.status_colour(st)))
		vb.add_child(hdr)

		var metrics := HBoxContainer.new()
		metrics.add_theme_constant_override("separation", 16)
		metrics.add_child(TRCUIFactory.make_mono("Entry: %s" % TRCApiContracts.format_trc(int(d.get("denomination", 100))), 14, accent))
		metrics.add_child(TRCUIFactory.make_mono("Pool: %s" % TRCApiContracts.format_trc(int(d.get("prize_pool", 0))), 14, TRCTheme.COL_GOLD_LIGHT))
		metrics.add_child(TRCUIFactory.make_body("Participants: %d  |  Tickets: %d/%d" % [
			int(d.get("eligible_participants", 0)),
			int(d.get("ticket_quantity", 0)),
			int(d.get("max_tickets", 1000)),
		], 13, TRCTheme.COL_MUTED, false))
		var sp2 := Control.new()
		sp2.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		metrics.add_child(sp2)
		var cd_lbl := TRCUIFactory.make_mono(TRCApiContracts.format_countdown(int(d.get("countdown_seconds", 0))), 15, TRCTheme.COL_CYAN)
		_countdown_labels[str(d.get("draw_id", ""))] = cd_lbl
		metrics.add_child(cd_lbl)
		vb.add_child(metrics)

		var sched := HBoxContainer.new()
		sched.add_theme_constant_override("separation", 12)
		sched.add_child(TRCUIFactory.make_body("Schedule: %s  (%s - %s)  |  Verification: %s  |  Settlement: %s" % [
			str(d.get("draw_date", "")),
			str(d.get("open_time_wat", "")),
			str(d.get("close_time_wat", "")),
			str(d.get("verification_status", "")),
			str(d.get("settlement_status", "")),
		], 12, TRCTheme.COL_MUTED))
		vb.add_child(sched)

		var actions := HBoxContainer.new()
		actions.add_theme_constant_override("separation", 10)
		var did: String = str(d.get("draw_id", ""))
		actions.add_child(TRCUIFactory.make_secondary_button("Draw Details", func() -> void:
			ApplicationState.navigate_to("draw_details", {"draw_id": did})
		))
		if st == "OPEN" or st == "CLOSING_SOON":
			actions.add_child(TRCUIFactory.make_primary_button("Select Tickets", func() -> void:
				RaffleManager.begin_ticket_selection(did)
			))
		if st == "BROADCASTING":
			actions.add_child(TRCUIFactory.make_primary_button("Open 3D Broadcast", func() -> void:
				ApplicationState.navigate_to("broadcast_studio", {"draw_id": did})
			))
		actions.add_child(TRCUIFactory.make_secondary_button("Verification Record", func() -> void:
			ApplicationState.navigate_to("draw_verification", {"draw_id": did})
		))
		vb.add_child(actions)
		_content_box.add_child(row_panel)

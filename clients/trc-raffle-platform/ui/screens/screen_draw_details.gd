class_name ScreenDrawDetails
extends Control
## Screen 3: Individual Draw Details — Complete draw configuration, prize tiers, WAT timetable, and entry actions.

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

	var d: Dictionary = ApplicationState.get_selected_draw()
	if d.is_empty():
		_content_box.add_child(TRCUIFactory.make_body("No draw selected.", 16, TRCTheme.COL_AMBER))
		return

	var accent := Color(str(d.get("accent_hex", "#D4AF37")))
	var st: String = str(d.get("draw_status", "OPEN"))
	var did: String = str(d.get("draw_id", ""))

	var nav_row := HBoxContainer.new()
	nav_row.add_child(TRCUIFactory.make_secondary_button("<- All 7 Draws", func() -> void:
		ApplicationState.navigate_to("seven_draws")
	))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nav_row.add_child(sp)
	nav_row.add_child(TRCUIFactory.make_badge(did, accent))
	nav_row.add_child(TRCUIFactory.make_badge(st.replace("_", " "), TRCTheme.status_colour(st)))
	_content_box.add_child(nav_row)

	_content_box.add_child(TRCUIFactory.make_heading(str(d.get("title", "")), 26, TRCTheme.COL_WHITE))
	_content_box.add_child(TRCUIFactory.make_body(str(d.get("description", "")), 14, TRCTheme.COL_MUTED))

	# Metrics Grid
	var stats := HBoxContainer.new()
	stats.add_theme_constant_override("separation", 12)
	stats.add_child(TRCUIFactory.make_stat_tile("Entry Denomination", TRCApiContracts.format_trc(int(d.get("denomination", 100))), accent))
	stats.add_child(TRCUIFactory.make_stat_tile("Current Prize Pool", TRCApiContracts.format_trc(int(d.get("prize_pool", 0))), TRCTheme.COL_GOLD_LIGHT))
	stats.add_child(TRCUIFactory.make_stat_tile("Eligible Participants", str(int(d.get("eligible_participants", 0))), TRCTheme.COL_WHITE))
	stats.add_child(TRCUIFactory.make_stat_tile("Tickets Issued", "%d / %d" % [int(d.get("ticket_quantity", 0)), int(d.get("max_tickets", 1000))], TRCTheme.COL_CYAN))
	_content_box.add_child(stats)

	# Split Details Panel: Schedule & Integrity | Prize Distribution
	var split := HBoxContainer.new()
	split.add_theme_constant_override("separation", 14)

	var left_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 16, 14)
	left_p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var lvb := VBoxContainer.new()
	lvb.add_theme_constant_override("separation", 8)
	left_p.add_child(lvb)
	lvb.add_child(TRCUIFactory.make_heading("Schedule & Integrity (WAT)", 18, TRCTheme.COL_GOLD_LIGHT))
	lvb.add_child(TRCUIFactory.make_body("Draw Date: %s" % str(d.get("draw_date", "")), 14, TRCTheme.COL_WHITE))
	lvb.add_child(TRCUIFactory.make_body("Opening Time: %s" % str(d.get("open_time_wat", "")), 14, TRCTheme.COL_WHITE))
	lvb.add_child(TRCUIFactory.make_body("Closing Time: %s" % str(d.get("close_time_wat", "")), 14, TRCTheme.COL_WHITE))
	lvb.add_child(TRCUIFactory.make_body("Verification Status: %s" % str(d.get("verification_status", "")), 14, TRCTheme.status_colour(str(d.get("verification_status", "")))))
	lvb.add_child(TRCUIFactory.make_body("Settlement Status: %s" % str(d.get("settlement_status", "")), 14, TRCTheme.status_colour(str(d.get("settlement_status", "")))))
	split.add_child(left_p)

	var right_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_GOLD, 16, 14)
	right_p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var rvb := VBoxContainer.new()
	rvb.add_theme_constant_override("separation", 8)
	right_p.add_child(rvb)
	rvb.add_child(TRCUIFactory.make_heading("Prize Distribution (%d Winners)" % int(d.get("winner_quantity", 3)), 18, TRCTheme.COL_GOLD_LIGHT))
	var dist: Variant = d.get("prize_distribution", [])
	if dist is Array:
		for tier in dist:
			if tier is Dictionary:
				var row := HBoxContainer.new()
				row.add_child(TRCUIFactory.make_body("%s (%d%%)" % [str(tier.get("label", "")), int(tier.get("share_percent", 0))], 14, TRCTheme.COL_WHITE, false))
				var sp2 := Control.new()
				sp2.size_flags_horizontal = Control.SIZE_EXPAND_FILL
				row.add_child(sp2)
				row.add_child(TRCUIFactory.make_mono(TRCApiContracts.format_trc(int(tier.get("amount", 0))), 15, TRCTheme.COL_GOLD_LIGHT))
				rvb.add_child(row)
	split.add_child(right_p)
	_content_box.add_child(split)

	# CTA Bar
	var cta := HBoxContainer.new()
	cta.add_theme_constant_override("separation", 12)
	if st == "OPEN" or st == "CLOSING_SOON":
		cta.add_child(TRCUIFactory.make_primary_button("Proceed to Ticket Selection ->", func() -> void:
			RaffleManager.begin_ticket_selection(did)
		))
	else:
		cta.add_child(TRCUIFactory.make_primary_button("Open 3D Wheel Presentation", func() -> void:
			ApplicationState.navigate_to("wheel_presentation", {"draw_id": did})
		))
	cta.add_child(TRCUIFactory.make_secondary_button("Inspect Verification Record", func() -> void:
		ApplicationState.navigate_to("draw_verification", {"draw_id": did})
	))
	_content_box.add_child(cta)

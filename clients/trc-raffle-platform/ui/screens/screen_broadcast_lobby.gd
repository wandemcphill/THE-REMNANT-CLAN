class_name ScreenBroadcastLobby
extends Control
## Screen 9: Live Broadcast Lobby — WAT broadcast schedule, active Studio A feed entry, and spectator links.

var _content_box: VBoxContainer


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()


func on_screen_entered(_params: Dictionary, studio: BroadcastController) -> void:
	if studio != null:
		studio.switch_camera("wide_studio")
		studio.set_lighting_mood("broadcast")
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	_content_box.add_child(TRCUIFactory.make_heading("Live Broadcast Lobby — TRC Studio A", 24, TRCTheme.COL_WHITE))

	var live_card := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_CYAN, 20, 18)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	live_card.add_child(vb)

	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 10)
	top.add_child(TRCUIFactory.make_badge("ON AIR  •  STUDIO A", TRCTheme.COL_CRIMSON))
	top.add_child(TRCUIFactory.make_badge("%d VIEWERS" % ApplicationState.live_viewer_count, TRCTheme.COL_CYAN))
	top.add_child(TRCUIFactory.make_badge("WAT BROADCAST", TRCTheme.COL_GOLD))
	vb.add_child(top)

	vb.add_child(TRCUIFactory.make_heading("Now Broadcasting: Draw 4 — TRC Prime-Time 1,000 TRC Draw", 21, TRCTheme.COL_WHITE))
	vb.add_child(TRCUIFactory.make_body(
		"Host Tunde is live at the central broadcast podium. Ticket snapshot is frozen (1,150 eligible tickets) and backend verification is confirmed. Choose how you wish to experience the broadcast:",
		14, TRCTheme.COL_MUTED
	))

	var btns := HBoxContainer.new()
	btns.add_theme_constant_override("separation", 10)
	btns.add_child(TRCUIFactory.make_primary_button("Enter 3D Studio", func() -> void:
		ApplicationState.navigate_to("broadcast_studio")
	))
	btns.add_child(TRCUIFactory.make_secondary_button("3D Wheel Close-Up", func() -> void:
		ApplicationState.navigate_to("wheel_presentation", {"draw_id": "TRC-2026-12-13-D4"})
	))
	btns.add_child(TRCUIFactory.make_secondary_button("Watch Winner Reveal", func() -> void:
		ApplicationState.navigate_to("winner_reveal", {"draw_id": "TRC-2026-12-13-D4"})
	))
	btns.add_child(TRCUIFactory.make_secondary_button("Join Spectator Chat", func() -> void:
		ApplicationState.navigate_to("spectator_chat")
	))
	vb.add_child(btns)
	_content_box.add_child(live_card)

	_content_box.add_child(TRCUIFactory.make_heading("Tonight's Studio Broadcast Schedule (WAT)", 18, TRCTheme.COL_GOLD_LIGHT))
	for d in ApplicationState.draws:
		var row_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 14, 10)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		row_p.add_child(row)
		row.add_child(TRCUIFactory.make_mono(str(d.get("close_time_wat", "")), 14, TRCTheme.COL_GOLD_LIGHT))
		row.add_child(TRCUIFactory.make_body("Draw %d: %s (%s)" % [
			int(d.get("draw_number", 1)),
			str(d.get("title", "")),
			TRCApiContracts.format_trc(int(d.get("denomination", 100))),
		], 14, TRCTheme.COL_WHITE, false))
		var sp := Control.new()
		sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(sp)
		var st: String = str(d.get("draw_status", "OPEN"))
		row.add_child(TRCUIFactory.make_badge(st.replace("_", " "), TRCTheme.status_colour(st)))
		_content_box.add_child(row_p)

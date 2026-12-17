class_name ScreenAdminBroadcast
extends Control
## Screen 20: Administrative Broadcast Control — Permission-aware 3D studio director console & diagnostics viewer.

var _content_box: VBoxContainer
var _studio: BroadcastController = null
var _led_input: LineEdit = null


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()


func on_screen_entered(_params: Dictionary, studio: BroadcastController) -> void:
	_studio = studio
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	_content_box.add_child(TRCUIFactory.make_heading("Administrative Broadcast Control Console", 24, TRCTheme.COL_WHITE))

	if not ApplicationState.auth.can_control_broadcast():
		var lock_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_AMBER, 20, 18)
		var lvb := VBoxContainer.new()
		lvb.add_theme_constant_override("separation", 10)
		lock_p.add_child(lvb)
		lvb.add_child(TRCUIFactory.make_badge("BROADCAST DIRECTOR ACCESS REQUIRED", TRCTheme.COL_AMBER))
		lvb.add_child(TRCUIFactory.make_primary_button("Switch Demo Session to Administrator", func() -> void:
			ApplicationState.auth.simulate_refresh_session(AuthSessionManager.Role.ADMIN)
			ApplicationState.state_updated.emit()
			_build_ui()
		))
		_content_box.add_child(lock_p)
		return

	# Lighting & Camera Director
	var dir_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_GOLD, 16, 14)
	var dvb := VBoxContainer.new()
	dvb.add_theme_constant_override("separation", 10)
	dir_p.add_child(dvb)
	dvb.add_child(TRCUIFactory.make_heading("Studio Lighting & Camera Director", 18, TRCTheme.COL_GOLD_LIGHT))

	var mood_row := HBoxContainer.new()
	mood_row.add_theme_constant_override("separation", 8)
	for mood in ["broadcast", "suspense", "reveal", "celebration"]:
		var m_val: String = mood
		mood_row.add_child(TRCUIFactory.make_secondary_button("Mood: " + m_val.capitalize(), func() -> void:
			if _studio != null:
				_studio.set_lighting_mood(m_val)
		))
	dvb.add_child(mood_row)

	var led_row := HBoxContainer.new()
	led_row.add_theme_constant_override("separation", 8)
	_led_input = LineEdit.new()
	_led_input.placeholder_text = "Update 3D Central LED Wall Headline..."
	_led_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	led_row.add_child(_led_input)
	led_row.add_child(TRCUIFactory.make_primary_button("Push to 3D LED Wall", func() -> void:
		if _studio != null and _led_input != null and not _led_input.text.strip_edges().is_empty():
			_studio.set_led_content("TRC STUDIO A DIRECTOR", _led_input.text.strip_edges().to_upper(), "LIVE BROADCAST FEED")
	))
	dvb.add_child(led_row)

	var trigger_row := HBoxContainer.new()
	trigger_row.add_theme_constant_override("separation", 10)
	trigger_row.add_child(TRCUIFactory.make_primary_button("Cue 3D Studio View", func() -> void:
		ApplicationState.navigate_to("broadcast_studio")
	))
	trigger_row.add_child(TRCUIFactory.make_secondary_button("Cue Winner Reveal (D4)", func() -> void:
		ApplicationState.navigate_to("winner_reveal", {"draw_id": "TRC-2026-12-13-D4"})
	))
	trigger_row.add_child(TRCUIFactory.make_secondary_button("Fire Pyrotechnics Test", func() -> void:
		if _studio != null:
			_studio.trigger_celebration_fx()
			AudioController.play_sfx("fanfare")
	))
	dvb.add_child(trigger_row)
	_content_box.add_child(dir_p)

	# Structured Diagnostics Log Viewer
	var log_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 16, 14)
	var lvb2 := VBoxContainer.new()
	lvb2.add_theme_constant_override("separation", 4)
	log_p.add_child(lvb2)
	lvb2.add_child(TRCUIFactory.make_heading("Structured Client Diagnostics (PII Redacted)", 16, TRCTheme.COL_CYAN))
	for entry in ErrorHandler.get_recent_logs(12):
		lvb2.add_child(TRCUIFactory.make_mono(
			"[%s] [%s/%s] %s" % [
				str(entry.get("timestamp", "")),
				str(entry.get("level", "")),
				str(entry.get("category", "")),
				str(entry.get("message", "")),
			],
			11, TRCTheme.COL_MUTED
		))
	_content_box.add_child(log_p)

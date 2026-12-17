class_name SettingsModal
extends ColorRect
## Settings, Audio Mixer, Graphics Quality, Accessibility, Role & Network Simulation Modal.

signal closed()

var _body_box: VBoxContainer


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	color = Color(0.02, 0.04, 0.09, 0.78)
	process_mode = Node.PROCESS_MODE_ALWAYS
	_build_modal()


func _build_modal() -> void:
	for c in get_children():
		c.queue_free()

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(center)

	var panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_GOLD, 22, 18)
	panel.custom_minimum_size = Vector2(640, 480)
	center.add_child(panel)

	var outer_vb := VBoxContainer.new()
	outer_vb.add_theme_constant_override("separation", 10)
	panel.add_child(outer_vb)

	var hdr := HBoxContainer.new()
	hdr.add_child(TRCUIFactory.make_heading("Platform Settings, Audio & Diagnostics", 20, TRCTheme.COL_GOLD_LIGHT))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hdr.add_child(sp)
	hdr.add_child(TRCUIFactory.make_secondary_button("Close", func() -> void:
		visible = false
		closed.emit()
	))
	outer_vb.add_child(hdr)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	outer_vb.add_child(scroll)

	_body_box = VBoxContainer.new()
	_body_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_body_box.add_theme_constant_override("separation", 12)
	scroll.add_child(_body_box)

	# Audio Controls
	_body_box.add_child(TRCUIFactory.make_heading("Audio Mixer", 16, TRCTheme.COL_WHITE))
	_add_slider("Master Volume", AudioController.master_volume, func(v: float) -> void: AudioController.set_master_volume(v))
	_add_slider("Music Volume", AudioController.music_volume, func(v: float) -> void: AudioController.set_music_volume(v))
	_add_slider("Effects Volume", AudioController.effects_volume, func(v: float) -> void: AudioController.set_effects_volume(v))
	_add_slider("Voice Volume", AudioController.voice_volume, func(v: float) -> void: AudioController.set_voice_volume(v))

	# Graphics Quality
	_body_box.add_child(TRCUIFactory.make_heading("Graphics Quality (Android & Desktop)", 16, TRCTheme.COL_WHITE))
	var gfx_row := HBoxContainer.new()
	gfx_row.add_theme_constant_override("separation", 8)
	for lvl in ["Low", "Medium", "High", "Ultra"]:
		var l_val: String = lvl
		var b: Button = TRCUIFactory.make_primary_button(l_val, func() -> void: pass) if AppConfig.graphics_quality == l_val else TRCUIFactory.make_secondary_button(l_val, func() -> void:
			AppConfig.apply_graphics_quality(l_val)
			_build_modal()
		)
		gfx_row.add_child(b)
	_body_box.add_child(gfx_row)

	# Timezone & Accessibility
	_body_box.add_child(TRCUIFactory.make_heading("Time Display & Accessibility", 16, TRCTheme.COL_WHITE))
	var acc_row := HBoxContainer.new()
	acc_row.add_theme_constant_override("separation", 8)
	acc_row.add_child(TRCUIFactory.make_secondary_button("Timezone: %s (Toggle)" % AppConfig.timezone_mode, func() -> void:
		AppConfig.set_timezone_mode("UTC" if AppConfig.timezone_mode == "WAT" else "WAT")
		_build_modal()
	))
	acc_row.add_child(TRCUIFactory.make_secondary_button("Reduced Motion: %s" % ("ON" if AppConfig.reduced_motion else "OFF"), func() -> void:
		AppConfig.set_reduced_motion(not AppConfig.reduced_motion)
		_build_modal()
	))
	_body_box.add_child(acc_row)

	# Demo Session Role & Network Resilience Simulators
	_body_box.add_child(TRCUIFactory.make_heading("QA Testing: Role & Network Recovery Simulation", 16, TRCTheme.COL_AMBER))
	var qa_row := HBoxContainer.new()
	qa_row.add_theme_constant_override("separation", 8)
	qa_row.add_child(TRCUIFactory.make_secondary_button("Role: Player", func() -> void:
		ApplicationState.auth.simulate_refresh_session(AuthSessionManager.Role.PLAYER)
		ApplicationState.state_updated.emit()
		_build_modal()
	))
	qa_row.add_child(TRCUIFactory.make_secondary_button("Role: Admin", func() -> void:
		ApplicationState.auth.simulate_refresh_session(AuthSessionManager.Role.ADMIN)
		ApplicationState.state_updated.emit()
		_build_modal()
	))
	qa_row.add_child(TRCUIFactory.make_secondary_button("Offline: %s" % ("ON" if NetworkManager.simulate_offline_mode else "OFF"), func() -> void:
		NetworkManager.set_simulated_offline(not NetworkManager.simulate_offline_mode)
		_build_modal()
	))
	qa_row.add_child(TRCUIFactory.make_secondary_button("Tx Timeout: %s" % ("ON" if NetworkManager.simulate_timeout_mode else "OFF"), func() -> void:
		NetworkManager.set_simulated_timeout(not NetworkManager.simulate_timeout_mode)
		_build_modal()
	))
	_body_box.add_child(qa_row)

	_body_box.add_child(TRCUIFactory.make_mono(
		"Version: %s (%s)  |  Env: %s  |  Min API: %s" % [
			AppConfig.APP_VERSION,
			AppConfig.BUILD_IDENTIFIER,
			str(AppConfig.get_environment_profile().get("name", "")),
			AppConfig.MIN_BACKEND_API_VERSION,
		],
		11, TRCTheme.COL_MUTED
	))


func _add_slider(label_text: String, initial_val: float, on_change: Callable) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	var lbl := TRCUIFactory.make_body(label_text, 13, TRCTheme.COL_MUTED)
	lbl.custom_minimum_size = Vector2(140, 0)
	row.add_child(lbl)
	var slider := HSlider.new()
	slider.min_value = 0.0
	slider.max_value = 1.0
	slider.step = 0.05
	slider.value = initial_val
	slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	slider.value_changed.connect(func(v: float) -> void:
		if on_change.is_valid():
			on_change.call(v)
	)
	row.add_child(slider)
	_body_box.add_child(row)

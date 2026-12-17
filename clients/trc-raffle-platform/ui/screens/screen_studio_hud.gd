class_name ScreenStudioHUD
extends Control
## Screen 10: 3D Broadcast Studio — Authentic Nigerian prime-time TV broadcast HUD overlay
## with live corner bug, 11 virtual camera presets (including VIP Spectator Lounge),
## interactive VIP emoji reaction bursts, Nigerian TV host commentary cues,
## and a live scrolling verified winner leaderboard ticker docked at the bottom.

var _studio: BroadcastController = null
var _cam_label: Label = null
var _winner_ticker: WinnerTickerBar = null
var _reaction_overlay: VIPReactionOverlay = null
var _vip_badge: PanelContainer = null
var _cam_buttons: Dictionary = {}
var _active_cam_id: String = "main_stage"
var _last_welcome_ms: int = -30000


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_hud()


func on_screen_entered(_params: Dictionary, studio: BroadcastController) -> void:
	_studio = studio
	if _studio != null:
		_studio.switch_camera("main_stage")
		_studio.set_lighting_mood("broadcast")
		_studio.set_host_state("SPEAKING")
		_set_active_camera_ui("main_stage", "02 Stage")
	if _winner_ticker != null:
		_winner_ticker.refresh_from_state()
	# Play Nigerian TV host studio welcome voiceover with cooldown to avoid rapid tab spam
	var now_ms: int = Time.get_ticks_msec()
	if now_ms - _last_welcome_ms > 20000:
		_last_welcome_ms = now_ms
		AudioController.play_voice("studio_welcome")


func get_winner_ticker() -> WinnerTickerBar:
	return _winner_ticker


func _build_hud() -> void:
	var is_touch: bool = DisplayServer.is_touchscreen_available()

	# Floating emoji reaction overlay (purely passive, renders behind HUD buttons)
	_reaction_overlay = VIPReactionOverlay.new()
	add_child(_reaction_overlay)

	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_theme_constant_override("margin_left", 14)
	margin.add_theme_constant_override("margin_right", 14)
	margin.add_theme_constant_override("margin_top", 10)
	margin.add_theme_constant_override("margin_bottom", 10)
	add_child(margin)

	var root_vb := VBoxContainer.new()
	root_vb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root_vb.add_theme_constant_override("separation", 6)
	margin.add_child(root_vb)

	# Authentic Nigerian Prime-Time TV Top Broadcast Bug
	var top_bar := HBoxContainer.new()
	top_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_bar.add_theme_constant_override("separation", 8)
	top_bar.add_child(TRCUIFactory.make_badge("LIVE  •  TRC HD", TRCTheme.COL_CRIMSON))
	top_bar.add_child(TRCUIFactory.make_badge("LAGOS STUDIO A", TRCTheme.COL_GOLD))
	top_bar.add_child(TRCUIFactory.make_badge("%d WATCHING" % ApplicationState.live_viewer_count, TRCTheme.COL_CYAN))
	_vip_badge = TRCUIFactory.make_badge("VIP LOUNGE", TRCTheme.COL_GOLD_LIGHT)
	_vip_badge.visible = false
	top_bar.add_child(_vip_badge)
	_cam_label = TRCUIFactory.make_mono("CAM 02: Stage", 13, TRCTheme.COL_GOLD_LIGHT)
	top_bar.add_child(_cam_label)
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_bar.add_child(sp)
	top_bar.add_child(TRCUIFactory.make_primary_button("Launch Winner Reveal", func() -> void:
		ApplicationState.navigate_to("winner_reveal", {"draw_id": ApplicationState.active_broadcast_draw_id})
	))
	top_bar.add_child(TRCUIFactory.make_secondary_button("3D Wheel ->", func() -> void:
		ApplicationState.navigate_to("wheel_presentation", {"draw_id": ApplicationState.active_broadcast_draw_id})
	))
	root_vb.add_child(top_bar)

	var mid_sp := Control.new()
	mid_sp.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid_sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root_vb.add_child(mid_sp)

	# Bottom sleek glass camera, host & VIP emoji reaction switcher dock
	var dock := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_BORDER, 12, 8)
	var dvb := VBoxContainer.new()
	dvb.add_theme_constant_override("separation", 6)
	dock.add_child(dvb)

	var cam_row := HFlowContainer.new()
	cam_row.add_theme_constant_override("h_separation", 4)
	cam_row.add_theme_constant_override("v_separation", 4)
	var cam_presets: Array[Array] = [
		["wide_studio", "01 Wide"],
		["main_stage", "02 Stage"],
		["wheel_closeup", "03 Wheel"],
		["wheel_side", "04 Side"],
		["host_cam", "05 Host"],
		["led_display", "06 LED"],
		["audience_cam", "07 Crowd"],
		["ticket_presentation", "08 Ticket"],
		["winner_reveal", "09 Reveal"],
		["celebration", "10 Pyro"],
		["vip_lounge", "11 VIP Lounge"],
	]
	for item in cam_presets:
		var cid: String = str(item[0])
		var clbl: String = str(item[1])
		var b := TRCUIFactory.make_secondary_button(clbl, func() -> void:
			if _studio != null:
				_studio.switch_camera(cid)
			_set_active_camera_ui(cid, clbl)
		)
		b.add_theme_font_size_override("font_size", 15 if is_touch else 12)
		b.custom_minimum_size = Vector2(92 if cid == "vip_lounge" else 72, 42 if is_touch else 26)
		cam_row.add_child(b)
		_cam_buttons[cid] = b
	dvb.add_child(cam_row)

	# Host Pose + VIP Spectator Emoji Reactions row
	var controls_row := HFlowContainer.new()
	controls_row.add_theme_constant_override("h_separation", 5)
	controls_row.add_theme_constant_override("v_separation", 4)

	controls_row.add_child(TRCUIFactory.make_body("Host:", 12, TRCTheme.COL_GOLD_LIGHT, false))
	for pose in ["Idle", "Greeting", "Speaking", "Excitement", "Announcement", "Celebration"]:
		var p_name: String = pose
		var hb := TRCUIFactory.make_secondary_button(p_name, func() -> void:
			if _studio != null:
				_studio.set_host_state(p_name)
		)
		hb.add_theme_font_size_override("font_size", 15 if is_touch else 12)
		hb.custom_minimum_size = Vector2(64, 40 if is_touch else 26)
		controls_row.add_child(hb)

	var cue_btn := TRCUIFactory.make_secondary_button("Host Callout", func() -> void:
		AudioController.play_voice("draw_opening")
		if _studio != null:
			_studio.set_host_state("ANNOUNCEMENT")
	)
	cue_btn.add_theme_font_size_override("font_size", 15 if is_touch else 12)
	cue_btn.custom_minimum_size = Vector2(88, 40 if is_touch else 26)
	controls_row.add_child(cue_btn)

	# Interactive VIP Spectator Lounge Emoji Reactions (purely presentational)
	controls_row.add_child(TRCUIFactory.make_body("VIP:", 12, TRCTheme.COL_CYAN, false))
	for choice in VIPReactionOverlay.REACTION_CHOICES:
		var emoji: String = str(choice[0])
		var rlabel: String = str(choice[1])
		var rcol: Color = choice[2] as Color
		var rb := TRCUIFactory.make_secondary_button(emoji, func() -> void:
			_trigger_vip_emoji_reaction(emoji, rlabel, rcol)
		)
		rb.tooltip_text = "VIP Reaction: %s" % rlabel
		rb.custom_minimum_size = Vector2(46 if is_touch else 36, 42 if is_touch else 26)
		controls_row.add_child(rb)

	dvb.add_child(controls_row)
	root_vb.add_child(dock)

	# Live Scrolling Verified Winner Leaderboard Ticker docked cleanly at the bottom
	_winner_ticker = WinnerTickerBar.new()
	root_vb.add_child(_winner_ticker)


func _set_active_camera_ui(cam_id: String, cam_label_text: String) -> void:
	_active_cam_id = cam_id
	if _cam_label != null:
		_cam_label.text = "CAM " + cam_label_text
	if _vip_badge != null:
		_vip_badge.visible = (cam_id == "vip_lounge")
	for cid in _cam_buttons.keys():
		var btn: Button = _cam_buttons[cid] as Button
		if btn != null:
			btn.add_theme_color_override("font_color", TRCTheme.COL_GOLD_LIGHT if cid == cam_id else TRCTheme.COL_WHITE)


func _trigger_vip_emoji_reaction(emoji: String, _label: String, accent: Color) -> void:
	## Triggers floating HUD emoji burst + 3D VIP Lounge golden shimmer without altering raffle state.
	if _reaction_overlay != null:
		_reaction_overlay.spawn_reaction_burst(emoji, accent, 4)
	if _studio != null:
		_studio.trigger_vip_reaction_fx(emoji)

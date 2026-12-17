class_name ScreenSpectatorChat
extends Control
## Screen 17: Spectator Chat — Live studio chat, reactions, and stickers without interfering with raffle authority.

var _chat_box: VBoxContainer
var _input: LineEdit
var _reaction_lbl: Label
var _studio: BroadcastController = null
var _reaction_overlay: VIPReactionOverlay = null


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_hud()
	ApplicationState.spectator_chat_added.connect(func(_m: Dictionary) -> void: _refresh_chat())


func on_screen_entered(_params: Dictionary, studio: BroadcastController) -> void:
	_studio = studio
	if _studio != null:
		_studio.switch_camera("vip_lounge")
		_studio.set_host_state("SPEAKING")
	_refresh_chat()


func _build_hud() -> void:
	_reaction_overlay = VIPReactionOverlay.new()
	add_child(_reaction_overlay)

	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_theme_constant_override("margin_left", 16)
	margin.add_theme_constant_override("margin_right", 16)
	margin.add_theme_constant_override("margin_top", 12)
	margin.add_theme_constant_override("margin_bottom", 14)
	add_child(margin)

	var hbox := HBoxContainer.new()
	hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_child(hbox)

	var left_sp := Control.new()
	left_sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hbox.add_child(left_sp)

	var chat_panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_CYAN, 14, 12)
	chat_panel.custom_minimum_size = Vector2(390, 0)
	hbox.add_child(chat_panel)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	chat_panel.add_child(vb)

	var hdr := HBoxContainer.new()
	hdr.add_child(TRCUIFactory.make_heading("VIP Lounge & Spectator Chat", 17, TRCTheme.COL_WHITE))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hdr.add_child(sp)
	hdr.add_child(TRCUIFactory.make_badge("%d LIVE" % ApplicationState.live_viewer_count, TRCTheme.COL_CYAN))
	vb.add_child(hdr)

	var cam_toggle_row := HBoxContainer.new()
	cam_toggle_row.add_theme_constant_override("separation", 6)
	var vip_btn := TRCUIFactory.make_secondary_button("VIP Lounge Cam", func() -> void:
		if _studio != null:
			_studio.switch_camera("vip_lounge")
	)
	vip_btn.custom_minimum_size = Vector2(126, 28)
	cam_toggle_row.add_child(vip_btn)
	var aud_btn := TRCUIFactory.make_secondary_button("Audience Cam", func() -> void:
		if _studio != null:
			_studio.switch_camera("audience_cam")
	)
	aud_btn.custom_minimum_size = Vector2(116, 28)
	cam_toggle_row.add_child(aud_btn)
	vb.add_child(cam_toggle_row)

	vb.add_child(TRCUIFactory.make_body("Spectator engagement cannot alter draw outcomes or ticket ledgers.", 11, TRCTheme.COL_MUTED))

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_chat_box = VBoxContainer.new()
	_chat_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_chat_box.add_theme_constant_override("separation", 6)
	scroll.add_child(_chat_box)
	vb.add_child(scroll)

	_reaction_lbl = TRCUIFactory.make_mono("VIP Emoji Reactions Ready", 12, TRCTheme.COL_GOLD_LIGHT)
	vb.add_child(_reaction_lbl)

	var react_row := HBoxContainer.new()
	react_row.add_theme_constant_override("separation", 6)
	for choice in VIPReactionOverlay.REACTION_CHOICES:
		var emoji: String = str(choice[0])
		var rlabel: String = str(choice[1])
		var rcol: Color = choice[2] as Color
		var b := TRCUIFactory.make_secondary_button("%s %s" % [emoji, rlabel], func() -> void:
			ApplicationState.add_spectator_chat(ApplicationState.auth.public_display_name, "Reacted %s (%s)" % [emoji, rlabel], "REACTION")
			_reaction_lbl.text = "Sent VIP reaction: %s %s" % [emoji, rlabel]
			if _reaction_overlay != null:
				_reaction_overlay.spawn_reaction_burst(emoji, rcol, 4)
			if _studio != null:
				_studio.trigger_vip_reaction_fx(emoji)
		)
		b.custom_minimum_size = Vector2(82, 32)
		react_row.add_child(b)
	vb.add_child(react_row)

	var send_row := HBoxContainer.new()
	send_row.add_theme_constant_override("separation", 6)
	_input = LineEdit.new()
	_input.placeholder_text = "Write a studio message..."
	_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_input.text_submitted.connect(func(_t: String) -> void: _send_msg())
	send_row.add_child(_input)
	var send_btn := TRCUIFactory.make_primary_button("Send", _send_msg)
	send_btn.custom_minimum_size = Vector2(74, 34)
	send_row.add_child(send_btn)
	vb.add_child(send_row)

	_refresh_chat()


func _send_msg() -> void:
	if _input == null:
		return
	var txt: String = _input.text.strip_edges()
	if txt.is_empty():
		return
	_input.text = ""
	ApplicationState.add_spectator_chat(ApplicationState.auth.public_display_name, txt, "SPECTATOR")
	AudioController.play_sfx("ui_click")


func _refresh_chat() -> void:
	if _chat_box == null:
		return
	for c in _chat_box.get_children():
		c.queue_free()
	for m in ApplicationState.spectator_chat_messages:
		var line := TRCUIFactory.make_body(
			"[%s] %s: %s" % [str(m.get("time_wat", "")), str(m.get("sender", "")), str(m.get("text", ""))],
			13, TRCTheme.COL_GOLD_LIGHT if str(m.get("badge", "")) == "HOST" else TRCTheme.COL_WHITE
		)
		_chat_box.add_child(line)

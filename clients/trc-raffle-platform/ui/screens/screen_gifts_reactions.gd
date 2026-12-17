class_name ScreenGiftsReactions
extends Control
## Screen 18: Gifts and Reactions — Triggers 3D sparkling host shout-out particle bursts for validated TRC player IDs (Mock).

var _feed_box: VBoxContainer
var _selected_recipient_id: String = "TRC-HOST-001"
var _selected_recipient_name: String = "StudioHost_Tunde"
var _recipient_lbl: Label


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_hud()
	ApplicationState.gift_event_received.connect(func(_g: Dictionary) -> void: _refresh_feed())


func on_screen_entered(_params: Dictionary, studio: BroadcastController) -> void:
	if studio != null:
		studio.switch_camera("host_cam")
		studio.set_host_state("GREETING")
	_refresh_feed()


func _build_hud() -> void:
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

	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hbox.add_child(sp)

	var panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_GOLD, 16, 14)
	panel.custom_minimum_size = Vector2(430, 0)
	hbox.add_child(panel)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	panel.add_child(vb)

	vb.add_child(TRCUIFactory.make_heading("Studio Gifts & Shout-Outs (Mock)", 19, TRCTheme.COL_GOLD_LIGHT))
	vb.add_child(TRCUIFactory.make_body(
		"Gifts are bound to verified TRC Player IDs and validated by the backend. Triggering a mock gift below activates the 3D Studio sparkling host shout-out particle burst.",
		12, TRCTheme.COL_MUTED
	))

	_recipient_lbl = TRCUIFactory.make_mono("Recipient: StudioHost_Tunde (TRC-HOST-001)", 13, TRCTheme.COL_CYAN)
	vb.add_child(_recipient_lbl)

	var rec_row := HBoxContainer.new()
	rec_row.add_theme_constant_override("separation", 6)
	var recipients: Array[Array] = [
		["TRC-HOST-001", "StudioHost_Tunde"],
		["TRC-PLY-10422", "Oluwaseun_D***"],
		["TRC-AFF-20810", "Amara_TRC"],
	]
	for rec in recipients:
		var rid: String = str(rec[0])
		var rname: String = str(rec[1])
		var b := TRCUIFactory.make_secondary_button(rname, func() -> void:
			_selected_recipient_id = rid
			_selected_recipient_name = rname
			_recipient_lbl.text = "Recipient: %s (%s)" % [rname, rid]
		)
		b.custom_minimum_size = Vector2(110, 32)
		rec_row.add_child(b)
	vb.add_child(rec_row)

	var gift_grid := GridContainer.new()
	gift_grid.columns = 2
	gift_grid.add_theme_constant_override("h_separation", 8)
	gift_grid.add_theme_constant_override("v_separation", 8)
	var gifts: Array[Array] = [
		["Gold Studio Crown", "Mock Gift"],
		["Spotlight Salute", "Mock Gift"],
		["Brass Fanfare Hit", "Mock Gift"],
		["Affiliate Star Burst", "Mock Gift"],
	]
	for g in gifts:
		var gname: String = str(g[0])
		var gval: String = str(g[1])
		gift_grid.add_child(TRCUIFactory.make_primary_button(gname, func() -> void:
			ApplicationState.add_mock_gift_event(
				ApplicationState.auth.player_id,
				_selected_recipient_id,
				_selected_recipient_name,
				gname,
				gval
			)
		))
	vb.add_child(gift_grid)

	vb.add_child(TRCUIFactory.make_heading("Recent Gift Events", 15, TRCTheme.COL_WHITE))
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_feed_box = VBoxContainer.new()
	_feed_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_feed_box.add_theme_constant_override("separation", 6)
	scroll.add_child(_feed_box)
	vb.add_child(scroll)


func _refresh_feed() -> void:
	if _feed_box == null:
		return
	for c in _feed_box.get_children():
		c.queue_free()
	if ApplicationState.recent_gifts.is_empty():
		_feed_box.add_child(TRCUIFactory.make_body("Send a mock studio gift above to see the 3D host shout-out burst!", 13, TRCTheme.COL_MUTED))
		return
	for g in ApplicationState.recent_gifts:
		_feed_box.add_child(TRCUIFactory.make_body(
			"[%s] %s -> %s (%s) [MOCK]" % [
				str(g.get("timestamp_wat", "")),
				str(g.get("gift_name", "")),
				str(g.get("recipient_name", "")),
				str(g.get("recipient_player_id", "")),
			],
			12, TRCTheme.COL_GOLD_LIGHT
		))

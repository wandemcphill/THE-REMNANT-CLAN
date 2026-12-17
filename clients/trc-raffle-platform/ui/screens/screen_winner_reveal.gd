class_name ScreenWinnerReveal
extends Control
## Screen 12: Cinematic Winner Reveal — 16-step television reveal HUD with privacy-protected winner display
## and strict separation of Selected / Verification Pending / Verified / Settlement Pending / Prize Credited.

var _studio: BroadcastController = null
var _draw_id: String = "TRC-2026-12-13-D4"
var _position_idx: int = 0
var _step_lbl: Label = null
var _winner_card: PanelContainer = null
var _winner_vbox: VBoxContainer = null


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_hud()


func on_screen_entered(params: Dictionary, studio: BroadcastController) -> void:
	_studio = studio
	if params.has("draw_id"):
		_draw_id = str(params["draw_id"])
	if _studio != null:
		_studio.switch_camera("main_stage")
		if not _studio.reveal_controller.reveal_step_changed.is_connected(_on_step_changed):
			_studio.reveal_controller.reveal_step_changed.connect(_on_step_changed)
		if not _studio.reveal_controller.reveal_completed.is_connected(_on_reveal_completed):
			_studio.reveal_controller.reveal_completed.connect(_on_reveal_completed)


func _build_hud() -> void:
	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_theme_constant_override("margin_left", 16)
	margin.add_theme_constant_override("margin_right", 16)
	margin.add_theme_constant_override("margin_top", 12)
	margin.add_theme_constant_override("margin_bottom", 14)
	add_child(margin)

	var vb := VBoxContainer.new()
	vb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_child(vb)

	var top_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_GOLD, 14, 10)
	var thb := HBoxContainer.new()
	thb.add_theme_constant_override("separation", 10)
	top_p.add_child(thb)
	thb.add_child(TRCUIFactory.make_badge("CINEMATIC WINNER REVEAL", TRCTheme.COL_GOLD))
	_step_lbl = TRCUIFactory.make_mono("Ready — Select Prize Position and Launch Reveal Sequence", 14, TRCTheme.COL_WHITE)
	_step_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	thb.add_child(_step_lbl)
	vb.add_child(top_p)

	var sp := Control.new()
	sp.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	vb.add_child(sp)

	# Revealed Winner Lower-Third Card (hidden until step 9)
	_winner_card = TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_GOLD_LIGHT, 18, 14)
	_winner_card.visible = false
	_winner_vbox = VBoxContainer.new()
	_winner_vbox.add_theme_constant_override("separation", 6)
	_winner_card.add_child(_winner_vbox)
	vb.add_child(_winner_card)

	# Bottom Director Controls
	var dock := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_BORDER, 14, 10)
	var dhb := HBoxContainer.new()
	dhb.add_theme_constant_override("separation", 10)
	dock.add_child(dhb)
	dhb.add_child(TRCUIFactory.make_body("Prize Tier:", 13, TRCTheme.COL_MUTED, false))
	for tier_idx in range(3):
		var ti: int = tier_idx
		var lbl: String = ["1st Prize", "2nd Prize", "3rd Prize"][ti]
		dhb.add_child(TRCUIFactory.make_secondary_button(lbl, func() -> void:
			_position_idx = ti
			if _step_lbl != null:
				_step_lbl.text = "Selected %s for %s — Ready to Reveal" % [lbl, _draw_id]
		))
	var sp2 := Control.new()
	sp2.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dhb.add_child(sp2)
	dhb.add_child(TRCUIFactory.make_primary_button("Launch 16-Step Winner Reveal", func() -> void:
		_winner_card.visible = false
		RaffleManager.trigger_winner_reveal(_draw_id, _position_idx)
	))
	dhb.add_child(TRCUIFactory.make_secondary_button("Celebration Stage ->", func() -> void:
		ApplicationState.navigate_to("winner_celebration", {"draw_id": _draw_id})
	))
	vb.add_child(dock)


func _on_step_changed(step_num: int, title: String, detail: Dictionary) -> void:
	if _step_lbl != null:
		_step_lbl.text = "STEP %02d/16  •  %s" % [step_num, title]
	if step_num >= 9 and detail.has("winning_ticket_id"):
		_populate_winner_card(detail)


func _on_reveal_completed(winner_data: Dictionary) -> void:
	_populate_winner_card(winner_data)


func _populate_winner_card(w: Dictionary) -> void:
	for c in _winner_vbox.get_children():
		c.queue_free()
	var ver_st: String = str(w.get("verification_status", "VERIFICATION_PENDING"))
	var set_st: String = str(w.get("settlement_status", "SETTLEMENT_PENDING"))

	var b_row := HBoxContainer.new()
	b_row.add_theme_constant_override("separation", 8)
	b_row.add_child(TRCUIFactory.make_badge(str(w.get("position_label", "1st Prize")).to_upper(), TRCTheme.COL_GOLD))
	b_row.add_child(TRCUIFactory.make_badge("VERIFICATION: " + ver_st, TRCTheme.status_colour(ver_st)))
	b_row.add_child(TRCUIFactory.make_badge("SETTLEMENT: " + set_st, TRCTheme.status_colour(set_st)))
	_winner_vbox.add_child(b_row)

	_winner_vbox.add_child(TRCUIFactory.make_heading(
		"%s  —  %s" % [str(w.get("public_display_name", "Anonymous Participant")), TRCApiContracts.format_trc(int(w.get("prize_amount", 0)))],
		24, TRCTheme.COL_GOLD_LIGHT
	))
	_winner_vbox.add_child(TRCUIFactory.make_mono("Winning Ticket: %s  (Privacy-Protected Public Display Name Only)" % str(w.get("winning_ticket_id", "")), 14, TRCTheme.COL_WHITE))
	_winner_vbox.add_child(TRCUIFactory.make_body(
		"Note: Completing the broadcast reveal does not automatically mark a prize as paid. Only the TRC backend confirms final settlement into the winner's Withdrawable Prize Balance.",
		12, TRCTheme.COL_MUTED
	))
	_winner_card.visible = true

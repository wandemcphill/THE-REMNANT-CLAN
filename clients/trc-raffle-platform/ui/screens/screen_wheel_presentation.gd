class_name ScreenWheelPresentation
extends Control
## Screen 11: 3D Wheel Presentation — Deterministic wheel presentation strictly driven by backend-supplied winnerIndex.

var _studio: BroadcastController = null
var _draw_id: String = "TRC-2026-12-13-D4"
var _outcome_lbl: Label = null
var _status_lbl: Label = null
var _current_outcome: Dictionary = {}


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_hud()


func on_screen_entered(params: Dictionary, studio: BroadcastController) -> void:
	_studio = studio
	if params.has("draw_id"):
		_draw_id = str(params["draw_id"])
	else:
		_draw_id = ApplicationState.active_broadcast_draw_id
	_current_outcome = RaffleManager.request_backend_outcome(_draw_id)
	if _studio != null:
		_studio.switch_camera("wheel_closeup")
		_studio.set_lighting_mood("broadcast")
		if not _studio.wheel_controller.spin_completed.is_connected(_on_spin_done):
			_studio.wheel_controller.spin_completed.connect(_on_spin_done)
	_refresh_labels()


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

	# Top authority banner
	var top_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_GOLD, 14, 10)
	var tvb := VBoxContainer.new()
	tvb.add_theme_constant_override("separation", 4)
	top_p.add_child(tvb)
	tvb.add_child(TRCUIFactory.make_heading("3D Wheel Presentation — Backend-Authoritative Mode", 18, TRCTheme.COL_GOLD_LIGHT))
	tvb.add_child(TRCUIFactory.make_body(
		"The 3D wheel NEVER selects a winner. It deterministically animates to the backend-supplied winnerIndex and produces the exact same stop segment on every replay.",
		13, TRCTheme.COL_WHITE
	))
	vb.add_child(top_p)

	var sp := Control.new()
	sp.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	vb.add_child(sp)

	# Bottom wheel controls & backend payload readout
	var dock := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_BORDER, 16, 12)
	var dvb := VBoxContainer.new()
	dvb.add_theme_constant_override("separation", 8)
	dock.add_child(dvb)

	_outcome_lbl = TRCUIFactory.make_mono("Backend Payload: Loading...", 13, TRCTheme.COL_CYAN, true)
	dvb.add_child(_outcome_lbl)
	_status_lbl = TRCUIFactory.make_body("Ready to present backend-supplied outcome.", 13, TRCTheme.COL_MUTED)
	dvb.add_child(_status_lbl)

	var draw_row := HBoxContainer.new()
	draw_row.add_theme_constant_override("separation", 6)
	for d in ApplicationState.draws:
		var did: String = str(d.get("draw_id", ""))
		var b := TRCUIFactory.make_secondary_button("D%d (%d)" % [int(d.get("draw_number", 1)), int(d.get("denomination", 100))], func() -> void:
			_draw_id = did
			_current_outcome = RaffleManager.request_backend_outcome(_draw_id)
			_refresh_labels()
		)
		b.custom_minimum_size = Vector2(84, 32)
		draw_row.add_child(b)
	dvb.add_child(draw_row)

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 10)
	actions.add_child(TRCUIFactory.make_primary_button("Present Backend Outcome (Spin)", func() -> void:
		if _studio != null and not _studio.wheel_controller.is_spinning:
			_status_lbl.text = "Animating deterministically to backend winnerIndex #%d..." % int(_current_outcome.get("winner_index", 0))
			_studio.spin_wheel_deterministic(_current_outcome)
	))
	actions.add_child(TRCUIFactory.make_secondary_button("Replay Same Outcome", func() -> void:
		if _studio != null and not _studio.wheel_controller.is_spinning:
			_status_lbl.text = "Replaying identical settled backend outcome (winnerIndex #%d)..." % int(_current_outcome.get("winner_index", 0))
			_studio.spin_wheel_deterministic(_current_outcome)
	))
	actions.add_child(TRCUIFactory.make_secondary_button("Wheel Side Angle", func() -> void:
		if _studio != null:
			_studio.switch_camera("wheel_side")
	))
	actions.add_child(TRCUIFactory.make_secondary_button("Wheel Close-Up", func() -> void:
		if _studio != null:
			_studio.switch_camera("wheel_closeup")
	))
	dvb.add_child(actions)
	vb.add_child(dock)


func _refresh_labels() -> void:
	if _outcome_lbl == null:
		return
	var idx: int = int(_current_outcome.get("winner_index", 0))
	_outcome_lbl.text = "drawId: %s  |  winnerIndex: %d (Segment %02d)  |  ticket: %s  |  verification: %s  |  settlement: %s" % [
		str(_current_outcome.get("draw_id", _draw_id)),
		idx,
		idx + 1,
		str(_current_outcome.get("winning_ticket_id", "")),
		str(_current_outcome.get("verification_status", "")),
		str(_current_outcome.get("settlement_status", "")),
	]


func _on_spin_done(res: Dictionary) -> void:
	if _status_lbl != null:
		var idx: int = int(res.get("winner_index", 0))
		_status_lbl.text = "Stopped precisely at Backend Segment %02d (winnerIndex=%d). Prize settlement remains subject to backend confirmation." % [idx + 1, idx]

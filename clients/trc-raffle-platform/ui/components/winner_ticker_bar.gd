class_name WinnerTickerBar
extends PanelContainer
## Live scrolling winner leaderboard ticker bar docked at the bottom of the 3D Broadcast Studio HUD.
##
## Strictly presentational:
## - Reads verified historical results from ApplicationState.historical_results
##   plus newly revealed/settled winners from RaffleManager.celebration_requested.
## - Never invents or mutates settled outcomes, and respects privacy-protected display names.
## - Uses a single clipped _draw() canvas so scrolling is sub-pixel smooth with zero off-screen Control nodes.
## - Respects AppConfig.reduced_motion by switching from continuous horizontal scrolling
##   to a calm stepped presentation.

@export var scroll_speed_px: float = 68.0
@export var reduced_motion_step_seconds: float = 4.5
@export var jackpot_highlight_threshold_trc: int = 500000

var _ticker_canvas: Control = null
var _reduced_label: Label = null
var _badge_label: Label = null

var _entries: Array[Dictionary] = []
var _entry_keys: Dictionary = {}
var _scroll_x: float = 0.0
var _strip_width: float = 0.0
var _reduced_timer: float = 0.0
var _reduced_idx: int = 0


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_apply_bar_style()
	_build_layout()
	refresh_from_state()

	if not RaffleManager.celebration_requested.is_connected(_on_celebration_requested):
		RaffleManager.celebration_requested.connect(_on_celebration_requested)
	if not NetworkManager.state_refreshed.is_connected(refresh_from_state):
		NetworkManager.state_refreshed.connect(refresh_from_state)
	if not AppConfig.config_changed.is_connected(_on_config_changed):
		AppConfig.config_changed.connect(_on_config_changed)


func _exit_tree() -> void:
	if RaffleManager.celebration_requested.is_connected(_on_celebration_requested):
		RaffleManager.celebration_requested.disconnect(_on_celebration_requested)
	if NetworkManager.state_refreshed.is_connected(refresh_from_state):
		NetworkManager.state_refreshed.disconnect(refresh_from_state)
	if AppConfig.config_changed.is_connected(_on_config_changed):
		AppConfig.config_changed.disconnect(_on_config_changed)


func _apply_bar_style() -> void:
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.022, 0.048, 0.112, 0.94)
	sb.border_color = TRCTheme.COL_GOLD
	sb.border_width_top = 2
	sb.border_width_bottom = 1
	sb.border_width_left = 1
	sb.border_width_right = 1
	sb.set_corner_radius_all(6)
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 5
	sb.content_margin_bottom = 5
	add_theme_stylebox_override("panel", sb)


func _build_layout() -> void:
	var is_touch: bool = DisplayServer.is_touchscreen_available()
	custom_minimum_size = Vector2(0, 42 if is_touch else 34)

	var root_row := HBoxContainer.new()
	root_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root_row.add_theme_constant_override("separation", 10)
	root_row.alignment = BoxContainer.ALIGNMENT_CENTER
	add_child(root_row)

	# Left broadcast ticker badge
	var badge_panel := PanelContainer.new()
	badge_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bsb := TRCTheme.make_stylebox(Color(0.83, 0.69, 0.22, 0.20), TRCTheme.COL_GOLD, 1, 4, 8, 2)
	badge_panel.add_theme_stylebox_override("panel", bsb)
	_badge_label = Label.new()
	_badge_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_badge_label.text = "LIVE TICKER  •  RECENT WINNERS"
	_badge_label.add_theme_font_override("font", TRCTheme.get_bold_font())
	_badge_label.add_theme_font_size_override("font_size", 13 if is_touch else 11)
	_badge_label.add_theme_color_override("font_color", TRCTheme.COL_GOLD_LIGHT)
	badge_panel.add_child(_badge_label)
	root_row.add_child(badge_panel)

	# Single clipped Control canvas for sub-pixel smooth ticker rendering (zero off-screen Control nodes)
	_ticker_canvas = Control.new()
	_ticker_canvas.clip_contents = true
	_ticker_canvas.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ticker_canvas.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_ticker_canvas.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_ticker_canvas.custom_minimum_size = Vector2(160, 26 if is_touch else 22)
	_ticker_canvas.draw.connect(_on_canvas_draw)
	root_row.add_child(_ticker_canvas)

	# Reduced-motion static/stepped readout
	_reduced_label = Label.new()
	_reduced_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_reduced_label.visible = false
	_reduced_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_reduced_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_reduced_label.add_theme_font_override("font", TRCTheme.get_mono_font())
	_reduced_label.add_theme_font_size_override("font_size", 14 if is_touch else 12)
	_reduced_label.add_theme_color_override("font_color", TRCTheme.COL_WHITE)
	_reduced_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_ticker_canvas.add_child(_reduced_label)


func refresh_from_state() -> void:
	## Loads verified historical winners from ApplicationState without altering source data.
	var results: Array[Dictionary] = ApplicationState.historical_results
	for rec in results:
		_add_winner_entry({
			"winner_name": str(rec.get("public_winner_name", "Anonymous Participant")),
			"draw_id": str(rec.get("draw_id", "")),
			"ticket_id": str(rec.get("winning_ticket_number", "")),
			"prize_amount": int(rec.get("prize_amount", 0)),
			"prize_position": str(rec.get("prize_position", "1st Prize")),
			"verification_status": str(rec.get("verification_status", "VERIFIED")),
			"settlement_status": str(rec.get("settlement_status", "PRIZE_CREDITED")),
			"denomination": int(rec.get("denomination", 0)),
		}, false)
	_recompute_strip_width()
	_sync_motion_mode()


func push_settled_winner(draw_id: String, winner_data: Dictionary) -> void:
	## Prepends a newly revealed or settled backend winner to the live ticker.
	var display_name: String = str(winner_data.get("public_display_name", winner_data.get("public_winner_name", "")))
	if display_name.is_empty():
		display_name = "Anonymous Participant"
	var ticket_id: String = str(winner_data.get("winning_ticket_id", winner_data.get("winning_ticket_number", "")))
	var draw_info: Dictionary = ApplicationState.get_draw_by_id(draw_id)
	var denom: int = int(draw_info.get("denomination", winner_data.get("denomination", 0)))
	_add_winner_entry({
		"winner_name": display_name,
		"draw_id": draw_id,
		"ticket_id": ticket_id,
		"prize_amount": int(winner_data.get("prize_amount", 0)),
		"prize_position": str(winner_data.get("position_label", winner_data.get("prize_position", "1st Prize"))),
		"verification_status": str(winner_data.get("verification_status", "VERIFIED")),
		"settlement_status": str(winner_data.get("settlement_status", "SETTLEMENT_PENDING")),
		"denomination": denom,
		"is_new_live": true,
	}, true)
	_recompute_strip_width()
	_sync_motion_mode()


func get_entry_count() -> int:
	return _entries.size()


func _add_winner_entry(entry: Dictionary, prepend: bool) -> void:
	var key: String = "%s|%s|%s" % [
		str(entry.get("draw_id", "")),
		str(entry.get("ticket_id", "")),
		str(entry.get("winner_name", "")),
	]
	if _entry_keys.has(key):
		return
	_entry_keys[key] = true
	if prepend:
		_entries.push_front(entry)
	else:
		_entries.append(entry)


func _short_draw_label(draw_id: String, denomination: int) -> String:
	var code: String = draw_id.right(2) if draw_id.length() >= 2 else draw_id
	if denomination > 0:
		return "%s • %s" % [code, TRCApiContracts.format_trc(denomination)]
	return draw_id


func _format_reduced_motion_line(item: Dictionary) -> String:
	var prize_amt: int = int(item.get("prize_amount", 0))
	var tag: String = "★ TOP PRIZE" if prize_amt >= jackpot_highlight_threshold_trc else str(item.get("verification_status", "VERIFIED"))
	var draw_short: String = _short_draw_label(str(item.get("draw_id", "")), int(item.get("denomination", 0)))
	return "[%s]  %s  •  %s  •  Won %s" % [
		tag,
		str(item.get("winner_name", "Anonymous")),
		draw_short,
		TRCApiContracts.format_trc(prize_amt),
	]


func _recompute_strip_width() -> void:
	var is_touch: bool = DisplayServer.is_touchscreen_available()
	var font_sz: int = 14 if is_touch else 12
	var badge_sz: int = 11 if is_touch else 10
	var f_bold: Font = TRCTheme.get_bold_font()
	var f_reg: Font = TRCTheme.get_regular_font()
	var f_mono: Font = TRCTheme.get_mono_font()
	var total: float = 0.0
	for item in _entries:
		var badge_txt: String = _entry_badge_text(item)
		if not badge_txt.is_empty():
			total += f_bold.get_string_size(badge_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, badge_sz).x + 18.0
		var name_txt: String = str(item.get("winner_name", "Anonymous"))
		total += f_bold.get_string_size(name_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz).x + 8.0
		var draw_short: String = _short_draw_label(str(item.get("draw_id", "")), int(item.get("denomination", 0)))
		if not draw_short.is_empty():
			total += f_reg.get_string_size("(%s)" % draw_short, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz).x + 8.0
		var prize_amt: int = int(item.get("prize_amount", 0))
		if prize_amt > 0:
			total += f_mono.get_string_size(TRCApiContracts.format_trc(prize_amt), HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz).x + 8.0
		total += 34.0
	_strip_width = maxf(total, 640.0)


func _entry_badge_text(item: Dictionary) -> String:
	var prize_amt: int = int(item.get("prize_amount", 0))
	if bool(item.get("is_new_live", false)):
		return "NEW"
	if prize_amt >= jackpot_highlight_threshold_trc:
		return "★ TOP PRIZE"
	if str(item.get("verification_status", "")).to_upper() == "VERIFIED":
		return "VERIFIED"
	return ""


func _entry_badge_color(item: Dictionary) -> Color:
	var prize_amt: int = int(item.get("prize_amount", 0))
	if bool(item.get("is_new_live", false)):
		return TRCTheme.COL_EMERALD
	if prize_amt >= jackpot_highlight_threshold_trc:
		return TRCTheme.COL_GOLD
	return TRCTheme.COL_CYAN


func _on_canvas_draw() -> void:
	if AppConfig.reduced_motion or _ticker_canvas == null or _entries.is_empty():
		return
	var vp_w: float = _ticker_canvas.size.x
	var vp_h: float = _ticker_canvas.size.y
	if vp_w <= 1.0 or vp_h <= 1.0:
		return
	var is_touch: bool = DisplayServer.is_touchscreen_available()
	var font_sz: int = 14 if is_touch else 12
	var badge_sz: int = 11 if is_touch else 10
	var f_bold: Font = TRCTheme.get_bold_font()
	var f_reg: Font = TRCTheme.get_regular_font()
	var f_mono: Font = TRCTheme.get_mono_font()
	var baseline_y: float = (vp_h + float(font_sz) * 0.72) * 0.5
	var badge_baseline_y: float = (vp_h + float(badge_sz) * 0.72) * 0.5
	var pill_h: float = float(badge_sz) + 6.0
	var pill_y: float = (vp_h - pill_h) * 0.5

	# Draw two copies seamlessly side-by-side
	for copy_idx in range(2):
		var x: float = _scroll_x + float(copy_idx) * _strip_width
		if x > vp_w + 40.0 or x + _strip_width < -40.0:
			continue
		for item in _entries:
			var prize_amt: int = int(item.get("prize_amount", 0))
			var is_top: bool = prize_amt >= jackpot_highlight_threshold_trc
			var badge_txt: String = _entry_badge_text(item)
			if not badge_txt.is_empty():
				var bw: float = f_bold.get_string_size(badge_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, badge_sz).x + 10.0
				var accent: Color = _entry_badge_color(item)
				var rect := Rect2(x, pill_y, bw, pill_h)
				_ticker_canvas.draw_rect(rect, Color(accent.r, accent.g, accent.b, 0.18), true)
				_ticker_canvas.draw_rect(rect, accent, false, 1.0)
				_ticker_canvas.draw_string(f_bold, Vector2(x + 5.0, badge_baseline_y), badge_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, badge_sz, accent)
				x += bw + 8.0

			var name_txt: String = str(item.get("winner_name", "Anonymous"))
			_ticker_canvas.draw_string(f_bold, Vector2(x, baseline_y), name_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz, TRCTheme.COL_WHITE)
			x += f_bold.get_string_size(name_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz).x + 8.0

			var draw_short: String = _short_draw_label(str(item.get("draw_id", "")), int(item.get("denomination", 0)))
			if not draw_short.is_empty():
				var d_txt: String = "(%s)" % draw_short
				_ticker_canvas.draw_string(f_reg, Vector2(x, baseline_y), d_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz, TRCTheme.COL_MUTED)
				x += f_reg.get_string_size(d_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz).x + 8.0

			if prize_amt > 0:
				var p_txt: String = TRCApiContracts.format_trc(prize_amt)
				var p_col: Color = TRCTheme.COL_GOLD_LIGHT if is_top else TRCTheme.COL_EMERALD
				_ticker_canvas.draw_string(f_mono, Vector2(x, baseline_y), p_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz, p_col)
				x += f_mono.get_string_size(p_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz).x + 8.0

			_ticker_canvas.draw_string(f_bold, Vector2(x + 6.0, baseline_y), "◆", HORIZONTAL_ALIGNMENT_LEFT, -1, font_sz - 1, Color(0.83, 0.69, 0.22, 0.65))
			x += 34.0


func _sync_motion_mode() -> void:
	var reduced: bool = AppConfig.reduced_motion
	if _reduced_label != null:
		_reduced_label.visible = reduced
		if reduced and not _entries.is_empty():
			_reduced_idx = _reduced_idx % _entries.size()
			_reduced_label.text = _format_reduced_motion_line(_entries[_reduced_idx])
	if _ticker_canvas != null:
		_ticker_canvas.queue_redraw()


func _process(delta: float) -> void:
	if not is_visible_in_tree():
		return

	if AppConfig.reduced_motion:
		if _reduced_label != null and not _entries.is_empty():
			_reduced_timer += delta
			if _reduced_timer >= reduced_motion_step_seconds:
				_reduced_timer = 0.0
				_reduced_idx = (_reduced_idx + 1) % _entries.size()
				_reduced_label.text = _format_reduced_motion_line(_entries[_reduced_idx])
		return

	if _ticker_canvas == null or _strip_width <= 1.0:
		return

	_scroll_x -= scroll_speed_px * delta
	if _scroll_x <= -_strip_width:
		_scroll_x += _strip_width
	_ticker_canvas.queue_redraw()


func _on_celebration_requested(draw_id: String, winner_data: Dictionary) -> void:
	push_settled_winner(draw_id, winner_data)


func _on_config_changed() -> void:
	_sync_motion_mode()

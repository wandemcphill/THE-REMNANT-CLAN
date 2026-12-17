class_name ScratchCardWidget
extends Control
## Interactive 3x3 Instant-Win Digital Scratch-Card Widget (Gold, Silver, Bronze tiers).
## Supports click/drag or touch-drag across metallic gold foil cells, as well as direct tap-to-reveal.

signal cell_revealed(index: int, revealed_count: int)
signal card_completed(tier: String, bonus_trc: int)

var logic: ScratchCardLogic = ScratchCardLogic.new()
var _is_scratching: bool = false
var _sparkles: Array[Dictionary] = []
var _shimmer_time: float = 0.0
var _completion_emitted: bool = false


func _ready() -> void:
	custom_minimum_size = Vector2(390, 255)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mouse_filter = Control.MOUSE_FILTER_STOP
	clip_contents = true


func load_card(card_payload: Dictionary) -> void:
	logic.load_card(card_payload)
	_is_scratching = false
	_sparkles.clear()
	_completion_emitted = false
	queue_redraw()


func reveal_all_cells() -> void:
	var count: int = logic.reveal_all()
	if count > 0:
		AudioController.play_sfx("gift_burst", 1.08)
		cell_revealed.emit(-1, logic.get_revealed_count())
	_check_and_emit_completion()
	queue_redraw()


func _process(delta: float) -> void:
	_shimmer_time += delta
	for i in range(_sparkles.size() - 1, -1, -1):
		var sp: Dictionary = _sparkles[i]
		sp["life"] = float(sp["life"]) - delta
		sp["pos"] = Vector2(sp["pos"]) + Vector2(sp["vel"]) * delta
		if float(sp["life"]) <= 0.0:
			_sparkles.remove_at(i)
	queue_redraw()


func _gui_input(event: InputEvent) -> void:
	if logic.cells.is_empty():
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		_is_scratching = event.pressed
		if event.pressed:
			_apply_scratch_at(event.position, 1.0)
			accept_event()
	elif event is InputEventMouseMotion and _is_scratching:
		_apply_scratch_at(event.position, 0.55)
		accept_event()
	elif event is InputEventScreenTouch:
		_is_scratching = event.pressed
		if event.pressed:
			_apply_scratch_at(event.position, 1.0)
			accept_event()
	elif event is InputEventScreenDrag:
		_apply_scratch_at(event.position, 0.55)
		accept_event()


func _apply_scratch_at(pos: Vector2, amount: float) -> void:
	var idx: int = _cell_index_at(pos)
	if idx < 0:
		return
	var was_revealed: bool = logic.revealed[idx]
	var finished_cell: bool = logic.scratch_cell(idx, amount)
	if not was_revealed:
		_spawn_sparkles(pos, 5 if finished_cell else 2)
	if finished_cell:
		var pitch: float = clampf(0.92 + float(logic.get_revealed_count()) * 0.04, 0.92, 1.32)
		AudioController.play_sfx("ui_confirm", pitch)
		cell_revealed.emit(idx, logic.get_revealed_count())
		_check_and_emit_completion()
	queue_redraw()


func _check_and_emit_completion() -> void:
	if logic.is_completed and not _completion_emitted:
		_completion_emitted = true
		var tier: String = logic.get_resolved_tier()
		var bonus: int = logic.calculate_bonus_entries_trc()
		if tier == ScratchCardLogic.TIER_GOLD:
			AudioController.play_sfx("fanfare")
		else:
			AudioController.play_sfx("gift_burst")
		card_completed.emit(tier, bonus)


func _spawn_sparkles(origin: Vector2, count: int) -> void:
	for i in range(count):
		var ang: float = (TAU / float(maxi(1, count))) * float(i) + _shimmer_time
		_sparkles.append({
			"pos": origin,
			"vel": Vector2(cos(ang), sin(ang)) * randf_range(35.0, 95.0),
			"life": 0.42,
			"max_life": 0.42,
		})


func _get_cell_rect(index: int) -> Rect2:
	var pad: float = 12.0
	var gap: float = 10.0
	var cols: int = 3
	var rows: int = 3
	var cell_w: float = (size.x - pad * 2.0 - gap * float(cols - 1)) / float(cols)
	var cell_h: float = (size.y - pad * 2.0 - gap * float(rows - 1)) / float(rows)
	var col: int = index % cols
	var row: int = index / cols
	return Rect2(
		pad + float(col) * (cell_w + gap),
		pad + float(row) * (cell_h + gap),
		cell_w,
		cell_h
	)


func _cell_index_at(pos: Vector2) -> int:
	for i in range(ScratchCardLogic.GRID_SIZE):
		if _get_cell_rect(i).has_point(pos):
			return i
	return -1


func _draw() -> void:
	var outer := Rect2(Vector2.ZERO, size)
	draw_rect(outer, Color("#081022"), true)
	draw_rect(outer.grow(-1.0), TRCTheme.COL_GOLD, false, 2.0)

	if logic.cells.is_empty():
		return

	var font_bold: Font = TRCTheme.get_bold_font()
	var font_mono: Font = TRCTheme.get_mono_font()

	for i in range(ScratchCardLogic.GRID_SIZE):
		var r: Rect2 = _get_cell_rect(i)
		var code: String = logic.cells[i]
		var sym_info: Dictionary = ScratchCardLogic.SYMBOL_BY_TIER.get(code, ScratchCardLogic.SYMBOL_BY_TIER["STUDIO"])
		var sym_col := Color(str(sym_info.get("colour_hex", "#F2D272")))
		var is_winner_cell: bool = logic.is_completed and logic.winning_indices.has(i)

		# Revealed underlying card tile
		var bg_col: Color = Color("#132346") if not is_winner_cell else Color(sym_col.r * 0.25, sym_col.g * 0.25, sym_col.b * 0.25, 0.95)
		draw_rect(r, bg_col, true)
		draw_rect(r, sym_col if is_winner_cell else TRCTheme.COL_BORDER, false, 3.0 if is_winner_cell else 1.5)

		if logic.revealed[i] or logic.scratch_progress[i] > 0.2:
			draw_string(font_bold, Vector2(r.position.x, r.position.y + r.size.y * 0.48), str(sym_info.get("glyph", "★")), HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 28, sym_col)
			draw_string(font_mono, Vector2(r.position.x, r.position.y + r.size.y * 0.78), str(sym_info.get("title", code)), HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 11, TRCTheme.COL_WHITE)

		# Metallic gold foil overlay if not yet fully revealed
		if not logic.revealed[i]:
			var foil_alpha: float = clampf(1.0 - logic.scratch_progress[i], 0.0, 1.0)
			var foil_col := Color(0.76, 0.61, 0.22, foil_alpha)
			draw_rect(r.grow(-2.0), foil_col, true)
			# Subtle diagonal metallic shimmer
			var shimmer_x: float = fmod(_shimmer_time * 42.0 + float(i) * 19.0, r.size.x + 24.0) - 12.0
			var p1 := Vector2(clampf(r.position.x + shimmer_x, r.position.x + 2.0, r.end.x - 2.0), r.position.y + 2.0)
			var p2 := Vector2(clampf(r.position.x + shimmer_x - 16.0, r.position.x + 2.0, r.end.x - 2.0), r.end.y - 2.0)
			draw_line(p1, p2, Color(1.0, 0.94, 0.72, 0.35 * foil_alpha), 4.0)
			draw_rect(r.grow(-2.0), Color(0.95, 0.82, 0.45, foil_alpha), false, 1.5)
			draw_string(font_bold, Vector2(r.position.x, r.position.y + r.size.y * 0.56), "SCRATCH", HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 13, Color(0.05, 0.09, 0.18, foil_alpha))

	# Draw gold foil sparkles
	for sp in _sparkles:
		var a: float = clampf(float(sp["life"]) / maxf(0.01, float(sp["max_life"])), 0.0, 1.0)
		draw_circle(Vector2(sp["pos"]), 3.5 * a, Color(0.98, 0.88, 0.45, a))

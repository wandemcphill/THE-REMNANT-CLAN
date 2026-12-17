class_name SignalCatchPlayfield
extends Control
## Interactive 25-second sponsor-branded broadcast playfield for "Meridian Signal Catch".
## Tap/click sponsor signal tokens (Gold Signal, Cyan Fibre Boost) while avoiding Crimson Static hazards.

signal score_changed(score: int, combo: int, time_left: float)
signal round_finished(logic: SignalCatchLogic)

var logic: SignalCatchLogic = SignalCatchLogic.new()
var accent_colour: Color = TRCTheme.COL_GOLD

var _tokens: Array[Dictionary] = []
var _popups: Array[Dictionary] = []
var _spawn_timer: float = 0.0
var _last_whole_sec: int = 25
var _elapsed: float = 0.0
var _rng: RandomNumberGenerator = RandomNumberGenerator.new()


func _ready() -> void:
	custom_minimum_size = Vector2(560, 250)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mouse_filter = Control.MOUSE_FILTER_STOP
	clip_contents = true
	_rng.randomize()


func start_game(p_affiliate_id: String, p_affiliate_name: String, p_accent: Color) -> void:
	accent_colour = p_accent
	logic.start_round(p_affiliate_id, p_affiliate_name)
	_tokens.clear()
	_popups.clear()
	_spawn_timer = 0.15
	_elapsed = 0.0
	_last_whole_sec = int(SignalCatchLogic.ROUND_DURATION_SECONDS)
	# Seed 3 immediate tokens so the board feels alive right away
	for _i in range(3):
		_spawn_token(false)
	score_changed.emit(logic.score, logic.combo, logic.time_remaining)
	queue_redraw()


func stop_game() -> void:
	logic.is_running = false
	_tokens.clear()
	_popups.clear()
	queue_redraw()


func _process(delta: float) -> void:
	var dt: float = clampf(delta, 0.001, 0.05)
	_elapsed += dt

	# Animate floating score popups even briefly after round ends
	for i in range(_popups.size() - 1, -1, -1):
		var p: Dictionary = _popups[i]
		p["life"] = float(p["life"]) - dt
		p["pos"] = Vector2(p["pos"]) + Vector2(0.0, -48.0 * dt)
		if float(p["life"]) <= 0.0:
			_popups.remove_at(i)

	if not logic.is_running:
		if not _popups.is_empty():
			queue_redraw()
		return

	var finished_now: bool = logic.tick(dt)
	var whole_sec: int = int(ceil(logic.time_remaining))
	if whole_sec != _last_whole_sec:
		_last_whole_sec = whole_sec
		if whole_sec > 0 and whole_sec <= 5:
			AudioController.play_sfx("wheel_tick", lerpf(1.30, 0.95, float(whole_sec) / 5.0))

	# Spawn rate ramps gently as the 25s round progresses
	_spawn_timer -= dt
	if _spawn_timer <= 0.0:
		var progress: float = 1.0 - (logic.time_remaining / SignalCatchLogic.ROUND_DURATION_SECONDS)
		_spawn_timer = lerpf(0.62, 0.36, progress)
		if _tokens.size() < 9:
			_spawn_token(true)

	var rect_sz: Vector2 = size
	for i in range(_tokens.size() - 1, -1, -1):
		var tk: Dictionary = _tokens[i]
		tk["age"] = float(tk["age"]) + dt
		var pos: Vector2 = Vector2(tk["pos"]) + Vector2(tk["vel"]) * dt
		var r: float = float(tk["radius"])
		var vel: Vector2 = Vector2(tk["vel"])
		if pos.x < r + 8.0:
			pos.x = r + 8.0
			vel.x = absf(vel.x)
		elif pos.x > rect_sz.x - r - 8.0:
			pos.x = rect_sz.x - r - 8.0
			vel.x = -absf(vel.x)
		if pos.y < r + 8.0:
			pos.y = r + 8.0
			vel.y = absf(vel.y)
		elif pos.y > rect_sz.y - r - 8.0:
			pos.y = rect_sz.y - r - 8.0
			vel.y = -absf(vel.y)
		tk["pos"] = pos
		tk["vel"] = vel
		if float(tk["age"]) >= float(tk["ttl"]):
			_tokens.remove_at(i)

	score_changed.emit(logic.score, logic.combo, logic.time_remaining)
	if finished_now:
		_tokens.clear()
		AudioController.play_sfx("ui_confirm")
		round_finished.emit(logic)
	queue_redraw()


func _gui_input(event: InputEvent) -> void:
	if not logic.is_running:
		return
	var tap_pos := Vector2.ZERO
	var is_tap: bool = false
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		tap_pos = event.position
		is_tap = true
	elif event is InputEventScreenTouch and event.pressed:
		tap_pos = event.position
		is_tap = true
	if not is_tap:
		return

	# Check topmost token first
	for i in range(_tokens.size() - 1, -1, -1):
		var tk: Dictionary = _tokens[i]
		var pos: Vector2 = Vector2(tk["pos"])
		var hit_r: float = float(tk["radius"]) + 10.0
		if pos.distance_to(tap_pos) <= hit_r:
			var kind: String = str(tk["kind"])
			var res: Dictionary = logic.handle_token_tap(kind)
			_tokens.remove_at(i)
			var col: Color = TRCTheme.COL_CRIMSON if bool(res.get("is_hazard", false)) else (TRCTheme.COL_CYAN if kind == SignalCatchLogic.TOKEN_BOOST else TRCTheme.COL_GOLD_LIGHT)
			_popups.append({
				"pos": pos,
				"text": str(res.get("label", "")),
				"colour": col,
				"life": 0.75,
				"max_life": 0.75,
			})
			if bool(res.get("is_hazard", false)):
				AudioController.play_sfx("ui_error")
			elif kind == SignalCatchLogic.TOKEN_BOOST:
				AudioController.play_sfx("gift_burst", 1.12)
			else:
				var pitch: float = clampf(0.95 + float(logic.combo) * 0.03, 0.95, 1.38)
				AudioController.play_sfx("ui_confirm", pitch)
			score_changed.emit(logic.score, logic.combo, logic.time_remaining)
			queue_redraw()
			accept_event()
			return


func _spawn_token(allow_hazard: bool) -> void:
	var w: float = maxf(240.0, size.x)
	var h: float = maxf(200.0, size.y)
	var roll: float = _rng.randf()
	var kind: String = SignalCatchLogic.TOKEN_SIGNAL
	if allow_hazard and roll < 0.27:
		kind = SignalCatchLogic.TOKEN_HAZARD
	elif roll > 0.78:
		kind = SignalCatchLogic.TOKEN_BOOST

	var radius: float = 36.0 if kind == SignalCatchLogic.TOKEN_BOOST else 39.0
	var pos := Vector2(
		_rng.randf_range(radius + 14.0, maxf(radius + 20.0, w - radius - 14.0)),
		_rng.randf_range(radius + 14.0, maxf(radius + 20.0, h - radius - 14.0))
	)
	var speed: float = _rng.randf_range(58.0, 118.0) if kind != SignalCatchLogic.TOKEN_BOOST else _rng.randf_range(95.0, 145.0)
	var angle: float = _rng.randf_range(0.0, TAU)
	_tokens.append({
		"kind": kind,
		"pos": pos,
		"vel": Vector2(cos(angle), sin(angle)) * speed,
		"radius": radius,
		"age": 0.0,
		"ttl": 2.9 if kind == SignalCatchLogic.TOKEN_BOOST else 3.8,
	})


func _draw() -> void:
	var rect := Rect2(Vector2.ZERO, size)
	draw_rect(rect, Color("#060C1A"), true)

	# Subtle broadcast studio grid
	var grid_col := Color(0.14, 0.24, 0.44, 0.28)
	var step: float = 44.0
	var x: float = step
	while x < size.x:
		draw_line(Vector2(x, 0.0), Vector2(x, size.y), grid_col, 1.0)
		x += step
	var y: float = step
	while y < size.y:
		draw_line(Vector2(0.0, y), Vector2(size.x, y), grid_col, 1.0)
		y += step

	# Outer broadcast frame
	draw_rect(rect.grow(-1.0), accent_colour, false, 2.0)

	var font_bold: Font = TRCTheme.get_bold_font()
	var font_mono: Font = TRCTheme.get_mono_font()

	if not logic.is_running and not logic.is_finished:
		var msg: String = "Tap START 25s RUN below — Catch Gold Signals & Cyan Boosts, Avoid Red Static!"
		draw_string(font_bold, Vector2(24.0, size.y * 0.5), msg, HORIZONTAL_ALIGNMENT_CENTER, size.x - 48.0, 16, TRCTheme.COL_MUTED)
		return

	# Draw tokens
	for tk in _tokens:
		var pos: Vector2 = Vector2(tk["pos"])
		var r: float = float(tk["radius"])
		var kind: String = str(tk["kind"])
		var age: float = float(tk["age"])
		var ttl: float = float(tk["ttl"])
		var fade: float = clampf((ttl - age) / 0.45, 0.0, 1.0) * clampf(age / 0.16, 0.0, 1.0)
		var pulse: float = 1.0 + sin(_elapsed * 7.0 + pos.x * 0.03) * 0.06

		var fill_col: Color = accent_colour
		var rim_col: Color = TRCTheme.COL_GOLD_LIGHT
		var glyph: String = "★"
		var sub_lbl: String = "+10"
		if kind == SignalCatchLogic.TOKEN_BOOST:
			fill_col = Color("#0EA5E9")
			rim_col = TRCTheme.COL_CYAN
			glyph = "✦"
			sub_lbl = "+20"
		elif kind == SignalCatchLogic.TOKEN_HAZARD:
			fill_col = Color("#991B1B")
			rim_col = TRCTheme.COL_CRIMSON
			glyph = "✖"
			sub_lbl = "STATIC"

		var outer_col := Color(rim_col.r, rim_col.g, rim_col.b, 0.25 * fade)
		draw_circle(pos, r * pulse + 6.0, outer_col)
		draw_circle(pos, r * pulse, Color(fill_col.r, fill_col.g, fill_col.b, 0.92 * fade))
		draw_arc(pos, r * pulse, 0.0, TAU, 32, Color(rim_col.r, rim_col.g, rim_col.b, fade), 2.5)

		var txt_col := Color(1.0, 1.0, 1.0, fade) if kind != SignalCatchLogic.TOKEN_SIGNAL else Color(0.03, 0.06, 0.13, fade)
		draw_string(font_bold, Vector2(pos.x - r, pos.y + 2.0), glyph, HORIZONTAL_ALIGNMENT_CENTER, r * 2.0, 20, txt_col)
		draw_string(font_mono, Vector2(pos.x - r, pos.y + 20.0), sub_lbl, HORIZONTAL_ALIGNMENT_CENTER, r * 2.0, 11, txt_col)

	# Draw floating score popups
	for p in _popups:
		var alpha: float = clampf(float(p["life"]) / maxf(0.01, float(p["max_life"])), 0.0, 1.0)
		var col: Color = Color(p["colour"])
		col.a = alpha
		var p_pos: Vector2 = Vector2(p["pos"])
		draw_string(font_bold, Vector2(p_pos.x - 60.0, p_pos.y), str(p["text"]), HORIZONTAL_ALIGNMENT_CENTER, 120.0, 17, col)

extends Node3D
## Main 3D match controller for TRC Ludo 3D.
## Bridges the pure decoupled LudoEngine with the 3D board, tokens, dice,
## responsive touch/mouse raycasting, computer opponents, and HUD.

@onready var camera: Camera3D = $Camera3D
@onready var board_3d: LudoBoard3D = $Board3D
@onready var tokens_root: Node3D = $TokensRoot
@onready var dice_root: Node3D = $DiceRoot
@onready var hud_layer: CanvasLayer = $HUDLayer
@onready var modal_layer: CanvasLayer = $ModalLayer

var engine: LudoEngine
var _token_nodes: Dictionary = {} # "color_idx" -> LudoToken3D
var _dice_nodes: Array[LudoDice3D] = []
var _is_animating: bool = false
var _selected_die_idx: int = 0
var _top_down_cam: bool = false
var _match_recorded: bool = false

# HUD references
var _hud_root: MarginContainer
var _ruleset_label: Label
var _turn_banner_label: Label
var _status_label: Label
var _roll_button: Button
var _die_chips_box: HBoxContainer
var _player_cards: Dictionary = {} # color -> Dictionary of UI nodes
var _sound_btn: Button
var _speed_btn: Button
var _cam_btn: Button
var _pause_overlay: Control
var _winner_overlay: Control


func _ready() -> void:
	get_viewport().size_changed.connect(_update_camera_framing)
	GameState.theme_changed.connect(_on_theme_changed)
	_build_hud()
	_build_pause_modal()
	_start_new_match()
	_update_camera_framing()


func _start_new_match() -> void:
	_is_animating = false
	_match_recorded = false
	if _winner_overlay != null and is_instance_valid(_winner_overlay):
		_winner_overlay.queue_free()
		_winner_overlay = null

	var cfg: Dictionary = GameState.pending_match_config
	var ruleset_id: int = int(cfg.get("ruleset_id", LudoTypes.RulesetId.NAIJA))
	var ruleset: LudoTypes.RulesetConfig = LudoTypes.RulesetConfig.from_id(ruleset_id)
	var players: Array[LudoTypes.PlayerConfig] = GameState.build_players_from_pending_config()
	var match_id: String = str(cfg.get("tournament_match_id", ""))

	engine = LudoEngine.new()
	engine.setup_match(players, ruleset, -1, match_id)

	var theme: Dictionary = LudoThemes.get_theme(GameState.selected_theme_id)
	board_3d.apply_theme(theme)
	board_3d.set_safe_squares_visible(not ruleset.safe_squares.is_empty())

	_spawn_tokens(theme)
	_spawn_dice(theme)
	_rebuild_player_cards()
	_update_hud_state("Tap Roll Dice to start!")
	_check_ai_turn()


func _spawn_tokens(theme: Dictionary) -> void:
	for child in tokens_root.get_children():
		child.queue_free()
	_token_nodes.clear()

	for p in engine.players:
		for i in range(LudoTypes.TOKENS_PER_PLAYER):
			var tok := LudoToken3D.new()
			tok.setup(p.color, i, theme)
			tok.position = LudoBoardCoords.get_token_world_pos(p.color, i, LudoTypes.BASE_PROGRESS)
			tokens_root.add_child(tok)
			_token_nodes[_tok_key(p.color, i)] = tok


func _spawn_dice(theme: Dictionary) -> void:
	for child in dice_root.get_children():
		child.queue_free()
	_dice_nodes.clear()

	var count: int = engine.ruleset.dice_count
	if count == 1:
		var d := LudoDice3D.new()
		d.setup(0, Vector3(0.0, 0.56, 7.6), theme)
		dice_root.add_child(d)
		_dice_nodes.append(d)
	else:
		var d0 := LudoDice3D.new()
		d0.setup(0, Vector3(-0.92, 0.56, 7.6), theme)
		dice_root.add_child(d0)
		_dice_nodes.append(d0)

		var d1 := LudoDice3D.new()
		d1.setup(1, Vector3(0.92, 0.56, 7.6), theme)
		dice_root.add_child(d1)
		_dice_nodes.append(d1)


func _tok_key(color: int, idx: int) -> String:
	return "%d_%d" % [color, idx]


func _on_theme_changed(theme_id: String) -> void:
	var theme: Dictionary = LudoThemes.get_theme(theme_id)
	board_3d.apply_theme(theme)
	for tok in _token_nodes.values():
		tok.apply_theme(theme)
	for d in _dice_nodes:
		d.apply_theme(theme)


func _update_camera_framing() -> void:
	if camera == null:
		return
	var vp_size: Vector2 = get_viewport().get_visible_rect().size
	var aspect: float = vp_size.x / maxf(1.0, vp_size.y)
	var dist_scale: float = 1.0
	if aspect < 1.0:
		# Portrait phone: zoom out smoothly so full board + dice fit with zero horizontal clip
		dist_scale = clampf(1.38 / maxf(0.45, aspect), 1.22, 2.30)
	elif aspect < 1.45:
		dist_scale = 1.14

	if _top_down_cam:
		camera.position = Vector3(0.0, 21.8 * dist_scale, 1.35)
		camera.look_at(Vector3(0.0, 0.0, 1.15), Vector3.UP)
	else:
		camera.position = Vector3(0.0, 17.4 * dist_scale, 11.8 * dist_scale)
		camera.look_at(Vector3(0.0, 0.0, 1.55), Vector3.UP)


func _unhandled_input(event: InputEvent) -> void:
	if _is_animating or engine == null or engine.phase == LudoTypes.TurnPhase.GAME_OVER:
		return
	if get_tree().paused:
		return
	var cur_p: LudoTypes.PlayerConfig = engine.get_current_player()
	if cur_p == null or cur_p.is_ai:
		return

	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_SPACE or event.keycode == KEY_ENTER:
			if engine.phase == LudoTypes.TurnPhase.WAITING_ROLL:
				_trigger_roll()
				get_viewport().set_input_as_handled()
		elif event.keycode == KEY_ESCAPE:
			_toggle_pause_modal(true)
			get_viewport().set_input_as_handled()
		return

	var screen_pos := Vector2(-1, -1)
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		screen_pos = event.position
	elif event is InputEventScreenTouch and event.pressed:
		screen_pos = event.position

	if screen_pos.x >= 0.0:
		_handle_world_tap(screen_pos)


func _handle_world_tap(screen_pos: Vector2) -> void:
	var from: Vector3 = camera.project_ray_origin(screen_pos)
	var to: Vector3 = from + camera.project_ray_normal(screen_pos) * 80.0
	var space_state: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	var query := PhysicsRayQueryParameters3D.create(from, to)
	var hit: Dictionary = space_state.intersect_ray(query)
	if hit.is_empty():
		return

	var collider: Object = hit.get("collider")
	if collider == null:
		return

	if collider.has_meta("die_node"):
		if engine.phase == LudoTypes.TurnPhase.WAITING_ROLL:
			_trigger_roll()
		return

	if collider.has_meta("token_node") and engine.phase == LudoTypes.TurnPhase.SELECT_MOVE:
		var tok: LudoToken3D = collider.get_meta("token_node")
		_try_select_human_token(tok.player_color, tok.token_index)


func _try_select_human_token(color: int, token_idx: int) -> void:
	var cur_p: LudoTypes.PlayerConfig = engine.get_current_player()
	if cur_p == null or cur_p.color != color:
		return

	var legal: Array[LudoTypes.LegalMove] = engine.get_legal_moves()
	# First check if this token is legal for the currently selected die
	for mv in legal:
		if mv.token_index == token_idx and mv.die_index == _selected_die_idx:
			_execute_move(mv.token_index, mv.die_index)
			return
	# Otherwise, if it's legal for another remaining die, apply that die automatically
	for mv in legal:
		if mv.token_index == token_idx:
			_execute_move(mv.token_index, mv.die_index)
			return


func _trigger_roll() -> void:
	if _is_animating or engine.phase != LudoTypes.TurnPhase.WAITING_ROLL:
		return
	_is_animating = true
	_roll_button.disabled = true
	_clear_token_highlights()

	var result: Dictionary = engine.roll_dice()
	if not result.get("ok", false):
		_is_animating = false
		return

	var dice: Array = result["dice"]
	var events: Array = result["events"]
	var speed: float = GameState.get_anim_speed()

	AudioManager.play_sfx("dice_roll", 0.05)

	# Animate all rolled 3D dice simultaneously
	if dice.size() == 1:
		await _dice_nodes[0].animate_roll(dice[0], speed)
	else:
		_dice_nodes[0].animate_roll(dice[0], speed)
		await _dice_nodes[1].animate_roll(dice[1], speed)

	if not is_inside_tree():
		return

	# Process roll events for clear feedback
	var msg: String = ""
	for ev in events:
		match ev["type"]:
			"THREE_SIXES_PENALTY":
				AudioManager.play_sfx("turn_skip")
				msg = "Three 6s in a row! Turn forfeited."
			"DOUBLE_SIX_BONUS":
				msg = "Double 6! Bonus roll earned after moves."
			"NO_LEGAL_MOVES":
				AudioManager.play_sfx("turn_skip")
				msg = "No legal moves available. Turn passes."
			"EXTRA_ROLL_GRANTED":
				msg = "Bonus roll! Roll again."

	if msg == "":
		if engine.phase == LudoTypes.TurnPhase.SELECT_MOVE:
			var cur_p: LudoTypes.PlayerConfig = engine.get_current_player()
			if cur_p.is_ai:
				msg = "%s rolled %s..." % [cur_p.name, _format_dice(dice)]
			else:
				msg = "Rolled %s — tap a glowing token to move." % _format_dice(dice)

	_select_first_usable_die()
	_is_animating = false
	_update_hud_state(msg)
	_refresh_token_highlights()
	_check_ai_turn()


func _execute_move(token_idx: int, die_idx: int) -> void:
	if _is_animating or engine.phase != LudoTypes.TurnPhase.SELECT_MOVE:
		return
	_is_animating = true
	_clear_token_highlights()

	var result: Dictionary = engine.apply_move(token_idx, die_idx)
	if not result.get("ok", false):
		_is_animating = false
		_refresh_token_highlights()
		return

	var events: Array = result["events"]
	var speed: float = GameState.get_anim_speed()
	var msg: String = ""

	for ev in events:
		if not is_inside_tree():
			return
		match ev["type"]:
			"TOKEN_MOVED":
				var col: int = ev["color"]
				var tidx: int = ev["token_index"]
				var from_p: int = ev["from_progress"]
				var to_p: int = ev["to_progress"]
				var tok_node: LudoToken3D = _token_nodes[_tok_key(col, tidx)]
				var path: Array[Vector3] = LudoBoardCoords.get_step_world_path(col, tidx, from_p, to_p)
				if ev["is_release"]:
					AudioManager.play_sfx("token_release")
					await tok_node.animate_hop_to(path[0], 0.30 / speed, 1.0)
				else:
					for pt in path:
						AudioManager.play_sfx("token_hop", 0.08)
						await tok_node.animate_hop_to(pt, 0.14 / speed, 0.45)
				_relayout_all_tokens()

			"TOKEN_CAPTURED":
				AudioManager.play_sfx("token_capture")
				var cap_list: Array = ev["captured"]
				for item in cap_list:
					var oc: int = item["color"]
					var oi: int = item["token_index"]
					var opp_tok: LudoToken3D = _token_nodes[_tok_key(oc, oi)]
					var base_pos: Vector3 = LudoBoardCoords.get_token_world_pos(oc, oi, LudoTypes.BASE_PROGRESS)
					await opp_tok.animate_return_to_base(base_pos, speed)
				if ev["capturer_goes_home"]:
					msg = "Naija Capture! Opponent returned to base & capturer goes Home!"
				else:
					msg = "Captured! Opponent token sent back to base."

			"TOKEN_FINISHED":
				AudioManager.play_sfx("token_home")
				var fc: int = ev["color"]
				var fi: int = ev["token_index"]
				var f_tok: LudoToken3D = _token_nodes[_tok_key(fc, fi)]
				var home_pos: Vector3 = LudoBoardCoords.get_token_world_pos(fc, fi, LudoTypes.HOME_FINISH_PROGRESS)
				await f_tok.animate_home_celebration(home_pos, speed)
				if msg == "":
					msg = "%s brought a token Home!" % LudoTypes.COLOR_NAMES[fc]

			"DICE_FORFEITED":
				AudioManager.play_sfx("turn_skip")
				msg = "Remaining die could not be played and was forfeited."

			"EXTRA_ROLL_GRANTED":
				msg = "Extra roll earned! Roll again."

			"GAME_OVER":
				AudioManager.play_sfx("victory")
				_relayout_all_tokens()
				_is_animating = false
				_update_hud_state("%s wins the match!" % ev["winner_name"])
				_handle_game_over(ev["winner_color"], ev["winner_name"])
				return

	if not is_inside_tree():
		return

	_relayout_all_tokens()
	_select_first_usable_die()
	_is_animating = false
	_update_hud_state(msg)
	_refresh_token_highlights()
	_check_ai_turn()


func _relayout_all_tokens() -> void:
	for p in engine.players:
		for t in engine.get_player_tokens(p.color):
			var tok_node: LudoToken3D = _token_nodes.get(_tok_key(t.color, t.token_index))
			if tok_node == null:
				continue
			var group: Array[LudoTypes.TokenState] = engine.get_tokens_at_same_tile(t.color, t.progress)
			var stack_idx: int = 0
			var stack_count: int = max(1, group.size())
			for idx in range(group.size()):
				if group[idx].color == t.color and group[idx].token_index == t.token_index:
					stack_idx = idx
					break
			var target: Vector3 = LudoBoardCoords.get_token_world_pos(t.color, t.token_index, t.progress, stack_idx, stack_count)
			tok_node.global_position = target


func _select_first_usable_die() -> void:
	_selected_die_idx = 0
	var legal: Array[LudoTypes.LegalMove] = engine.get_legal_moves()
	if not legal.is_empty():
		_selected_die_idx = legal[0].die_index


func _clear_token_highlights() -> void:
	for tok in _token_nodes.values():
		tok.set_selectable(false)


func _refresh_token_highlights() -> void:
	_clear_token_highlights()
	if engine == null or engine.phase != LudoTypes.TurnPhase.SELECT_MOVE:
		return
	var cur_p: LudoTypes.PlayerConfig = engine.get_current_player()
	if cur_p == null or cur_p.is_ai:
		return
	var legal: Array[LudoTypes.LegalMove] = engine.get_legal_moves()
	for mv in legal:
		if mv.die_index == _selected_die_idx or engine.remaining_dice.size() == 1:
			var tok: LudoToken3D = _token_nodes.get(_tok_key(mv.color, mv.token_index))
			if tok != null:
				tok.set_selectable(true)


func _check_ai_turn() -> void:
	if _is_animating or engine == null or engine.phase == LudoTypes.TurnPhase.GAME_OVER:
		return
	var cur_p: LudoTypes.PlayerConfig = engine.get_current_player()
	if cur_p == null or not cur_p.is_ai:
		return

	var think_time: float = 0.42 / GameState.get_anim_speed()
	await get_tree().create_timer(think_time).timeout
	if not is_inside_tree() or _is_animating or engine.phase == LudoTypes.TurnPhase.GAME_OVER:
		return

	cur_p = engine.get_current_player()
	if cur_p == null or not cur_p.is_ai:
		return

	if engine.phase == LudoTypes.TurnPhase.WAITING_ROLL:
		_trigger_roll()
	elif engine.phase == LudoTypes.TurnPhase.SELECT_MOVE:
		var chosen: LudoTypes.LegalMove = LudoAI.choose_move(engine, cur_p.ai_difficulty)
		if chosen != null:
			_execute_move(chosen.token_index, chosen.die_index)


func _format_dice(dice: Array) -> String:
	if dice.size() == 1:
		return str(dice[0])
	return "%d & %d" % [dice[0], dice[1]]


func _handle_game_over(win_color: int, win_name: String) -> void:
	if not _match_recorded:
		_match_recorded = true
		var human_won: bool = false
		var win_p: LudoTypes.PlayerConfig = engine.get_player_by_color(win_color)
		if win_p != null and not win_p.is_ai:
			human_won = true
		var mode_str: String = str(GameState.pending_match_config.get("mode", "computer")).capitalize()
		GameState.record_match_result(
			engine.ruleset.ruleset_id,
			engine.ruleset.version,
			engine.players.size(),
			human_won,
			win_name,
			mode_str
		)
		# Advance tournament bracket if this was a tournament match
		var t_mid: String = str(GameState.pending_match_config.get("tournament_match_id", ""))
		if t_mid != "" and GameState.active_tournament != null:
			GameState.active_tournament.record_match_winner(t_mid, win_name)

	_show_winner_modal(win_color, win_name)


# ==============================================================================
# HUD & MODALS
# ==============================================================================

func _build_hud() -> void:
	_hud_root = MarginContainer.new()
	_hud_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_hud_root.theme = UIThemeHelper.build_app_theme()
	_hud_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_root.add_theme_constant_override("margin_left", 16)
	_hud_root.add_theme_constant_override("margin_right", 16)
	_hud_root.add_theme_constant_override("margin_top", 14)
	_hud_root.add_theme_constant_override("margin_bottom", 14)
	hud_layer.add_child(_hud_root)

	var root_vbox := VBoxContainer.new()
	root_vbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root_vbox.add_theme_constant_override("separation", 8)
	_hud_root.add_child(root_vbox)

	# --- TOP BAR ---
	var top_bar := HBoxContainer.new()
	top_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_bar.add_theme_constant_override("separation", 10)
	root_vbox.add_child(top_bar)

	# Left spacer so top-left stays clear of Pillowfort host menu
	var left_pad := Control.new()
	left_pad.custom_minimum_size = Vector2(56, 1)
	left_pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_bar.add_child(left_pad)

	# Center Match / Turn Pill
	var info_panel := PanelContainer.new()
	info_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	info_panel.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.11, 0.13, 0.18, 0.92), UIThemeHelper.ACCENT_GOLD, 12, 16, 8, 1))
	top_bar.add_child(info_panel)

	var info_hbox := HBoxContainer.new()
	info_hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	info_hbox.add_theme_constant_override("separation", 14)
	info_panel.add_child(info_hbox)

	_ruleset_label = Label.new()
	_ruleset_label.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	_ruleset_label.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
	_ruleset_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	info_hbox.add_child(_ruleset_label)

	_turn_banner_label = Label.new()
	_turn_banner_label.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	_turn_banner_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	info_hbox.add_child(_turn_banner_label)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_bar.add_child(spacer)

	# Top-right compact controls
	var touch: bool = UIThemeHelper.is_touch_device()
	var btn_min := Vector2(82, 52) if touch else Vector2(68, 38)

	_sound_btn = Button.new()
	_sound_btn.text = "Sound" if GameState.sound_enabled else "Muted"
	_sound_btn.focus_mode = Control.FOCUS_NONE
	_sound_btn.custom_minimum_size = btn_min
	_sound_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		GameState.set_sound_enabled(not GameState.sound_enabled)
		_sound_btn.text = "Sound" if GameState.sound_enabled else "Muted"
	)
	top_bar.add_child(_sound_btn)

	_speed_btn = Button.new()
	_speed_btn.text = GameState.get_anim_speed_label()
	_speed_btn.focus_mode = Control.FOCUS_NONE
	_speed_btn.custom_minimum_size = btn_min
	_speed_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		GameState.cycle_anim_speed()
		_speed_btn.text = GameState.get_anim_speed_label()
	)
	top_bar.add_child(_speed_btn)

	_cam_btn = Button.new()
	_cam_btn.text = "3D Cam"
	_cam_btn.focus_mode = Control.FOCUS_NONE
	_cam_btn.custom_minimum_size = btn_min
	_cam_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		_top_down_cam = not _top_down_cam
		_cam_btn.text = "Top Cam" if _top_down_cam else "3D Cam"
		_update_camera_framing()
	)
	top_bar.add_child(_cam_btn)

	var menu_btn := Button.new()
	menu_btn.text = "Menu"
	menu_btn.focus_mode = Control.FOCUS_NONE
	menu_btn.custom_minimum_size = btn_min
	menu_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		_toggle_pause_modal(true)
	)
	top_bar.add_child(menu_btn)

	# --- MIDDLE AREA (Side Player Cards) ---
	var mid_hbox := HBoxContainer.new()
	mid_hbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid_hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root_vbox.add_child(mid_hbox)

	var left_cards := VBoxContainer.new()
	left_cards.name = "LeftCards"
	left_cards.mouse_filter = Control.MOUSE_FILTER_IGNORE
	left_cards.add_theme_constant_override("separation", 12)
	left_cards.alignment = BoxContainer.ALIGNMENT_CENTER
	mid_hbox.add_child(left_cards)

	var mid_spacer := Control.new()
	mid_spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mid_spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mid_hbox.add_child(mid_spacer)

	var right_cards := VBoxContainer.new()
	right_cards.name = "RightCards"
	right_cards.mouse_filter = Control.MOUSE_FILTER_IGNORE
	right_cards.add_theme_constant_override("separation", 12)
	right_cards.alignment = BoxContainer.ALIGNMENT_CENTER
	mid_hbox.add_child(right_cards)

	# --- BOTTOM DOCK (Status + Die Selector + Roll Button) ---
	var bottom_hbox := HBoxContainer.new()
	bottom_hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bottom_hbox.alignment = BoxContainer.ALIGNMENT_CENTER
	bottom_hbox.add_theme_constant_override("separation", 14)
	root_vbox.add_child(bottom_hbox)

	var dock_panel := PanelContainer.new()
	dock_panel.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.10, 0.12, 0.17, 0.94), UIThemeHelper.BORDER_SUBTLE, 14, 18, 10, 1))
	bottom_hbox.add_child(dock_panel)

	var dock_inner := HBoxContainer.new()
	dock_inner.add_theme_constant_override("separation", 16)
	dock_inner.alignment = BoxContainer.ALIGNMENT_CENTER
	dock_panel.add_child(dock_inner)

	_status_label = Label.new()
	_status_label.custom_minimum_size = Vector2(240, 0)
	_status_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_status_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dock_inner.add_child(_status_label)

	_die_chips_box = HBoxContainer.new()
	_die_chips_box.add_theme_constant_override("separation", 8)
	dock_inner.add_child(_die_chips_box)

	_roll_button = Button.new()
	_roll_button.text = "ROLL DICE"
	_roll_button.focus_mode = Control.FOCUS_NONE
	_roll_button.custom_minimum_size = Vector2(150, 62) if touch else Vector2(142, 46)
	UIThemeHelper.style_primary_button(_roll_button, UIThemeHelper.ACCENT_EMERALD)
	_roll_button.pressed.connect(func():
		_trigger_roll()
	)
	dock_inner.add_child(_roll_button)


func _rebuild_player_cards() -> void:
	var left_cards: VBoxContainer = _hud_root.find_child("LeftCards", true, false)
	var right_cards: VBoxContainer = _hud_root.find_child("RightCards", true, false)
	for c in left_cards.get_children():
		c.queue_free()
	for c in right_cards.get_children():
		c.queue_free()
	_player_cards.clear()

	var theme: Dictionary = LudoThemes.get_theme(GameState.selected_theme_id)
	for p in engine.players:
		var card := PanelContainer.new()
		card.custom_minimum_size = Vector2(176, 68)
		card.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var p_col: Color = LudoThemes.get_player_color(theme, p.color)
		card.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.11, 0.13, 0.18, 0.90), p_col.darkened(0.35), 12, 10, 8, 2))

		var hbox := HBoxContainer.new()
		hbox.add_theme_constant_override("separation", 10)
		hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
		card.add_child(hbox)

		# Avatar portrait
		var av := TextureRect.new()
		av.texture = GameState.get_avatar_texture(p.avatar_index)
		av.custom_minimum_size = Vector2(44, 44)
		av.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		av.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		av.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hbox.add_child(av)

		var vbox := VBoxContainer.new()
		vbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
		vbox.add_theme_constant_override("separation", 2)
		hbox.add_child(vbox)

		var name_lbl := Label.new()
		name_lbl.text = p.name
		name_lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
		name_lbl.add_theme_font_size_override("font_size", 14)
		name_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		vbox.add_child(name_lbl)

		var sub_lbl := Label.new()
		sub_lbl.text = "%s • 0/4 Home" % LudoTypes.COLOR_NAMES[p.color]
		sub_lbl.add_theme_font_size_override("font_size", 12)
		sub_lbl.add_theme_color_override("font_color", p_col.lightened(0.25))
		sub_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		vbox.add_child(sub_lbl)

		# Red & Blue on left, Green & Yellow on right (matching board corners!)
		if p.color == LudoTypes.PlayerColor.RED or p.color == LudoTypes.PlayerColor.BLUE:
			left_cards.add_child(card)
		else:
			right_cards.add_child(card)

		_player_cards[p.color] = {
			"panel": card,
			"sub_lbl": sub_lbl,
			"color": p_col,
		}


func _update_hud_state(status_msg: String = "") -> void:
	if engine == null:
		return
	_ruleset_label.text = engine.ruleset.display_name.to_upper()
	var cur_p: LudoTypes.PlayerConfig = engine.get_current_player()
	if cur_p != null:
		_turn_banner_label.text = "%s's Turn (%s)" % [cur_p.name, LudoTypes.COLOR_NAMES[cur_p.color]]

	if status_msg != "":
		_status_label.text = status_msg
	elif cur_p != null:
		if cur_p.is_ai:
			_status_label.text = "%s is thinking..." % cur_p.name
		elif engine.phase == LudoTypes.TurnPhase.WAITING_ROLL:
			_status_label.text = "Your turn — roll the dice!"
		elif engine.phase == LudoTypes.TurnPhase.SELECT_MOVE:
			_status_label.text = "Select a glowing token to move."

	# Update player cards active border & home counts
	for col in _player_cards.keys():
		var info: Dictionary = _player_cards[col]
		var card: PanelContainer = info["panel"]
		var sub_lbl: Label = info["sub_lbl"]
		var p_col: Color = info["color"]
		var finished: int = engine.get_finished_count(col)
		sub_lbl.text = "%s • %d/4 Home" % [LudoTypes.COLOR_NAMES[col], finished]
		var is_active: bool = (cur_p != null and cur_p.color == col)
		if is_active:
			card.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.16, 0.19, 0.26, 0.96), UIThemeHelper.ACCENT_GOLD, 12, 10, 8, 3))
		else:
			card.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.10, 0.12, 0.16, 0.84), p_col.darkened(0.45), 12, 10, 8, 1))

	# Roll button availability
	var can_roll: bool = (
		not _is_animating
		and engine.phase == LudoTypes.TurnPhase.WAITING_ROLL
		and cur_p != null
		and not cur_p.is_ai
	)
	_roll_button.disabled = not can_roll

	# Update 3D dice visual states and HUD die selector chips
	for c in _die_chips_box.get_children():
		c.queue_free()

	for i in range(_dice_nodes.size()):
		_dice_nodes[i].set_used(false)
		_dice_nodes[i].set_highlighted(false)

	if engine.phase == LudoTypes.TurnPhase.SELECT_MOVE and not engine.remaining_dice.is_empty():
		var legal: Array[LudoTypes.LegalMove] = engine.get_legal_moves()
		for di in range(engine.remaining_dice.size()):
			var dval: int = engine.remaining_dice[di]
			var has_move_for_die: bool = false
			for mv in legal:
				if mv.die_index == di:
					has_move_for_die = true
					break
			var chip := Button.new()
			chip.text = "Die: %d" % dval
			chip.focus_mode = Control.FOCUS_NONE
			chip.disabled = not has_move_for_die or (cur_p != null and cur_p.is_ai)
			chip.custom_minimum_size = Vector2(78, 42)
			UIThemeHelper.style_tab_button(chip, di == _selected_die_idx)
			var captured_di: int = di
			chip.pressed.connect(func():
				AudioManager.play_sfx("ui_click")
				_selected_die_idx = captured_di
				_update_hud_state()
				_refresh_token_highlights()
			)
			_die_chips_box.add_child(chip)


func _build_pause_modal() -> void:
	_pause_overlay = ColorRect.new()
	_pause_overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_pause_overlay.color = Color(0.03, 0.04, 0.06, 0.72)
	_pause_overlay.theme = UIThemeHelper.build_app_theme()
	_pause_overlay.process_mode = Node.PROCESS_MODE_ALWAYS
	_pause_overlay.visible = false
	modal_layer.add_child(_pause_overlay)

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_pause_overlay.add_child(center)

	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(360, 0)
	panel.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(UIThemeHelper.PANEL_BG, UIThemeHelper.ACCENT_GOLD, 16, 24, 22, 2))
	center.add_child(panel)

	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 12)
	panel.add_child(vbox)

	var title := Label.new()
	title.text = "MATCH MENU"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	title.add_theme_font_size_override("font_size", 24)
	title.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
	vbox.add_child(title)

	var resume_btn := Button.new()
	resume_btn.text = "Resume Match"
	UIThemeHelper.style_primary_button(resume_btn, UIThemeHelper.ACCENT_EMERALD)
	resume_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		_toggle_pause_modal(false)
	)
	vbox.add_child(resume_btn)

	var cycle_theme_btn := Button.new()
	cycle_theme_btn.text = "Cycle Board Theme"
	cycle_theme_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		var idx: int = GameState.owned_themes.find(GameState.selected_theme_id)
		var next_id: String = GameState.owned_themes[(idx + 1) % GameState.owned_themes.size()]
		GameState.select_theme(next_id)
	)
	vbox.add_child(cycle_theme_btn)

	var restart_btn := Button.new()
	restart_btn.text = "Restart Match"
	restart_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		_toggle_pause_modal(false)
		_start_new_match()
	)
	vbox.add_child(restart_btn)

	var lobby_btn := Button.new()
	lobby_btn.text = "Return to Lobby"
	lobby_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		get_tree().paused = false
		get_tree().change_scene_to_file("res://scenes/main_menu.tscn")
	)
	vbox.add_child(lobby_btn)


func _toggle_pause_modal(show_modal: bool) -> void:
	_pause_overlay.visible = show_modal
	get_tree().paused = show_modal


func _show_winner_modal(win_color: int, win_name: String) -> void:
	_winner_overlay = ColorRect.new()
	_winner_overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_winner_overlay.color = Color(0.03, 0.04, 0.07, 0.78)
	_winner_overlay.theme = UIThemeHelper.build_app_theme()
	_winner_overlay.process_mode = Node.PROCESS_MODE_ALWAYS
	modal_layer.add_child(_winner_overlay)

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_winner_overlay.add_child(center)

	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(400, 0)
	panel.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(UIThemeHelper.PANEL_BG, UIThemeHelper.ACCENT_GOLD, 18, 28, 24, 2))
	center.add_child(panel)

	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 14)
	panel.add_child(vbox)

	var title := Label.new()
	title.text = "MATCH COMPLETE"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	title.add_theme_font_size_override("font_size", 26)
	title.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
	vbox.add_child(title)

	var winner_lbl := Label.new()
	winner_lbl.text = "%s (%s) Wins!" % [win_name, LudoTypes.COLOR_NAMES[win_color]]
	winner_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	winner_lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	winner_lbl.add_theme_font_size_override("font_size", 22)
	vbox.add_child(winner_lbl)

	var meta_lbl := Label.new()
	meta_lbl.text = "%s  •  %s  •  %d Turns" % [engine.ruleset.display_name, engine.ruleset.version, engine.turn_number]
	meta_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	meta_lbl.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
	vbox.add_child(meta_lbl)

	var btn_row := HBoxContainer.new()
	btn_row.alignment = BoxContainer.ALIGNMENT_CENTER
	btn_row.add_theme_constant_override("separation", 12)
	vbox.add_child(btn_row)

	var rematch_btn := Button.new()
	rematch_btn.text = "Rematch"
	rematch_btn.custom_minimum_size = Vector2(140, 46)
	UIThemeHelper.style_primary_button(rematch_btn, UIThemeHelper.ACCENT_EMERALD)
	rematch_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		_start_new_match()
	)
	btn_row.add_child(rematch_btn)

	var lobby_btn := Button.new()
	var is_tour: bool = str(GameState.pending_match_config.get("tournament_match_id", "")) != ""
	lobby_btn.text = "Bracket" if is_tour else "Return to Lobby"
	lobby_btn.custom_minimum_size = Vector2(150, 46)
	lobby_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		get_tree().change_scene_to_file("res://scenes/main_menu.tscn")
	)
	btn_row.add_child(lobby_btn)

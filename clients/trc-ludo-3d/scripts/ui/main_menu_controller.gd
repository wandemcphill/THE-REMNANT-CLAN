extends Node3D
## Offline menu for TRC Ludo 3D (standalone / vs Computer).
## Online play (Quick Play, Private Rooms, Tournaments, shop purchases) lives in the TRC web app and drives the
## match scene through the host bridge, so it is deliberately not duplicated here.

@onready var preview_pivot: Node3D = $PreviewPivot
@onready var preview_board: LudoBoard3D = $PreviewPivot/PreviewBoard
@onready var ui_layer: CanvasLayer = $UILayer

var _active_tab: String = "computer"
var _tab_buttons: Dictionary = {}
var _content_holder: Control
var _avatar_rect: TextureRect
var _sound_btn: Button

# Selection state
var _ruleset_id: int = LudoTypes.RulesetId.NAIJA
var _player_count: int = 4
var _human_color: int = LudoTypes.PlayerColor.RED
var _ai_difficulty: int = LudoTypes.Difficulty.NORMAL

func _ready() -> void:
	GameState.theme_changed.connect(_on_theme_changed)
	preview_board.apply_theme(LudoThemes.get_theme(GameState.selected_theme_id))
	_spawn_preview_tokens()
	_build_ui()
	_switch_tab("computer")
	_build_connecting_splash()


## While the TRC host handshake is in flight the web app is about to tell us what to show (online table or
## vs-computer game). A splash avoids flashing the standalone menu in that window.
func _build_connecting_splash() -> void:
	var splash := ColorRect.new()
	splash.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	splash.color = Color(0.03, 0.04, 0.06, 0.94)
	splash.visible = TrcBridge.state == "handshaking"
	var label := Label.new()
	label.text = "Connecting to TRC..."
	label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
	label.add_theme_font_size_override("font_size", 22)
	splash.add_child(label)
	ui_layer.add_child(splash)
	TrcBridge.bridge_state_changed.connect(func(state: String):
		# "connected" = host will route us; "blocked" falls back to the standalone menu.
		if is_instance_valid(splash):
			splash.visible = state == "handshaking" or state == "connected"
	)


func _process(delta: float) -> void:
	if preview_pivot != null:
		preview_pivot.rotate_y(delta * 0.14)


func _spawn_preview_tokens() -> void:
	var theme: Dictionary = LudoThemes.get_theme(GameState.selected_theme_id)
	for col in [LudoTypes.PlayerColor.RED, LudoTypes.PlayerColor.GREEN, LudoTypes.PlayerColor.YELLOW, LudoTypes.PlayerColor.BLUE]:
		for i in range(4):
			var tok := LudoToken3D.new()
			tok.setup(col, i, theme)
			tok.position = LudoBoardCoords.get_token_world_pos(col, i, LudoTypes.BASE_PROGRESS)
			preview_board.add_child(tok)


func _on_theme_changed(theme_id: String) -> void:
	var theme: Dictionary = LudoThemes.get_theme(theme_id)
	preview_board.apply_theme(theme)
	for child in preview_board.get_children():
		if child is LudoToken3D:
			child.apply_theme(theme)


func _build_ui() -> void:
	# Subtle dark scrim so UI stays super legible over the 3D rotating board
	var scrim := ColorRect.new()
	scrim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scrim.color = Color(0.05, 0.06, 0.09, 0.62)
	scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_layer.add_child(scrim)

	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	margin.theme = UIThemeHelper.build_app_theme()
	margin.add_theme_constant_override("margin_left", 20)
	margin.add_theme_constant_override("margin_right", 20)
	margin.add_theme_constant_override("margin_top", 16)
	margin.add_theme_constant_override("margin_bottom", 16)
	ui_layer.add_child(margin)

	var root_vbox := VBoxContainer.new()
	root_vbox.add_theme_constant_override("separation", 12)
	margin.add_child(root_vbox)

	# --- HEADER BAR ---
	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 12)
	root_vbox.add_child(header)

	var title_box := VBoxContainer.new()
	title_box.add_theme_constant_override("separation", 0)
	header.add_child(title_box)

	var title := Label.new()
	title.text = "TRC LUDO 3D"
	title.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	title.add_theme_font_size_override("font_size", 28)
	title.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
	title_box.add_child(title)

	var subtitle := Label.new()
	subtitle.text = "The Remnant Clan  •  Classic & Naija Rulesets"
	subtitle.add_theme_font_size_override("font_size", 13)
	subtitle.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
	title_box.add_child(subtitle)

	var hspacer := Control.new()
	hspacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(hspacer)

	# Avatar Switcher Pill
	var profile_panel := PanelContainer.new()
	profile_panel.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(UIThemeHelper.PANEL_BG, UIThemeHelper.BORDER_SUBTLE, 12, 10, 6, 1))
	header.add_child(profile_panel)

	var prof_hbox := HBoxContainer.new()
	prof_hbox.add_theme_constant_override("separation", 10)
	profile_panel.add_child(prof_hbox)

	_avatar_rect = TextureRect.new()
	_avatar_rect.texture = GameState.get_avatar_texture(GameState.selected_avatar)
	_avatar_rect.custom_minimum_size = Vector2(38, 38)
	_avatar_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_avatar_rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	prof_hbox.add_child(_avatar_rect)

	var swap_av_btn := Button.new()
	swap_av_btn.text = "Avatar"
	swap_av_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		GameState.selected_avatar = (GameState.selected_avatar + 1) % 2
		_avatar_rect.texture = GameState.get_avatar_texture(GameState.selected_avatar)
		GameState.save_profile()
	)
	prof_hbox.add_child(swap_av_btn)

	_sound_btn = Button.new()
	_sound_btn.text = "Sound On" if GameState.sound_enabled else "Muted"
	_sound_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		GameState.set_sound_enabled(not GameState.sound_enabled)
		_sound_btn.text = "Sound On" if GameState.sound_enabled else "Muted"
	)
	prof_hbox.add_child(_sound_btn)

	# --- NAVIGATION TABS ---
	var nav_flow := HFlowContainer.new()
	nav_flow.add_theme_constant_override("h_separation", 8)
	nav_flow.add_theme_constant_override("v_separation", 8)
	root_vbox.add_child(nav_flow)

	var tabs: Array = [
		["computer", "Play Computer"],
		["themes", "Themes"],
		["stats", "Statistics"],
	]
	for t in tabs:
		var btn := Button.new()
		btn.text = t[1]
		btn.custom_minimum_size = Vector2(120, 40)
		var tab_id: String = t[0]
		btn.pressed.connect(func():
			AudioManager.play_sfx("ui_click")
			_switch_tab(tab_id)
		)
		nav_flow.add_child(btn)
		_tab_buttons[tab_id] = btn

	# --- MAIN CONTENT CONTAINER (Scrollable for mobile & compact panes) ---
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	root_vbox.add_child(scroll)

	var content_panel := PanelContainer.new()
	content_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	content_panel.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.10, 0.12, 0.16, 0.90), UIThemeHelper.BORDER_SUBTLE, 16, 22, 18, 1))
	scroll.add_child(content_panel)

	_content_holder = VBoxContainer.new()
	_content_holder.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_content_holder.add_theme_constant_override("separation", 16)
	content_panel.add_child(_content_holder)


func _switch_tab(tab_id: String) -> void:
	_active_tab = tab_id
	for k in _tab_buttons.keys():
		UIThemeHelper.style_tab_button(_tab_buttons[k], k == tab_id)

	for child in _content_holder.get_children():
		child.queue_free()

	match tab_id:
		"computer": _build_computer_tab()
		"themes": _build_themes_tab()
		"stats": _build_stats_tab()


# --- HELPER BUILDERS ---

func _add_section_title(parent: Control, text: String, sub: String = "") -> void:
	var lbl := Label.new()
	lbl.text = text
	lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	lbl.add_theme_font_size_override("font_size", 20)
	parent.add_child(lbl)
	if sub != "":
		var sl := Label.new()
		sl.text = sub
		sl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		sl.add_theme_font_size_override("font_size", 14)
		sl.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
		parent.add_child(sl)


func _add_ruleset_selector(parent: Control, on_change: Callable) -> void:
	var lbl := Label.new()
	lbl.text = "Select Ruleset"
	lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	parent.add_child(lbl)

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 10)
	parent.add_child(grid)

	var specs: Array = [
		[
			LudoTypes.RulesetId.NAIJA,
			"Naija Ludo — Two Dice",
			"Roll 2 dice & split or stack moves. No safe squares or blocks. Capturing sends opponent to base AND sends your capturing token straight Home! Double 6 grants bonus roll.",
		],
		[
			LudoTypes.RulesetId.CLASSIC,
			"Classic Ludo — One Die",
			"Roll 1 die (6 to exit base, 6 grants extra roll, three 6s forfeit turn). Marked safe squares & 2-token blocks protect tokens. Capturing token stays on square. Exact count to finish.",
		],
	]

	for s in specs:
		var rid: int = s[0]
		var selected: bool = (_ruleset_id == rid)
		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var border_c: Color = UIThemeHelper.ACCENT_GOLD if selected else UIThemeHelper.BORDER_SUBTLE
		var bg_c: Color = Color(0.18, 0.21, 0.28, 0.96) if selected else Color(0.12, 0.14, 0.19, 0.90)
		card.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(bg_c, border_c, 12, 14, 12, 2 if selected else 1))
		grid.add_child(card)

		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 6)
		card.add_child(vb)

		var h := HBoxContainer.new()
		vb.add_child(h)

		var t_lbl := Label.new()
		t_lbl.text = s[1]
		t_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		t_lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
		t_lbl.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD if selected else UIThemeHelper.TEXT_PRIMARY)
		h.add_child(t_lbl)

		var pick_btn := Button.new()
		pick_btn.text = "Selected" if selected else "Choose"
		pick_btn.pressed.connect(func():
			AudioManager.play_sfx("ui_click")
			_ruleset_id = rid
			on_change.call()
		)
		h.add_child(pick_btn)

		var desc := Label.new()
		desc.text = s[2]
		desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		desc.add_theme_font_size_override("font_size", 13)
		desc.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
		vb.add_child(desc)


func _add_choice_row(parent: Control, label_text: String, options: Array, current_val: Variant, on_select: Callable) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	parent.add_child(row)

	var lbl := Label.new()
	lbl.text = label_text
	lbl.custom_minimum_size = Vector2(145, 0)
	lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	row.add_child(lbl)

	var flow := HFlowContainer.new()
	flow.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	flow.add_theme_constant_override("h_separation", 8)
	flow.add_theme_constant_override("v_separation", 8)
	row.add_child(flow)

	for opt in options:
		var btn := Button.new()
		btn.text = str(opt[1])
		btn.custom_minimum_size = Vector2(96, 38)
		UIThemeHelper.style_tab_button(btn, opt[0] == current_val)
		var val: Variant = opt[0]
		btn.pressed.connect(func():
			AudioManager.play_sfx("ui_click")
			on_select.call(val)
		)
		flow.add_child(btn)


# --- TAB 2: PLAY COMPUTER ---

func _build_computer_tab() -> void:
	_add_section_title(_content_holder, "Play Computer", "Practice offline against 1 to 3 local CPU opponents. Same rules engine as online matches, no wallet, no ranking. Online play is in the TRC app.")
	_add_ruleset_selector(_content_holder, func(): _switch_tab("computer"))

	_add_choice_row(_content_holder, "Opponents:", [
		[2, "1 CPU (2P)"],
		[3, "2 CPUs (3P)"],
		[4, "3 CPUs (4P)"],
	], _player_count, func(v): _player_count = v; _switch_tab("computer"))

	_add_choice_row(_content_holder, "Difficulty:", [
		[LudoTypes.Difficulty.EASY, "Easy"],
		[LudoTypes.Difficulty.NORMAL, "Normal"],
		[LudoTypes.Difficulty.HARD, "Hard"],
	], _ai_difficulty, func(v): _ai_difficulty = v; _switch_tab("computer"))

	_add_choice_row(_content_holder, "Your Colour:", [
		[LudoTypes.PlayerColor.RED, "Red"],
		[LudoTypes.PlayerColor.GREEN, "Green"],
		[LudoTypes.PlayerColor.YELLOW, "Yellow"],
		[LudoTypes.PlayerColor.BLUE, "Blue"],
	], _human_color, func(v): _human_color = v; _switch_tab("computer"))

	var launch := Button.new()
	launch.text = "PLAY VS COMPUTER"
	launch.custom_minimum_size = Vector2(240, 50)
	UIThemeHelper.style_primary_button(launch, UIThemeHelper.ACCENT_EMERALD)
	launch.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		GameState.pending_match_config = {
			"mode": "computer",
			"ruleset_id": _ruleset_id,
			"player_count": _player_count,
			"human_color": _human_color,
			"ai_difficulty": _ai_difficulty,
			"all_human_local": false,
			"custom_names": [],
			
		}
		get_tree().change_scene_to_file("res://scenes/ludo_match.tscn")
	)
	_content_holder.add_child(launch)


# --- TAB 5: THEMES & COSMETIC SHOP PREVIEW ---

func _build_themes_tab() -> void:
	_add_section_title(_content_holder, "Board Themes & Cosmetic Preview", "Cosmetic only; board layout and rules never change. Preview any theme on the 3D board. Themes you own are equipped here and online; the rest are bought or rented in the TRC Themes shop.")

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 12)
	_content_holder.add_child(grid)

	for th in LudoThemes.THEMES:
		var tid: String = th["id"]
		var owned: bool = GameState.is_theme_owned(tid)
		var equipped: bool = (GameState.selected_theme_id == tid)

		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var border_c: Color = UIThemeHelper.ACCENT_GOLD if equipped else UIThemeHelper.BORDER_SUBTLE
		card.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.13, 0.16, 0.21, 0.94), border_c, 12, 14, 12, 2 if equipped else 1))
		grid.add_child(card)

		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 6)
		card.add_child(vb)

		var top := HBoxContainer.new()
		vb.add_child(top)

		var name_l := Label.new()
		name_l.text = th["name"]
		name_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		name_l.add_theme_font_override("font", UIThemeHelper.get_bold_font())
		top.add_child(name_l)

		var badge := Label.new()
		badge.text = "EQUIPPED" if equipped else ("OWNED" if owned else "LOCKED PREVIEW")
		badge.add_theme_font_size_override("font_size", 12)
		badge.add_theme_color_override("font_color", UIThemeHelper.ACCENT_EMERALD if owned else UIThemeHelper.ACCENT_GOLD)
		top.add_child(badge)

		var sub := Label.new()
		sub.text = th["subtitle"]
		sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		sub.add_theme_font_size_override("font_size", 13)
		sub.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
		vb.add_child(sub)

		# Colour swatch bar
		var swatch_row := HBoxContainer.new()
		swatch_row.add_theme_constant_override("separation", 6)
		vb.add_child(swatch_row)
		for key in ["board_base_color", "frame_color", "red", "green", "yellow", "blue"]:
			var sw := ColorRect.new()
			sw.custom_minimum_size = Vector2(22, 14)
			sw.color = th[key]
			swatch_row.add_child(sw)

		var btns := HBoxContainer.new()
		btns.add_theme_constant_override("separation", 8)
		vb.add_child(btns)

		var prev_btn := Button.new()
		prev_btn.text = "Live Preview"
		var cap_th: Dictionary = th
		prev_btn.pressed.connect(func():
			AudioManager.play_sfx("ui_click")
			preview_board.apply_theme(cap_th)
			for child in preview_board.get_children():
				if child is LudoToken3D:
					child.apply_theme(cap_th)
		)
		btns.add_child(prev_btn)

		var act_btn := Button.new()
		if equipped:
			act_btn.text = "Active"
			act_btn.disabled = true
		elif owned:
			act_btn.text = "Equip"
			UIThemeHelper.style_primary_button(act_btn, UIThemeHelper.ACCENT_EMERALD)
			act_btn.pressed.connect(func():
				AudioManager.play_sfx("ui_click")
				GameState.select_theme(tid)
				_switch_tab("themes")
			)
		else:
			# Purchases and rentals are server-side TRC Coin transactions in the web app; the game never grants ownership.
			act_btn.text = "Get in TRC Shop" if TrcBridge.is_connected_to_host() else "Locked"
			act_btn.disabled = not TrcBridge.is_connected_to_host()
			UIThemeHelper.style_primary_button(act_btn, UIThemeHelper.ACCENT_GOLD)
			act_btn.pressed.connect(func():
				AudioManager.play_sfx("ui_click")
				TrcBridge.send_ui_request("LEAVE_MATCH", {"destination": "themes", "themeId": tid})
			)
		btns.add_child(act_btn)


# --- TAB 6: STATISTICS ---

func _build_stats_tab() -> void:
	_add_section_title(_content_holder, "Player Statistics", "Offline practice results, saved on this device. Your ranked and online record lives in the TRC app.")

	var stat_grid := GridContainer.new()
	stat_grid.columns = 5
	stat_grid.add_theme_constant_override("h_separation", 10)
	_content_holder.add_child(stat_grid)

	var items: Array = [
		["Games Played", str(int(GameState.stats.get("games_played", 0)))],
		["Wins", str(int(GameState.stats.get("wins", 0)))],
		["Losses", str(int(GameState.stats.get("losses", 0)))],
		["Win Rate", "%.0f%%" % GameState.get_win_percentage()],
		["Favourite", GameState.get_favourite_ruleset()],
	]
	for it in items:
		var card := PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.14, 0.17, 0.23), UIThemeHelper.BORDER_SUBTLE, 10, 12, 10, 1))
		stat_grid.add_child(card)
		var vb := VBoxContainer.new()
		card.add_child(vb)
		var k := Label.new()
		k.text = it[0]
		k.add_theme_font_size_override("font_size", 12)
		k.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
		vb.add_child(k)
		var v := Label.new()
		v.text = it[1]
		v.add_theme_font_override("font", UIThemeHelper.get_bold_font())
		v.add_theme_font_size_override("font_size", 18)
		v.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
		vb.add_child(v)

	var rec_lbl := Label.new()
	rec_lbl.text = "Recent Matches"
	rec_lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	_content_holder.add_child(rec_lbl)

	var recent: Array = GameState.stats.get("recent_matches", [])
	if recent.is_empty():
		var empty := Label.new()
		empty.text = "No practice matches yet. Play the computer to start your offline history."
		empty.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
		_content_holder.add_child(empty)
	else:
		for m in recent:
			var row := Label.new()
			row.text = "• [%s] %s (%s) — %dP %s — Winner: %s" % [
				m.get("result", ""),
				m.get("ruleset", ""),
				m.get("version", ""),
				int(m.get("players", 4)),
				m.get("mode", ""),
				m.get("winner", ""),
			]
			row.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			_content_holder.add_child(row)

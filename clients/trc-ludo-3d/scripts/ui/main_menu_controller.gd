extends Node3D
## Main Menu & Lobby Hub for TRC Ludo 3D.
## Features a live 3D Ludo board preview backdrop and 6 complete navigation tabs:
## Quick Play, Play Computer, Private Rooms, Tournaments, Themes, and Statistics.

@onready var preview_pivot: Node3D = $PreviewPivot
@onready var preview_board: LudoBoard3D = $PreviewPivot/PreviewBoard
@onready var ui_layer: CanvasLayer = $UILayer

var _active_tab: String = "quick"
var _tab_buttons: Dictionary = {}
var _content_holder: Control
var _avatar_rect: TextureRect
var _sound_btn: Button

# Selection state
var _ruleset_id: int = LudoTypes.RulesetId.NAIJA
var _player_count: int = 4
var _human_color: int = LudoTypes.PlayerColor.RED
var _ai_difficulty: int = LudoTypes.Difficulty.NORMAL
var _quick_local_pass_play: bool = false

# Private room prototype state
var _room_name: String = "Lagos Weekend Table"
var _room_seats: int = 4
var _room_invites: Array[Dictionary] = [
	{"id": "TRC-Tunde88", "ready": true},
	{"id": "TRC-AmakaNG", "ready": true},
	{"id": "TRC-ChidiPro", "ready": false},
]

# Tournament selector state
var _tour_size: int = 8


func _ready() -> void:
	GameState.theme_changed.connect(_on_theme_changed)
	preview_board.apply_theme(LudoThemes.get_theme(GameState.selected_theme_id))
	_spawn_preview_tokens()
	_build_ui()
	_switch_tab("quick")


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

	# Safe clearance for Pillowfort host play button on top-left
	var left_pad := Control.new()
	left_pad.custom_minimum_size = Vector2(46, 1)
	header.add_child(left_pad)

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
		["quick", "Quick Play"],
		["computer", "Play Computer"],
		["private", "Private Rooms"],
		["tournaments", "Tournaments"],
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
		"quick": _build_quick_play_tab()
		"computer": _build_computer_tab()
		"private": _build_private_rooms_tab()
		"tournaments": _build_tournaments_tab()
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


# --- TAB 1: QUICK PLAY ---

func _build_quick_play_tab() -> void:
	_add_section_title(_content_holder, "Quick Play", "Jump straight into a 2, 3, or 4-player Ludo match. Players are never mixed across different rulesets.")
	_add_ruleset_selector(_content_holder, func(): _switch_tab("quick"))

	_add_choice_row(_content_holder, "Players:", [
		[2, "2 Players (Opposite)"],
		[3, "3 Players"],
		[4, "4 Players"],
	], _player_count, func(v): _player_count = v; _switch_tab("quick"))

	_add_choice_row(_content_holder, "Your Colour:", [
		[LudoTypes.PlayerColor.RED, "Red"],
		[LudoTypes.PlayerColor.GREEN, "Green"],
		[LudoTypes.PlayerColor.YELLOW, "Yellow"],
		[LudoTypes.PlayerColor.BLUE, "Blue"],
	], _human_color, func(v): _human_color = v; _switch_tab("quick"))

	_add_choice_row(_content_holder, "Table Type:", [
		[false, "Quick Match (CPU Fill)"],
		[true, "Local Pass & Play"],
	], _quick_local_pass_play, func(v): _quick_local_pass_play = v; _switch_tab("quick"))

	var launch := Button.new()
	launch.text = "START QUICK MATCH"
	launch.custom_minimum_size = Vector2(240, 50)
	UIThemeHelper.style_primary_button(launch, UIThemeHelper.ACCENT_EMERALD)
	launch.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		GameState.pending_match_config = {
			"mode": "quick",
			"ruleset_id": _ruleset_id,
			"player_count": _player_count,
			"human_color": _human_color,
			"ai_difficulty": LudoTypes.Difficulty.NORMAL,
			"all_human_local": _quick_local_pass_play,
			"custom_names": [],
			"tournament_match_id": "",
		}
		get_tree().change_scene_to_file("res://scenes/ludo_match.tscn")
	)
	_content_holder.add_child(launch)


# --- TAB 2: PLAY COMPUTER ---

func _build_computer_tab() -> void:
	_add_section_title(_content_holder, "Play Computer", "Play offline against 1 to 3 local CPU opponents using pure local strategy — no external APIs, strictly obeying the same rules.")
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
			"tournament_match_id": "",
		}
		get_tree().change_scene_to_file("res://scenes/ludo_match.tscn")
	)
	_content_holder.add_child(launch)


# --- TAB 3: PRIVATE ROOMS (MOCKED BACKEND ADAPTER PROTOTYPE) ---

func _build_private_rooms_tab() -> void:
	_add_section_title(_content_holder, "Private Rooms (Mock Lobby Prototype)", "Configure a private TRC room, invite player IDs, and check ready status. Uses mock lobby data ready for TRC backend integration.")

	var name_row := HBoxContainer.new()
	name_row.add_theme_constant_override("separation", 10)
	_content_holder.add_child(name_row)

	var nl := Label.new()
	nl.text = "Room Name:"
	nl.custom_minimum_size = Vector2(145, 0)
	nl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	name_row.add_child(nl)

	var name_edit := LineEdit.new()
	name_edit.text = _room_name
	name_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name_edit.text_changed.connect(func(t): _room_name = t)
	name_row.add_child(name_edit)

	_add_choice_row(_content_holder, "Room Seats:", [
		[2, "2 Seats"],
		[3, "3 Seats"],
		[4, "4 Seats"],
	], _room_seats, func(v): _room_seats = v; _switch_tab("private"))

	_add_choice_row(_content_holder, "Ruleset:", [
		[LudoTypes.RulesetId.NAIJA, "Naija (2 Dice)"],
		[LudoTypes.RulesetId.CLASSIC, "Classic (1 Die)"],
	], _ruleset_id, func(v): _ruleset_id = v; _switch_tab("private"))

	# Invite TRC Player ID row
	var inv_row := HBoxContainer.new()
	inv_row.add_theme_constant_override("separation", 10)
	_content_holder.add_child(inv_row)

	var il := Label.new()
	il.text = "Invite TRC ID:"
	il.custom_minimum_size = Vector2(145, 0)
	il.add_theme_font_override("font", UIThemeHelper.get_bold_font())
	inv_row.add_child(il)

	var id_edit := LineEdit.new()
	id_edit.placeholder_text = "e.g. TRC-KolaKing"
	id_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inv_row.add_child(id_edit)

	var add_btn := Button.new()
	add_btn.text = "Send Invite"
	add_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		var clean: String = id_edit.text.strip_edges()
		if clean != "":
			_room_invites.append({"id": clean, "ready": true})
			_switch_tab("private")
	)
	inv_row.add_child(add_btn)

	# Seated & Invited list
	var seat_box := VBoxContainer.new()
	seat_box.add_theme_constant_override("separation", 6)
	_content_holder.add_child(seat_box)

	var host_lbl := Label.new()
	host_lbl.text = "Seat 1 (Host): %s  —  READY" % GameState.player_name
	host_lbl.add_theme_color_override("font_color", UIThemeHelper.ACCENT_EMERALD)
	seat_box.add_child(host_lbl)

	var max_guests: int = _room_seats - 1
	for i in range(min(max_guests, _room_invites.size())):
		var inv: Dictionary = _room_invites[i]
		var g_row := HBoxContainer.new()
		g_row.add_theme_constant_override("separation", 10)
		seat_box.add_child(g_row)

		var gl := Label.new()
		gl.text = "Seat %d: %s  —  %s" % [i + 2, inv["id"], "READY" if inv["ready"] else "WAITING"]
		gl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		gl.add_theme_color_override("font_color", UIThemeHelper.ACCENT_EMERALD if inv["ready"] else UIThemeHelper.ACCENT_GOLD)
		g_row.add_child(gl)

		var tog := Button.new()
		tog.text = "Toggle Ready"
		var cap_i: int = i
		tog.pressed.connect(func():
			AudioManager.play_sfx("ui_click")
			_room_invites[cap_i]["ready"] = not _room_invites[cap_i]["ready"]
			_switch_tab("private")
		)
		g_row.add_child(tog)

	var start_room_btn := Button.new()
	start_room_btn.text = "START PRIVATE ROOM MATCH"
	start_room_btn.custom_minimum_size = Vector2(260, 48)
	UIThemeHelper.style_primary_button(start_room_btn, UIThemeHelper.ACCENT_EMERALD)
	start_room_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		var names: Array = [GameState.player_name]
		for i in range(min(_room_seats - 1, _room_invites.size())):
			names.append(_room_invites[i]["id"])
		GameState.pending_match_config = {
			"mode": "private",
			"ruleset_id": _ruleset_id,
			"player_count": _room_seats,
			"human_color": _human_color,
			"ai_difficulty": LudoTypes.Difficulty.NORMAL,
			"all_human_local": false,
			"custom_names": names,
			"tournament_match_id": "",
		}
		get_tree().change_scene_to_file("res://scenes/ludo_match.tscn")
	)
	_content_holder.add_child(start_room_btn)


# --- TAB 4: TOURNAMENTS (8, 16, 32 KNOCKOUT BRACKETS) ---

func _build_tournaments_tab() -> void:
	_add_section_title(_content_holder, "Tournaments (Knockout Bracket Prototype)", "8, 16, or 32-player knockout brackets. Max 4 players per match. Play your own live 3D match and advance verified winners!")

	_add_choice_row(_content_holder, "Bracket Size:", [
		[8, "8 Players (2 -> Final)"],
		[16, "16 Players (4 -> Final)"],
		[32, "32 Players (8 -> 2 -> Final)"],
	], _tour_size, func(v): _tour_size = v; _switch_tab("tournaments"))

	_add_choice_row(_content_holder, "Ruleset:", [
		[LudoTypes.RulesetId.NAIJA, "Naija (2 Dice)"],
		[LudoTypes.RulesetId.CLASSIC, "Classic (1 Die)"],
	], _ruleset_id, func(v): _ruleset_id = v; _switch_tab("tournaments"))

	var action_row := HBoxContainer.new()
	action_row.add_theme_constant_override("separation", 10)
	_content_holder.add_child(action_row)

	var create_btn := Button.new()
	create_btn.text = "Create New Bracket"
	UIThemeHelper.style_primary_button(create_btn, UIThemeHelper.ACCENT_GOLD)
	create_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		GameState.active_tournament = LudoTournament.new()
		GameState.active_tournament.create_tournament(_tour_size, _ruleset_id, GameState.player_name)
		_switch_tab("tournaments")
	)
	action_row.add_child(create_btn)

	if GameState.active_tournament == null:
		GameState.active_tournament = LudoTournament.new()
		GameState.active_tournament.create_tournament(_tour_size, _ruleset_id, GameState.player_name)

	var tour: LudoTournament = GameState.active_tournament
	var my_match: Dictionary = tour.get_human_active_match()

	if not my_match.is_empty():
		var play_m_btn := Button.new()
		play_m_btn.text = "PLAY MY MATCH (%s)" % my_match["label"]
		UIThemeHelper.style_primary_button(play_m_btn, UIThemeHelper.ACCENT_EMERALD)
		play_m_btn.pressed.connect(func():
			AudioManager.play_sfx("ui_click")
			var plist: Array = my_match["players"]
			GameState.pending_match_config = {
				"mode": "tournament",
				"ruleset_id": tour.ruleset_id,
				"player_count": plist.size(),
				"human_color": _human_color,
				"ai_difficulty": LudoTypes.Difficulty.NORMAL,
				"all_human_local": false,
				"custom_names": plist.duplicate(),
				"tournament_match_id": my_match["match_id"],
			}
			get_tree().change_scene_to_file("res://scenes/ludo_match.tscn")
		)
		action_row.add_child(play_m_btn)

	var sim_btn := Button.new()
	sim_btn.text = "Simulate Other Matches"
	sim_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click")
		tour.simulate_remaining_in_current_round(false if my_match.is_empty() else true)
		_switch_tab("tournaments")
	)
	action_row.add_child(sim_btn)

	if tour.champion != "":
		var champ_lbl := Label.new()
		champ_lbl.text = "TOURNAMENT CHAMPION: %s" % tour.champion
		champ_lbl.add_theme_font_override("font", UIThemeHelper.get_bold_font())
		champ_lbl.add_theme_font_size_override("font_size", 20)
		champ_lbl.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
		_content_holder.add_child(champ_lbl)

	# Render bracket rounds side-by-side
	var rounds_hbox := HBoxContainer.new()
	rounds_hbox.add_theme_constant_override("separation", 14)
	_content_holder.add_child(rounds_hbox)

	for r_idx in range(tour.rounds.size()):
		var r_col := VBoxContainer.new()
		r_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		r_col.add_theme_constant_override("separation", 8)
		rounds_hbox.add_child(r_col)

		var r_title := Label.new()
		r_title.text = "ROUND %d" % (r_idx + 1) if r_idx < tour.rounds.size() - 1 else "FINAL"
		r_title.add_theme_font_override("font", UIThemeHelper.get_bold_font())
		r_title.add_theme_color_override("font_color", UIThemeHelper.ACCENT_GOLD)
		r_col.add_child(r_title)

		for m in tour.rounds[r_idx]:
			var m_card := PanelContainer.new()
			var is_mine: bool = m["has_human"]
			m_card.add_theme_stylebox_override("panel", UIThemeHelper.make_panel_style(Color(0.14, 0.17, 0.23), UIThemeHelper.ACCENT_GOLD if is_mine else UIThemeHelper.BORDER_SUBTLE, 10, 10, 8, 2 if is_mine else 1))
			r_col.add_child(m_card)

			var mv := VBoxContainer.new()
			mv.add_theme_constant_override("separation", 3)
			m_card.add_child(mv)

			var ml := Label.new()
			ml.text = "%s  [%s]" % [m["label"], m["status"]]
			ml.add_theme_font_override("font", UIThemeHelper.get_bold_font())
			ml.add_theme_font_size_override("font_size", 13)
			mv.add_child(ml)

			var pl := Label.new()
			pl.text = ", ".join(m["players"])
			pl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			pl.add_theme_font_size_override("font_size", 12)
			pl.add_theme_color_override("font_color", UIThemeHelper.TEXT_MUTED)
			mv.add_child(pl)

			if m["winner"] != "":
				var wl := Label.new()
				wl.text = "Winner: %s" % m["winner"]
				wl.add_theme_font_size_override("font_size", 12)
				wl.add_theme_color_override("font_color", UIThemeHelper.ACCENT_EMERALD)
				mv.add_child(wl)


# --- TAB 5: THEMES & COSMETIC SHOP PREVIEW ---

func _build_themes_tab() -> void:
	_add_section_title(_content_holder, "Board Themes & Cosmetic Preview", "Cosmetic only — board layout and rules never change. Click Preview to inspect live on the 3D board behind this panel. (Demo ownership; no real TRC wallet.)")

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
			act_btn.text = "Demo Unlock"
			UIThemeHelper.style_primary_button(act_btn, UIThemeHelper.ACCENT_GOLD)
			act_btn.pressed.connect(func():
				AudioManager.play_sfx("token_release")
				GameState.demo_unlock_theme(tid)
				_switch_tab("themes")
			)
		btns.add_child(act_btn)


# --- TAB 6: STATISTICS ---

func _build_stats_tab() -> void:
	_add_section_title(_content_holder, "Player Statistics", "Saved persistently across sessions via Pillowfort Storage.")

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
		empty.text = "No completed matches yet. Start a Quick Play or Computer match to record your history!"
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

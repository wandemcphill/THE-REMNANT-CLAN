class_name EconomyHudController
extends Control
## Whole HUD, built in code (no hidden state): top bar, player cards, tabbed side panel (standings,
## portfolio/trades, social, room, tournament), bottom action dock and centre overlays.
## It renders authoritative snapshots only and forwards user intent through `action_requested`.

signal action_requested(action_type: String, payload: Dictionary)
signal camera_preset_requested(preset_name: String)
signal chat_requested(text: String)
signal room_action_requested(payload: Dictionary)
signal tournament_action_requested(payload: Dictionary)
signal exit_requested
signal gift_picker_requested
signal quality_cycle_requested

const COMPACT_WIDTH := 980.0

var _top_status: Label
var _top_clock: Label
var _top_mode: Label
var _top_season: Label
var _top_conn: Label
var _banner: Label
var _players_box: VBoxContainer
var _tabs: TabContainer
var _side: PanelContainer
var _standings_box: VBoxContainer
var _toasts: VBoxContainer
var _prison_banner: Label
var _demo_tag: Label

var dock: ActionDock
var event_dialog: EventDialog
var properties_panel: PropertiesPanel
var pause_overlay: UnanimousPauseController
var result_overlay: ResultOverlay
var social: SpectatorSocialController
var room_panel: RoomSetupController
var tournament_panel: TournamentBracketController

var _last_snapshot: Dictionary = {}

func _ready() -> void:
	theme = UiKit.make_theme()
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_build()
	get_viewport().size_changed.connect(_apply_layout)
	_apply_layout()

func _build() -> void:
	# ── top bar
	var top := UiKit.panel(UiKit.PANEL_BG, 8)
	top.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top.offset_left = 10
	top.offset_right = -10
	top.offset_top = 8
	top.offset_bottom = 56
	add_child(top)
	var top_row := UiKit.hbox(18)
	top.add_child(top_row)
	_top_status = UiKit.label("TRC Lagos Property Tycoon", 18, UiKit.GOLD)
	top_row.add_child(_top_status)
	_top_clock = UiKit.label("--:--", 18)
	top_row.add_child(_top_clock)
	_top_mode = UiKit.label("", 14, UiKit.MUTED)
	top_row.add_child(_top_mode)
	_top_season = UiKit.label("", 14, UiKit.MUTED)
	_top_season.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_row.add_child(_top_season)
	_top_conn = UiKit.label("", 13, UiKit.MUTED)
	top_row.add_child(_top_conn)
	var quality := UiKit.button("Quality")
	quality.custom_minimum_size = Vector2(80, 36)
	quality.pressed.connect(func(): quality_cycle_requested.emit())
	top_row.add_child(quality)

	# ── banner under the top bar
	_banner = UiKit.label("", 16)
	_banner.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_banner.offset_top = 62
	_banner.offset_left = -300
	_banner.offset_right = 300
	_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_banner.add_theme_color_override("font_outline_color", Color.BLACK)
	_banner.add_theme_constant_override("outline_size", 6)
	add_child(_banner)

	# ── left: players
	var left := UiKit.panel(UiKit.PANEL_BG, 8)
	left.name = "PlayersPanel"
	left.set_anchors_preset(Control.PRESET_TOP_LEFT)
	left.offset_left = 10
	left.offset_top = 96
	left.offset_right = 290
	add_child(left)
	_players_box = UiKit.vbox(6)
	left.add_child(_players_box)

	# ── right: tabs
	_side = UiKit.panel(UiKit.PANEL_BG, 6)
	_side.name = "SidePanel"
	add_child(_side)
	_tabs = TabContainer.new()
	_side.add_child(_tabs)
	var standings_scroll := _scroll("Standings")
	_standings_box = UiKit.vbox(6)
	standings_scroll.add_child(_standings_box)
	var props_scroll := _scroll("Portfolio")
	properties_panel = PropertiesPanel.new()
	properties_panel.action_requested.connect(func(a, p): action_requested.emit(a, p))
	props_scroll.add_child(properties_panel)
	social = SpectatorSocialController.new()
	social.name = "Social"
	social.camera_preset_selected.connect(func(n): camera_preset_requested.emit(n))
	social.chat_submitted.connect(func(t): chat_requested.emit(t))
	social.gift_picker_requested.connect(func(): gift_picker_requested.emit())
	_tabs.add_child(social)
	room_panel = RoomSetupController.new()
	room_panel.name = "Room"
	room_panel.room_action_requested.connect(func(p): room_action_requested.emit(p))
	var room_scroll := _scroll("Room")
	room_scroll.add_child(room_panel)
	tournament_panel = TournamentBracketController.new()
	tournament_panel.tournament_action_requested.connect(func(p): tournament_action_requested.emit(p))
	var t_scroll := _scroll("Tournament")
	t_scroll.add_child(tournament_panel)

	# ── bottom dock
	dock = ActionDock.new()
	dock.name = "ActionDock"
	dock.add_theme_stylebox_override("panel", UiKit.style())
	dock.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	dock.action_requested.connect(func(a, p): action_requested.emit(a, p))
	add_child(dock)

	# ── centre overlays
	event_dialog = EventDialog.new()
	event_dialog.choice_selected.connect(func(cid): action_requested.emit("RESOLVE_EVENT_CHOICE", {"choiceId": cid}))
	_centre(event_dialog)
	pause_overlay = UnanimousPauseController.new()
	pause_overlay.action_requested.connect(func(a, p): action_requested.emit(a, p))
	_centre(pause_overlay)
	result_overlay = ResultOverlay.new()
	result_overlay.exit_requested.connect(func(): exit_requested.emit())
	_centre(result_overlay)

	_prison_banner = UiKit.label("", 40, UiKit.BAD)
	_prison_banner.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_prison_banner.offset_top = 120
	_prison_banner.offset_left = -500
	_prison_banner.offset_right = 500
	_prison_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_prison_banner.add_theme_color_override("font_outline_color", Color.BLACK)
	_prison_banner.add_theme_constant_override("outline_size", 12)
	_prison_banner.visible = false
	add_child(_prison_banner)

	_toasts = UiKit.vbox(4)
	_toasts.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_toasts.offset_left = 10
	_toasts.offset_bottom = -90
	_toasts.offset_top = -260
	_toasts.offset_right = 340
	_toasts.alignment = BoxContainer.ALIGNMENT_END
	_toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_toasts)

	_demo_tag = UiKit.label("", 14, UiKit.BAD)
	_demo_tag.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_demo_tag.offset_left = -420
	_demo_tag.offset_top = -30
	_demo_tag.offset_right = -10
	_demo_tag.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	add_child(_demo_tag)

func _scroll(tab_name: String) -> ScrollContainer:
	var sc := ScrollContainer.new()
	sc.name = tab_name
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_tabs.add_child(sc)
	return sc

func _centre(c: Control) -> void:
	c.set_anchors_preset(Control.PRESET_CENTER)
	c.grow_horizontal = Control.GROW_DIRECTION_BOTH
	c.grow_vertical = Control.GROW_DIRECTION_BOTH
	add_child(c)

func _apply_layout() -> void:
	var size := get_viewport_rect().size
	var compact := size.x < COMPACT_WIDTH
	var w := 280.0 if compact else 360.0
	_side.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_side.offset_right = -10
	_side.offset_left = -10 - w
	_side.offset_top = 64
	_side.offset_bottom = minf(64.0 + 400.0, maxf(260.0, size.y - 150.0))
	_side.visible = not compact or _tabs.current_tab >= 0
	var left := get_node_or_null("PlayersPanel") as Control
	if left:
		left.offset_right = 10 + (200.0 if compact else 280.0)
	if dock:
		dock.offset_left = -size.x * 0.4
		dock.offset_right = size.x * 0.4
		dock.offset_top = -120
		dock.offset_bottom = -10

# ───────────────────────────── public API ─────────────────────────────

func set_demo(enabled: bool) -> void:
	_demo_tag.text = "DEMO PREVIEW - no server, no money, nothing is saved" if enabled else ""

func set_bridge_state(state: String) -> void:
	match state:
		"connected":
			_top_conn.text = "Connected"
			_top_conn.add_theme_color_override("font_color", UiKit.GOOD)
		"handshaking":
			_top_conn.text = "Connecting to TRC..."
			_top_conn.add_theme_color_override("font_color", UiKit.GOLD)
		"blocked":
			_top_conn.text = "Blocked: untrusted host"
			_top_conn.add_theme_color_override("font_color", UiKit.BAD)
		_:
			_top_conn.text = "Standalone"
			_top_conn.add_theme_color_override("font_color", UiKit.MUTED)

func toast(text: String, color: Color = UiKit.TEXT) -> void:
	var l := UiKit.label(text, 15, color)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size = Vector2(300, 0)
	l.add_theme_stylebox_override("normal", UiKit.style(Color(0.05, 0.06, 0.1, 0.9), 8, PANEL_BORDER_FALLBACK, 8))
	_toasts.add_child(l)
	while _toasts.get_child_count() > 3:
		var old := _toasts.get_child(0)
		_toasts.remove_child(old)
		old.queue_free()
	get_tree().create_timer(4.0).timeout.connect(func():
		if is_instance_valid(l):
			l.queue_free())

const PANEL_BORDER_FALLBACK := Color(1, 1, 1, 0.12)

func show_dice(dice: Array) -> void:
	dock.show_dice(dice)

func show_prison_banner(text: String) -> void:
	_prison_banner.text = text
	_prison_banner.visible = true
	_prison_banner.modulate.a = 1.0
	if QualitySettings.reduced_motion:
		get_tree().create_timer(3.0).timeout.connect(func(): _prison_banner.visible = false)
		return
	var tw := create_tween()
	_prison_banner.scale = Vector2(0.6, 0.6)
	_prison_banner.pivot_offset = Vector2(500, 20)
	tw.tween_property(_prison_banner, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK)
	tw.tween_interval(2.4)
	tw.tween_property(_prison_banner, "modulate:a", 0.0, 0.5)
	tw.tween_callback(func(): _prison_banner.visible = false)

func render_snapshot(s: Dictionary) -> void:
	_last_snapshot = s
	var room: Dictionary = s.get("room", {})
	var pause: Dictionary = s.get("pause", {})
	_top_status.text = "Round %d" % int(s.get("round", 1))
	var clock: Dictionary = s.get("clock", {})
	if str(room.get("objective", "")) == "TIMED_CHAMPIONSHIP":
		_top_clock.text = "Time left %s" % SnapshotModel.fmt_clock(clock.get("remainingMs", null))
	else:
		_top_clock.text = "Bankruptcy championship"
	var mode_text := str(room.get("mode", "")).replace("_", " ").capitalize()
	_top_mode.text = "%s%s" % [mode_text, "  |  real value" if bool(room.get("realValue", false)) else "  |  no stake"]
	_banner.text = str(s.get("banner", ""))
	if str(pause.get("status", "ACTIVE")) != "ACTIVE":
		_banner.text = UnanimousPauseController.banner_label(str(pause.get("status", "")))
	_render_players(s)
	_render_standings(s)
	var is_spec := SnapshotModel.viewer_role(s) != "player"
	social.set_spectator_mode(is_spec)
	properties_panel.render(s)
	dock.render(s)
	event_dialog.render(s)
	pause_overlay.render(s)
	result_overlay.render(s)

func set_season_text(text: String) -> void:
	_top_season.text = text

func set_presence(players: int, spectators: int) -> void:
	social.set_presence(players, spectators)

func _render_players(s: Dictionary) -> void:
	UiKit.clear_children(_players_box)
	var current := str(s.get("currentPlayerId", ""))
	var me := SnapshotModel.viewer_player_id(s)
	for p in s.get("players", []):
		var pd: Dictionary = p
		var row := UiKit.panel(Color(0.1, 0.12, 0.19, 0.95) if str(pd.get("id", "")) != current else Color(0.2, 0.16, 0.06, 0.97), 6)
		var v := UiKit.vbox(2)
		row.add_child(v)
		var head := UiKit.hbox(6)
		v.add_child(head)
		var chip := ColorRect.new()
		chip.custom_minimum_size = Vector2(12, 12)
		chip.color = SnapshotModel.hex_color(str(pd.get("colorHex", "")))
		head.add_child(chip)
		var name_text := str(pd.get("name", ""))
		if str(pd.get("id", "")) == me:
			name_text += " (you)"
		head.add_child(UiKit.label(name_text, 15, UiKit.GOLD if str(pd.get("id", "")) == current else UiKit.TEXT))
		v.add_child(UiKit.label("Cash %s" % SnapshotModel.fmt_money(pd.get("cash", 0)), 14))
		var extra := "Net %s | %d props" % [SnapshotModel.fmt_money(pd.get("netWorth", 0)), (pd.get("propertyIds", []) as Array).size()]
		if int(pd.get("debt", 0)) > 0:
			extra += " | debt %s" % SnapshotModel.fmt_money(pd.get("debt", 0))
		v.add_child(UiKit.label(extra, 12, UiKit.MUTED))
		var badges: Array = []
		if typeof(pd.get("prison", null)) == TYPE_DICTIONARY:
			badges.append("IN %s (%d)" % [str(((pd["prison"] as Dictionary).get("prisonId", "")).replace("_prison", "")).to_upper(), int((pd["prison"] as Dictionary).get("turnsRemaining", 0))])
		if bool(pd.get("isBankrupt", false)):
			badges.append("BANKRUPT")
		if not bool(pd.get("connected", true)):
			badges.append("OFFLINE")
		if bool(pd.get("hasPendingMove", false)):
			badges.append("STUCK IN TRAFFIC")
		if not badges.is_empty():
			v.add_child(UiKit.label(" | ".join(badges), 12, UiKit.BAD))
		_players_box.add_child(row)

func _render_standings(s: Dictionary) -> void:
	UiKit.clear_children(_standings_box)
	for row in s.get("standings", []):
		var d: Dictionary = row
		_standings_box.add_child(UiKit.label("#%d %s" % [int(d.get("rank", 0)), str(d.get("name", ""))], 16, UiKit.GOLD if int(d.get("rank", 0)) == 1 else UiKit.TEXT))
		_standings_box.add_child(UiKit.label("  net %s  cash %s  buildings %s" % [SnapshotModel.fmt_money(d.get("netWorth", 0)), SnapshotModel.fmt_money(d.get("cash", 0)), SnapshotModel.fmt_money(d.get("buildingValue", 0))], 12, UiKit.MUTED))
	var cap: Dictionary = _last_snapshot.get("capabilities", {})
	if bool(cap.get("topUpAllowed", false)) and SnapshotModel.viewer_role(_last_snapshot) == "player":
		_standings_box.add_child(HSeparator.new())
		_standings_box.add_child(UiKit.label("Capital top-up (Capitalist mode)", 14, UiKit.GOLD))
		for pack in cap.get("topUpPacks", []):
			var pd: Dictionary = pack
			var b := UiKit.button("%s (+%s)" % [str(pd.get("label", "")), SnapshotModel.fmt_money(pd.get("cash", 0))])
			var pack_id := str(pd.get("packId", ""))
			b.pressed.connect(func():
				# The host performs the wallet debit on the server; this only asks.
				room_action_requested.emit({"action": "topup", "packId": pack_id}))
			_standings_box.add_child(b)

func render_room(data: Dictionary) -> void:
	room_panel.render_room(data)

func render_tournament(data: Dictionary) -> void:
	tournament_panel.update_tournament_state(data)

func render_chat(data: Dictionary) -> void:
	social.render_chat(data)

func show_gift(data: Dictionary) -> void:
	social.show_gift_cue(data)

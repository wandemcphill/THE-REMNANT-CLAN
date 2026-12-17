extends Node
## Main Application Shell coordinating the live 3D Broadcast Studio, Top Header Bar,
## Collapsible Responsive Navigation Rail across all 20 screens, Smooth Screen Transitions,
## Offline/Notification Banner, and Settings Modal.

@onready var studio: BroadcastController = $BroadcastStudio
@onready var ui_layer: CanvasLayer = $UILayer
@onready var root_control: Control = $UILayer/RootControl

var _backdrop_dim: ColorRect
var _screen_host: Control
var _nav_panel: PanelContainer
var _nav_rail: VBoxContainer
var _nav_buttons: Dictionary = {}
var _screens: Dictionary = {}
var _clock_lbl: Label
var _entry_bal_lbl: Label
var _prize_bal_lbl: Label
var _net_badge: Label
var _mute_btn: Button
var _menu_btn: Button
var _toast_panel: PanelContainer
var _toast_lbl: Label
var _settings_modal: SettingsModal
var _active_tween: Tween = null

const STUDIO_TRANSPARENT_SCREENS := [
	"broadcast_studio",
	"wheel_presentation",
	"winner_reveal",
	"winner_celebration",
	"spectator_chat",
	"gifts_reactions",
]

const NAV_ITEMS: Array[Array] = [
	["raffle_home", "1. Raffle Home"],
	["seven_draws", "2. Seven Draws"],
	["draw_details", "3. Draw Details"],
	["ticket_selection", "4. Buy Tickets"],
	["purchase_confirmation", "5. Confirm Tx"],
	["ticket_receipt", "6. Ticket Receipt"],
	["my_tickets", "7. My Tickets"],
	["my_history", "8. My History"],
	["broadcast_lobby", "9. Live Lobby"],
	["broadcast_studio", "10. 3D Studio"],
	["wheel_presentation", "11. 3D Wheel"],
	["winner_reveal", "12. Winner Reveal"],
	["winner_celebration", "13. Celebration"],
	["results_history", "14. Results"],
	["draw_verification", "15. Verification"],
	["sponsored_rounds", "16. Sponsored"],
	["sponsor_games", "16b. Affiliate Games"],
	["spectator_chat", "17. Live Chat"],
	["gifts_reactions", "18. Studio Gifts"],
	["admin_draws", "19. Admin Draws"],
	["admin_broadcast", "20. Admin Studio"],
]


func _ready() -> void:
	root_control.theme = TRCTheme.get_theme()
	_build_shell()
	_instantiate_all_20_screens()

	ApplicationState.screen_change_requested.connect(_on_screen_requested)
	ApplicationState.balances_updated.connect(_on_balances_updated)
	ApplicationState.notification_pushed.connect(_on_notification_pushed)
	NetworkManager.connection_state_changed.connect(_on_connection_changed)

	_on_balances_updated(ApplicationState.available_entry_balance, ApplicationState.withdrawable_prize_balance)
	_on_screen_requested("raffle_home", {})


func _process(_delta: float) -> void:
	if _clock_lbl != null:
		_clock_lbl.text = AppConfig.format_current_clock()


func _build_shell() -> void:
	_backdrop_dim = ColorRect.new()
	_backdrop_dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_backdrop_dim.color = Color(0.025, 0.048, 0.105, 0.85)
	_backdrop_dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root_control.add_child(_backdrop_dim)

	var main_vb := VBoxContainer.new()
	main_vb.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	main_vb.add_theme_constant_override("separation", 0)
	main_vb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root_control.add_child(main_vb)

	# Top Broadcast Header Bar
	var header := TRCUIFactory.make_panel(Color(0.03, 0.06, 0.13, 0.96), TRCTheme.COL_BORDER, 14, 8)
	header.custom_minimum_size = Vector2(0, 52)
	var h_row := HBoxContainer.new()
	h_row.add_theme_constant_override("separation", 10)
	h_row.alignment = BoxContainer.ALIGNMENT_CENTER
	header.add_child(h_row)

	_menu_btn = TRCUIFactory.make_secondary_button("Menu", func() -> void:
		if _nav_panel != null:
			_nav_panel.visible = not _nav_panel.visible
	)
	_menu_btn.custom_minimum_size = Vector2(68, 32)
	h_row.add_child(_menu_btn)

	var emblem_tex: Variant = load("res://assets/textures/trc_emblem.jpg")
	if emblem_tex is Texture2D:
		var logo := TextureRect.new()
		logo.texture = emblem_tex
		logo.custom_minimum_size = Vector2(32, 32)
		logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		h_row.add_child(logo)

	h_row.add_child(TRCUIFactory.make_heading("TRC RAFFLE", 18, TRCTheme.COL_GOLD_LIGHT))
	h_row.add_child(TRCUIFactory.make_badge("MOCK DEMO", TRCTheme.COL_AMBER))

	_clock_lbl = TRCUIFactory.make_mono("19:30:00 WAT", 13, TRCTheme.COL_CYAN)
	h_row.add_child(_clock_lbl)

	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h_row.add_child(sp)

	_entry_bal_lbl = TRCUIFactory.make_mono("Entry: 12,500 TRC", 13, TRCTheme.COL_GOLD_LIGHT)
	h_row.add_child(_entry_bal_lbl)
	_prize_bal_lbl = TRCUIFactory.make_mono("Prize: 63,000 TRC", 13, TRCTheme.COL_EMERALD)
	h_row.add_child(_prize_bal_lbl)

	_net_badge = TRCUIFactory.make_mono("ONLINE", 12, TRCTheme.COL_EMERALD)
	h_row.add_child(_net_badge)

	_mute_btn = TRCUIFactory.make_secondary_button("Audio: ON", func() -> void:
		AudioController.toggle_mute()
		_mute_btn.text = "Audio: OFF" if AudioController.is_muted else "Audio: ON"
	)
	_mute_btn.custom_minimum_size = Vector2(88, 32)
	h_row.add_child(_mute_btn)

	var set_btn := TRCUIFactory.make_secondary_button("Settings", func() -> void:
		if _settings_modal != null:
			_settings_modal.visible = true
	)
	set_btn.custom_minimum_size = Vector2(80, 32)
	h_row.add_child(set_btn)
	main_vb.add_child(header)

	# Body Row: Collapsible Left Navigation Rail + Right Active Screen Host
	var body_hb := HBoxContainer.new()
	body_hb.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_hb.add_theme_constant_override("separation", 0)
	body_hb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	main_vb.add_child(body_hb)

	_nav_panel = TRCUIFactory.make_panel(Color(0.03, 0.06, 0.13, 0.92), TRCTheme.COL_BORDER, 8, 8)
	_nav_panel.custom_minimum_size = Vector2(188, 0)
	body_hb.add_child(_nav_panel)

	var nav_scroll := ScrollContainer.new()
	nav_scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	nav_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_nav_panel.add_child(nav_scroll)

	_nav_rail = VBoxContainer.new()
	_nav_rail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_nav_rail.add_theme_constant_override("separation", 4)
	nav_scroll.add_child(_nav_rail)

	for item in NAV_ITEMS:
		var sid: String = str(item[0])
		var slbl: String = str(item[1])
		var btn := TRCUIFactory.make_secondary_button(slbl, func() -> void:
			ApplicationState.navigate_to(sid)
		)
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.custom_minimum_size = Vector2(164, 30)
		_nav_rail.add_child(btn)
		_nav_buttons[sid] = btn

	_screen_host = Control.new()
	_screen_host.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_screen_host.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_screen_host.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body_hb.add_child(_screen_host)

	# Floating Toast Notification
	_toast_panel = TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_GOLD, 16, 10)
	_toast_panel.visible = false
	_toast_panel.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_toast_panel.offset_left = -460
	_toast_panel.offset_top = -124
	_toast_panel.offset_right = -18
	_toast_panel.offset_bottom = -70
	_toast_lbl = TRCUIFactory.make_body("", 13, TRCTheme.COL_WHITE)
	_toast_panel.add_child(_toast_lbl)
	root_control.add_child(_toast_panel)

	# Broadcast Host Voiceover Caption Overlay (purely passive, never swallows input)
	var caption_wrap := CenterContainer.new()
	caption_wrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	caption_wrap.set_anchors_preset(Control.PRESET_TOP_WIDE)
	caption_wrap.offset_left = 200
	caption_wrap.offset_right = -20
	caption_wrap.offset_top = 112
	caption_wrap.offset_bottom = 160
	var host_caption := HostCaptionBar.new()
	host_caption.custom_minimum_size = Vector2(760, 0)
	caption_wrap.add_child(host_caption)
	root_control.add_child(caption_wrap)

	# Settings Modal
	_settings_modal = SettingsModal.new()
	_settings_modal.visible = false
	root_control.add_child(_settings_modal)


func _instantiate_all_20_screens() -> void:
	var screen_map: Dictionary = {
		"raffle_home": ScreenRaffleHome.new(),
		"seven_draws": ScreenSevenDraws.new(),
		"draw_details": ScreenDrawDetails.new(),
		"ticket_selection": ScreenTicketSelection.new(),
		"purchase_confirmation": ScreenPurchaseConfirmation.new(),
		"ticket_receipt": ScreenTicketReceipt.new(),
		"my_tickets": ScreenMyTickets.new(),
		"my_history": ScreenMyHistory.new(),
		"broadcast_lobby": ScreenBroadcastLobby.new(),
		"broadcast_studio": ScreenStudioHUD.new(),
		"wheel_presentation": ScreenWheelPresentation.new(),
		"winner_reveal": ScreenWinnerReveal.new(),
		"winner_celebration": ScreenWinnerCelebration.new(),
		"results_history": ScreenResultsHistory.new(),
		"draw_verification": ScreenDrawVerification.new(),
		"sponsored_rounds": ScreenSponsoredRounds.new(),
		"sponsor_games": ScreenSponsorGames.new(),
		"spectator_chat": ScreenSpectatorChat.new(),
		"gifts_reactions": ScreenGiftsReactions.new(),
		"admin_draws": ScreenAdminDraws.new(),
		"admin_broadcast": ScreenAdminBroadcast.new(),
	}
	for sid in screen_map.keys():
		var ctrl: Control = screen_map[sid]
		ctrl.visible = false
		_screen_host.add_child(ctrl)
		_screens[sid] = ctrl


func _on_screen_requested(screen_id: String, params: Dictionary) -> void:
	if not _screens.has(screen_id):
		screen_id = "raffle_home"
	for sid in _screens.keys():
		var ctrl: Control = _screens[sid]
		ctrl.visible = (sid == screen_id)
	for sid in _nav_buttons.keys():
		var btn: Button = _nav_buttons[sid]
		if sid == screen_id:
			btn.add_theme_color_override("font_color", TRCTheme.COL_GOLD_LIGHT)
		else:
			btn.add_theme_color_override("font_color", TRCTheme.COL_WHITE)

	_backdrop_dim.visible = not STUDIO_TRANSPARENT_SCREENS.has(screen_id)
	var active: Control = _screens[screen_id]
	if active.has_method("on_screen_entered"):
		active.call("on_screen_entered", params, studio)

	# Smooth fade-in screen transition (respects Reduced Motion)
	if not AppConfig.reduced_motion:
		if _active_tween != null and _active_tween.is_valid():
			_active_tween.kill()
		active.modulate.a = 0.0
		_active_tween = create_tween()
		_active_tween.tween_property(active, "modulate:a", 1.0, 0.18).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	else:
		active.modulate.a = 1.0


func _on_balances_updated(entry_bal: int, prize_bal: int) -> void:
	if _entry_bal_lbl != null:
		_entry_bal_lbl.text = "Entry: %s" % TRCApiContracts.format_trc(entry_bal)
	if _prize_bal_lbl != null:
		_prize_bal_lbl.text = "Prize: %s" % TRCApiContracts.format_trc(prize_bal)


func _on_connection_changed(online: bool) -> void:
	if _net_badge != null:
		_net_badge.text = "ONLINE" if online else "OFFLINE"
		_net_badge.add_theme_color_override("font_color", TRCTheme.COL_EMERALD if online else TRCTheme.COL_CRIMSON)
	_on_notification_pushed(
		"Reconnected to TRC Mock Backend — state refreshed." if online else "Connection lost — offline mode active.",
		"success" if online else "error"
	)


func _on_notification_pushed(text: String, _kind: String) -> void:
	if _toast_lbl == null or _toast_panel == null:
		return
	_toast_lbl.text = text
	_toast_panel.visible = true
	await get_tree().create_timer(3.5).timeout
	if is_instance_valid(_toast_panel):
		_toast_panel.visible = false

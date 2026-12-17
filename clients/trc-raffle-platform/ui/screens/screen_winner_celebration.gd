class_name ScreenWinnerCelebration
extends Control
## Screen 13: Winner Celebration — Replayable gold spark fountains, confetti, brass fanfare, and verified winner showcase.

var _studio: BroadcastController = null
var _draw_id: String = "TRC-2026-12-13-D4"
var _winner_data: Dictionary = {}
var _card_vb: VBoxContainer = null


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_hud()


func on_screen_entered(params: Dictionary, studio: BroadcastController) -> void:
	_studio = studio
	if params.has("draw_id"):
		_draw_id = str(params["draw_id"])
	var outcome: Dictionary = RaffleManager.request_backend_outcome(_draw_id)
	var list: Variant = outcome.get("settled_winners", [])
	if list is Array and list.size() > 0 and list[0] is Dictionary:
		_winner_data = list[0]
	_refresh_card()
	if _studio != null:
		RaffleManager.trigger_celebration(_draw_id, _winner_data)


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

	var sp := Control.new()
	sp.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	vb.add_child(sp)

	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_GLASS, TRCTheme.COL_GOLD, 20, 16)
	_card_vb = VBoxContainer.new()
	_card_vb.add_theme_constant_override("separation", 8)
	card.add_child(_card_vb)
	vb.add_child(card)


func _refresh_card() -> void:
	if _card_vb == null:
		return
	for c in _card_vb.get_children():
		c.queue_free()

	var ver: String = str(_winner_data.get("verification_status", "VERIFIED"))
	var set_st: String = str(_winner_data.get("settlement_status", "SETTLEMENT_PENDING"))

	var badges := HBoxContainer.new()
	badges.add_theme_constant_override("separation", 8)
	badges.add_child(TRCUIFactory.make_badge("STUDIO CELEBRATION", TRCTheme.COL_GOLD))
	badges.add_child(TRCUIFactory.make_badge("VERIFICATION: " + ver, TRCTheme.status_colour(ver)))
	badges.add_child(TRCUIFactory.make_badge("SETTLEMENT: " + set_st, TRCTheme.status_colour(set_st)))
	_card_vb.add_child(badges)

	_card_vb.add_child(TRCUIFactory.make_heading(
		"Congratulations %s!" % str(_winner_data.get("public_display_name", "Verified Winner")),
		26, TRCTheme.COL_GOLD_LIGHT
	))
	_card_vb.add_child(TRCUIFactory.make_mono(
		"%s  •  Ticket %s  •  Prize: %s" % [
			str(_winner_data.get("position_label", "1st Prize")),
			str(_winner_data.get("winning_ticket_id", "")),
			TRCApiContracts.format_trc(int(_winner_data.get("prize_amount", 0))),
		],
		16, TRCTheme.COL_WHITE
	))

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 10)
	actions.add_child(TRCUIFactory.make_primary_button("Replay Pyrotechnics & Fanfare", func() -> void:
		RaffleManager.trigger_celebration(_draw_id, _winner_data)
	))
	actions.add_child(TRCUIFactory.make_secondary_button("Inspect Verification Record", func() -> void:
		ApplicationState.navigate_to("draw_verification", {"draw_id": _draw_id})
	))
	actions.add_child(TRCUIFactory.make_secondary_button("Back to Lobby", func() -> void:
		ApplicationState.navigate_to("raffle_home")
	))
	_card_vb.add_child(actions)

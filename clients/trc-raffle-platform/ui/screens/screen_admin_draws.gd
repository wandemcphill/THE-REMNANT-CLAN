class_name ScreenAdminDraws
extends Control
## Screen 19: Administrative Draw Overview — Permission-aware operational console for all 7 draws.
## Never allows client-side alteration of outcomes, ledgers, balances, or settlements.

var _content_box: VBoxContainer


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()


func on_screen_entered(_params: Dictionary, _studio: BroadcastController) -> void:
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	_content_box.add_child(TRCUIFactory.make_heading("Administrative Draw Overview", 24, TRCTheme.COL_WHITE))

	if not ApplicationState.auth.can_access_admin():
		var lock_p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_AMBER, 20, 18)
		var lvb := VBoxContainer.new()
		lvb.add_theme_constant_override("separation", 10)
		lock_p.add_child(lvb)
		lvb.add_child(TRCUIFactory.make_badge("PERMISSION REQUIRED: ADMIN OR CHIEF MODERATOR", TRCTheme.COL_AMBER))
		lvb.add_child(TRCUIFactory.make_body(
			"Current session role: %s. Administrative screens are permission-aware. For demonstration testing, you may switch to Broadcast Administrator in Settings or below." % ApplicationState.auth.role_name(),
			14, TRCTheme.COL_WHITE
		))
		lvb.add_child(TRCUIFactory.make_primary_button("Switch Demo Session to Administrator", func() -> void:
			ApplicationState.auth.simulate_refresh_session(AuthSessionManager.Role.ADMIN)
			ApplicationState.state_updated.emit()
			_build_ui()
		))
		_content_box.add_child(lock_p)
		return

	_content_box.add_child(TRCUIFactory.make_badge(
		"READ-ONLY PRESENTATION CLIENT — ALL LEDGER, OUTCOME & SETTLEMENT MUTATIONS EXECUTE ON TRC BACKEND",
		TRCTheme.COL_CYAN
	))

	var total_tickets: int = 0
	var total_pool: int = 0
	for d in ApplicationState.draws:
		total_tickets += int(d.get("ticket_quantity", 0))
		total_pool += int(d.get("prize_pool", 0))

	var kpi_row := HBoxContainer.new()
	kpi_row.add_theme_constant_override("separation", 12)
	kpi_row.add_child(TRCUIFactory.make_stat_tile("Active Daily Draws", "7 Independent", TRCTheme.COL_WHITE))
	kpi_row.add_child(TRCUIFactory.make_stat_tile("Total Tickets Issued", str(total_tickets), TRCTheme.COL_CYAN))
	kpi_row.add_child(TRCUIFactory.make_stat_tile("Combined Prize Pools", TRCApiContracts.format_trc(total_pool), TRCTheme.COL_GOLD_LIGHT))
	kpi_row.add_child(TRCUIFactory.make_stat_tile("Operator Role", ApplicationState.auth.role_name(), TRCTheme.COL_EMERALD))
	_content_box.add_child(kpi_row)

	for d in ApplicationState.draws:
		var p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 14, 10)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		p.add_child(row)

		var col1 := VBoxContainer.new()
		col1.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		col1.add_child(TRCUIFactory.make_mono("%s  •  %s" % [str(d.get("draw_id", "")), TRCApiContracts.format_trc(int(d.get("denomination", 100)))], 14, TRCTheme.COL_GOLD_LIGHT))
		col1.add_child(TRCUIFactory.make_body("Schedule: %s - %s  |  Tickets: %d/%d  |  Pool: %s" % [
			str(d.get("open_time_wat", "")),
			str(d.get("close_time_wat", "")),
			int(d.get("ticket_quantity", 0)),
			int(d.get("max_tickets", 1000)),
			TRCApiContracts.format_trc(int(d.get("prize_pool", 0))),
		], 12, TRCTheme.COL_MUTED))
		row.add_child(col1)

		var st: String = str(d.get("draw_status", ""))
		var ver: String = str(d.get("verification_status", ""))
		var set_st: String = str(d.get("settlement_status", ""))
		row.add_child(TRCUIFactory.make_badge(st, TRCTheme.status_colour(st)))
		row.add_child(TRCUIFactory.make_badge(ver, TRCTheme.status_colour(ver)))
		row.add_child(TRCUIFactory.make_badge(set_st, TRCTheme.status_colour(set_st)))
		_content_box.add_child(p)

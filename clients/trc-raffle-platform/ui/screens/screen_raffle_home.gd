class_name ScreenRaffleHome
extends Control
## Screen 1: Raffle Home — Prime-time TRC broadcast lobby, daily claim, live studio entry, and quick draw showcase.

var _content_box: VBoxContainer
var _claim_btn: Button
var _claim_status: Label


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()
	ApplicationState.state_updated.connect(_build_ui)


func on_screen_entered(_params: Dictionary, studio: BroadcastController) -> void:
	if studio != null:
		studio.switch_camera("wide_studio")
		studio.set_lighting_mood("broadcast")
		studio.set_host_state("GREETING")
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	# Hero Broadcast Feature Banner
	var hero := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_GOLD, 20, 18)
	var hero_row := HBoxContainer.new()
	hero_row.add_theme_constant_override("separation", 18)
	hero.add_child(hero_row)

	var hero_left := VBoxContainer.new()
	hero_left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hero_left.add_theme_constant_override("separation", 8)
	hero_row.add_child(hero_left)

	var badges := HBoxContainer.new()
	badges.add_theme_constant_override("separation", 8)
	badges.add_child(TRCUIFactory.make_badge("LIVE IN STUDIO A", TRCTheme.COL_CYAN))
	badges.add_child(TRCUIFactory.make_badge("BACKEND-VERIFIED", TRCTheme.COL_EMERALD))
	badges.add_child(TRCUIFactory.make_badge("MOCK DEMO", TRCTheme.COL_AMBER))
	hero_left.add_child(badges)

	hero_left.add_child(TRCUIFactory.make_heading("The Remnant Clan (TRC) Prime-Time Broadcast", 26, TRCTheme.COL_WHITE))
	hero_left.add_child(TRCUIFactory.make_body(
		"Seven independent daily draws in West Africa Time (WAT). Enter today's pools or step directly into Studio A to watch the deterministic 3D raffle wheel and verified winner reveals.",
		14, TRCTheme.COL_MUTED
	))

	var hero_actions := HBoxContainer.new()
	hero_actions.add_theme_constant_override("separation", 10)
	hero_actions.add_child(TRCUIFactory.make_primary_button("Enter 3D Broadcast Studio", func() -> void:
		ApplicationState.navigate_to("broadcast_studio")
	))
	hero_actions.add_child(TRCUIFactory.make_secondary_button("View All 7 Daily Draws", func() -> void:
		ApplicationState.navigate_to("seven_draws")
	))
	hero_actions.add_child(TRCUIFactory.make_secondary_button("Launch Winner Reveal", func() -> void:
		ApplicationState.navigate_to("winner_reveal", {"draw_id": "TRC-2026-12-13-D4"})
	))
	hero_left.add_child(hero_actions)
	_content_box.add_child(hero)

	# Account & Manual Daily 5 TRC Claim Strip
	var acct_strip := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 16, 12)
	var acct_row := HBoxContainer.new()
	acct_row.add_theme_constant_override("separation", 14)
	acct_strip.add_child(acct_row)

	acct_row.add_child(TRCUIFactory.make_stat_tile(
		"Available Entry Balance (Non-Withdrawable)",
		TRCApiContracts.format_trc(ApplicationState.available_entry_balance),
		TRCTheme.COL_GOLD_LIGHT
	))
	acct_row.add_child(TRCUIFactory.make_stat_tile(
		"Withdrawable Prize Balance (Backend Settled)",
		TRCApiContracts.format_trc(ApplicationState.withdrawable_prize_balance),
		TRCTheme.COL_EMERALD
	))

	var claim_box := VBoxContainer.new()
	claim_box.add_theme_constant_override("separation", 6)
	claim_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_claim_btn = TRCUIFactory.make_primary_button(
		AppConfig.tr_key("daily_claim_done", "Daily 5 TRC Claimed") if ApplicationState.daily_claim_claimed_today else AppConfig.tr_key("daily_claim_button", "Claim +5 TRC Daily"),
		_on_claim_daily
	)
	_claim_btn.disabled = ApplicationState.daily_claim_claimed_today
	claim_box.add_child(_claim_btn)
	_claim_status = TRCUIFactory.make_body("Manual claim -> Entry Balance only", 12, TRCTheme.COL_MUTED)
	claim_box.add_child(_claim_status)
	acct_row.add_child(claim_box)
	_content_box.add_child(acct_strip)

	# Between-Draws Affiliate Mini-Games, Trivia & Instant Scratch-Card Quick-Access Strip
	var bonus_card := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_GOLD, 16, 12)
	var bonus_row := HBoxContainer.new()
	bonus_row.add_theme_constant_override("separation", 14)
	bonus_card.add_child(bonus_row)

	var bonus_info := VBoxContainer.new()
	bonus_info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bonus_info.add_theme_constant_override("separation", 4)
	var bonus_badges := HBoxContainer.new()
	bonus_badges.add_theme_constant_override("separation", 6)
	bonus_badges.add_child(TRCUIFactory.make_badge("PLAY BETWEEN DRAWS", TRCTheme.COL_GOLD_LIGHT))
	bonus_badges.add_child(TRCUIFactory.make_badge("EARN +5 TO +25 TRC", TRCTheme.COL_EMERALD))
	bonus_badges.add_child(TRCUIFactory.make_badge("MOCK DEMO", TRCTheme.COL_AMBER))
	bonus_info.add_child(bonus_badges)
	bonus_info.add_child(TRCUIFactory.make_heading("Affiliate Trivia, Signal Catch & Instant Scratch Card", 18, TRCTheme.COL_WHITE))
	bonus_info.add_child(TRCUIFactory.make_body(
		"Presented by Lagos Meridian Fibre, Eko Solar Grid & Eko Crest Affiliates. Earn bonus non-withdrawable Entry Balance while waiting for the next WAT draw.",
		13, TRCTheme.COL_MUTED
	))
	bonus_row.add_child(bonus_info)

	var bonus_btns := HBoxContainer.new()
	bonus_btns.add_theme_constant_override("separation", 8)
	bonus_btns.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	bonus_btns.alignment = BoxContainer.ALIGNMENT_CENTER
	bonus_btns.add_child(TRCUIFactory.make_primary_button("Play Trivia", func() -> void:
		ApplicationState.navigate_to("sponsor_games", {"mode": "trivia"})
	))
	bonus_btns.add_child(TRCUIFactory.make_secondary_button("Signal Catch (25s)", func() -> void:
		ApplicationState.navigate_to("sponsor_games", {"mode": "signal_catch"})
	))
	bonus_btns.add_child(TRCUIFactory.make_secondary_button("Scratch Card", func() -> void:
		ApplicationState.navigate_to("sponsor_games", {"mode": "scratch_card"})
	))
	bonus_row.add_child(bonus_btns)
	_content_box.add_child(bonus_card)

	# Quick 7-Draw Strip Header
	var draw_hdr := HBoxContainer.new()
	draw_hdr.add_child(TRCUIFactory.make_heading("Today's Seven Daily Draws (WAT)", 20, TRCTheme.COL_WHITE))
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	draw_hdr.add_child(spacer)
	draw_hdr.add_child(TRCUIFactory.make_secondary_button("Full 7-Draw Overview ->", func() -> void:
		ApplicationState.navigate_to("seven_draws")
	))
	_content_box.add_child(draw_hdr)

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 12)
	for d in ApplicationState.draws:
		grid.add_child(_make_draw_summary_card(d))
	_content_box.add_child(grid)

	# Bottom Row: Recent Verified Winners + Sponsored Spotlight
	var lower_row := HBoxContainer.new()
	lower_row.add_theme_constant_override("separation", 14)

	var winners_panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 16, 14)
	winners_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var w_vb := VBoxContainer.new()
	w_vb.add_theme_constant_override("separation", 8)
	winners_panel.add_child(w_vb)
	w_vb.add_child(TRCUIFactory.make_heading("Recent Verified Winners", 18, TRCTheme.COL_GOLD_LIGHT))
	for i in range(mini(3, ApplicationState.historical_results.size())):
		var r: Dictionary = ApplicationState.historical_results[i]
		w_vb.add_child(TRCUIFactory.make_body(
			"%s  •  %s  •  %s (%s)" % [
				str(r.get("public_winner_name", "")),
				TRCApiContracts.format_trc(int(r.get("prize_amount", 0))),
				str(r.get("winning_ticket_number", "")),
				str(r.get("settlement_status", "")),
			],
			13, TRCTheme.COL_WHITE
		))
	w_vb.add_child(TRCUIFactory.make_secondary_button("View Results & Verification", func() -> void:
		ApplicationState.navigate_to("results_history")
	))
	lower_row.add_child(winners_panel)

	var spn_panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_GOLD, 16, 14)
	spn_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var s_vb := VBoxContainer.new()
	s_vb.add_theme_constant_override("separation", 8)
	spn_panel.add_child(s_vb)
	s_vb.add_child(TRCUIFactory.make_heading("Sponsored Affiliate Spotlight", 18, TRCTheme.COL_GOLD_LIGHT))
	if not ApplicationState.sponsored_rounds.is_empty():
		var sp: Dictionary = ApplicationState.sponsored_rounds[0]
		s_vb.add_child(TRCUIFactory.make_body("%s — %s" % [str(sp.get("sponsorName", "")), str(sp.get("roundTitle", ""))], 14, TRCTheme.COL_WHITE))
		s_vb.add_child(TRCUIFactory.make_body(str(sp.get("prizeInfo", "")), 13, TRCTheme.COL_MUTED))
	s_vb.add_child(TRCUIFactory.make_secondary_button("Explore Sponsored Rounds", func() -> void:
		ApplicationState.navigate_to("sponsored_rounds")
	))
	lower_row.add_child(spn_panel)
	_content_box.add_child(lower_row)


func _make_draw_summary_card(d: Dictionary) -> PanelContainer:
	var accent := Color(str(d.get("accent_hex", "#D4AF37")))
	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, accent, 14, 12)
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 6)
	card.add_child(vb)

	var top := HBoxContainer.new()
	top.add_child(TRCUIFactory.make_mono("DRAW %d  •  %s" % [int(d.get("draw_number", 1)), TRCApiContracts.format_trc(int(d.get("denomination", 100)))], 15, accent))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(sp)
	var st: String = str(d.get("draw_status", "OPEN"))
	top.add_child(TRCUIFactory.make_badge(st.replace("_", " "), TRCTheme.status_colour(st)))
	vb.add_child(top)

	vb.add_child(TRCUIFactory.make_heading(str(d.get("title", "")), 17, TRCTheme.COL_WHITE))
	vb.add_child(TRCUIFactory.make_body(
		"Prize Pool: %s  |  Tickets: %d/%d  |  Close: %s" % [
			TRCApiContracts.format_trc(int(d.get("prize_pool", 0))),
			int(d.get("ticket_quantity", 0)),
			int(d.get("max_tickets", 1000)),
			str(d.get("close_time_wat", "")),
		],
		13, TRCTheme.COL_MUTED
	))

	var btns := HBoxContainer.new()
	btns.add_theme_constant_override("separation", 8)
	var did: String = str(d.get("draw_id", ""))
	btns.add_child(TRCUIFactory.make_secondary_button("Details", func() -> void:
		ApplicationState.navigate_to("draw_details", {"draw_id": did})
	))
	if st == "OPEN" or st == "CLOSING_SOON":
		btns.add_child(TRCUIFactory.make_primary_button("Buy Tickets", func() -> void:
			RaffleManager.begin_ticket_selection(did)
		))
	elif st == "BROADCASTING":
		btns.add_child(TRCUIFactory.make_primary_button("Watch Live", func() -> void:
			ApplicationState.navigate_to("broadcast_studio", {"draw_id": did})
		))
	else:
		btns.add_child(TRCUIFactory.make_secondary_button("Verification", func() -> void:
			ApplicationState.navigate_to("draw_verification", {"draw_id": did})
		))
	vb.add_child(btns)
	return card


func _on_claim_daily() -> void:
	var res: Dictionary = ApplicationState.claim_manual_daily_trc()
	if bool(res.get("ok", false)):
		AudioController.play_sfx("ui_confirm")
	else:
		AudioController.play_sfx("ui_error")
	_build_ui()

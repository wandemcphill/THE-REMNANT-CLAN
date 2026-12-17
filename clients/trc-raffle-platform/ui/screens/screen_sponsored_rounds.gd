class_name ScreenSponsoredRounds
extends Control
## Screen 16: Sponsored Raffle Rounds — Affiliates terminology and strict sponsor permission presentation.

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

	_content_box.add_child(TRCUIFactory.make_heading("Sponsored Raffle Rounds (TRC Affiliates)", 24, TRCTheme.COL_WHITE))
	_content_box.add_child(TRCUIFactory.make_body(
		"Sponsor Governance: Authorised sponsors fund and publish their own rounds. A Chief Moderator may publish on a sponsor's behalf only under explicit backend mandate. Moderators and platform hosts are never presented as sponsors.",
		13, TRCTheme.COL_MUTED
	))

	# Direct Launch Card for Affiliate Mini-Games, Trivia & Instant Scratch Cards
	var games_banner := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_GOLD, 18, 14)
	var gb_vb := VBoxContainer.new()
	gb_vb.add_theme_constant_override("separation", 8)
	games_banner.add_child(gb_vb)
	var gb_top := HBoxContainer.new()
	gb_top.add_theme_constant_override("separation", 8)
	gb_top.add_child(TRCUIFactory.make_badge("EARN BETWEEN DRAWS", TRCTheme.COL_GOLD_LIGHT))
	gb_top.add_child(TRCUIFactory.make_badge("MOCK DEMO", TRCTheme.COL_AMBER))
	gb_vb.add_child(gb_top)
	gb_vb.add_child(TRCUIFactory.make_heading("Affiliate Mini-Games, Trivia & Instant Scratch Cards", 20, TRCTheme.COL_WHITE))
	gb_vb.add_child(TRCUIFactory.make_body(
		"Play affiliate-sponsored timed trivia, the 25-second Meridian Signal Catch arcade challenge, or Gold/Silver/Bronze instant scratch cards to earn +5 to +25 TRC bonus raffle entries (non-withdrawable Entry Balance).",
		13, TRCTheme.COL_MUTED
	))
	var gb_btns := HBoxContainer.new()
	gb_btns.add_theme_constant_override("separation", 10)
	gb_btns.add_child(TRCUIFactory.make_primary_button("Play Affiliate Trivia", func() -> void:
		ApplicationState.navigate_to("sponsor_games", {"mode": "trivia", "affiliate_id": "lagos_meridian"})
	))
	gb_btns.add_child(TRCUIFactory.make_secondary_button("Signal Catch (25s)", func() -> void:
		ApplicationState.navigate_to("sponsor_games", {"mode": "signal_catch", "affiliate_id": "lagos_meridian"})
	))
	gb_btns.add_child(TRCUIFactory.make_secondary_button("Instant Scratch Card", func() -> void:
		ApplicationState.navigate_to("sponsor_games", {"mode": "scratch_card", "affiliate_id": "lagos_meridian"})
	))
	gb_vb.add_child(gb_btns)
	_content_box.add_child(games_banner)

	for sp in ApplicationState.sponsored_rounds:
		var accent := Color(str(sp.get("accentHex", "#D4AF37")))
		var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, accent, 18, 14)
		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 8)
		card.add_child(vb)

		var top := HBoxContainer.new()
		top.add_theme_constant_override("separation", 8)
		top.add_child(TRCUIFactory.make_badge(str(sp.get("sponsorName", "")), accent))
		top.add_child(TRCUIFactory.make_badge(str(sp.get("status", "ACTIVE")), TRCTheme.status_colour(str(sp.get("status", "ACTIVE")))))
		var sp_ctrl := Control.new()
		sp_ctrl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		top.add_child(sp_ctrl)
		top.add_child(TRCUIFactory.make_mono("Contribution: %s" % TRCApiContracts.format_trc(int(sp.get("contributionTrc", 0))), 14, TRCTheme.COL_GOLD_LIGHT))
		vb.add_child(top)

		vb.add_child(TRCUIFactory.make_heading(str(sp.get("roundTitle", "")), 20, TRCTheme.COL_WHITE))
		vb.add_child(TRCUIFactory.make_body(str(sp.get("sponsorMessage", "")), 14, TRCTheme.COL_MUTED))
		vb.add_child(TRCUIFactory.make_body(
			"Prize Info: %s  |  Published By: %s  |  Outcome: %s" % [
				str(sp.get("prizeInfo", "")),
				str(sp.get("publishedBy", "")),
				str(sp.get("winnerSummary", "")),
			],
			13, TRCTheme.COL_WHITE
		))

		var sp_name: String = str(sp.get("sponsorName", ""))
		var mapped_aff_id: String = "lagos_meridian"
		if sp_name.findn("Solar") != -1:
			mapped_aff_id = "eko_solar"
		elif sp_name.findn("Crest") != -1:
			mapped_aff_id = "eko_crest"
		var act_row := HBoxContainer.new()
		act_row.add_theme_constant_override("separation", 8)
		act_row.add_child(TRCUIFactory.make_secondary_button("Play %s Trivia" % sp_name.split(" ")[0], func() -> void:
			ApplicationState.navigate_to("sponsor_games", {"mode": "trivia", "affiliate_id": mapped_aff_id})
		))
		act_row.add_child(TRCUIFactory.make_secondary_button("Play 25s Mini-Game", func() -> void:
			ApplicationState.navigate_to("sponsor_games", {"mode": "signal_catch", "affiliate_id": mapped_aff_id})
		))
		vb.add_child(act_row)
		_content_box.add_child(card)

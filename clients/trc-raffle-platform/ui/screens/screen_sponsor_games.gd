class_name ScreenSponsorGames
extends Control
## Sponsor-Branded Mini-Games, Affiliate Trivia & Instant-Win Scratch-Card Hub.
##
## Players play between daily draws to earn clearly labelled MOCK DEMO bonus raffle entries
## (+5 to +25 TRC into non-withdrawable Entry Balance) via idempotent mock backend claims.
## Never alters settled draw outcomes, winning tickets, or withdrawable prize balances.

const MODE_TRIVIA: String = "trivia"
const MODE_SIGNAL: String = "signal_catch"
const MODE_SCRATCH: String = "scratch_card"

var _content_box: VBoxContainer
var _mode_body: VBoxContainer
var _claims_box: VBoxContainer
var _tab_buttons: Dictionary = {}
var _affiliate_buttons: Dictionary = {}

var _active_mode: String = MODE_TRIVIA
var _selected_affiliate_id: String = "lagos_meridian"
var _trivia_bank: Dictionary = {}

# Trivia UI & state
var _trivia_logic: SponsorTriviaLogic = SponsorTriviaLogic.new()
var _trivia_timer_lbl: Label = null
var _trivia_timer_bar: ProgressBar = null
var _trivia_feedback_lbl: Label = null
var _trivia_next_btn: Button = null
var _trivia_option_btns: Array[Button] = []
var _trivia_last_whole_sec: int = 15
var _trivia_active_claim: SponsorRewardContract = null
var _trivia_claim_receipt: Dictionary = {}

# Signal Catch UI & state
var _signal_playfield: SignalCatchPlayfield = null
var _signal_score_lbl: Label = null
var _signal_combo_lbl: Label = null
var _signal_time_lbl: Label = null
var _signal_time_bar: ProgressBar = null
var _signal_start_btn: Button = null
var _signal_reward_box: VBoxContainer = null
var _signal_active_claim: SponsorRewardContract = null
var _signal_claim_receipt: Dictionary = {}

# Scratch Card UI & state
var _scratch_widget: ScratchCardWidget = null
var _scratch_status_lbl: Label = null
var _scratch_reward_box: VBoxContainer = null
var _scratch_active_claim: SponsorRewardContract = null
var _scratch_claim_receipt: Dictionary = {}


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_trivia_bank = SponsorTriviaLogic.load_trivia_bank()
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_shell()
	_render_active_mode()
	ApplicationState.state_updated.connect(_refresh_recent_claims)


func on_screen_entered(params: Dictionary, studio: BroadcastController) -> void:
	if studio != null:
		studio.switch_camera("wide_studio")
		studio.set_lighting_mood("broadcast")
	if params.has("affiliate_id") and not str(params["affiliate_id"]).is_empty():
		_selected_affiliate_id = str(params["affiliate_id"])
	if params.has("mode"):
		var requested: String = str(params["mode"])
		if requested in [MODE_TRIVIA, MODE_SIGNAL, MODE_SCRATCH]:
			_active_mode = requested
	_update_header_highlights()
	_render_active_mode()
	_refresh_recent_claims()


func _process(delta: float) -> void:
	if not visible:
		return
	if _active_mode == MODE_TRIVIA and not _trivia_logic.round_finished and not _trivia_logic.question_answered and not _trivia_logic.questions.is_empty():
		var timed_out: bool = _trivia_logic.tick(delta)
		var whole_sec: int = int(ceil(_trivia_logic.time_remaining))
		if whole_sec != _trivia_last_whole_sec:
			_trivia_last_whole_sec = whole_sec
			if whole_sec > 0 and whole_sec <= 5:
				AudioController.play_sfx("wheel_tick", lerpf(1.25, 0.92, float(whole_sec) / 5.0))
		if _trivia_timer_lbl != null:
			_trivia_timer_lbl.text = "%02ds" % maxi(0, whole_sec)
		if _trivia_timer_bar != null:
			_trivia_timer_bar.value = _trivia_logic.time_remaining
		if timed_out:
			AudioController.play_sfx("ui_error")
			_apply_trivia_answer_feedback(_trivia_logic.last_answer_result)


func _get_affiliate_info(aff_id: String) -> Dictionary:
	var list_raw: Variant = _trivia_bank.get("affiliates", [])
	if list_raw is Array:
		for aff in list_raw:
			if aff is Dictionary and str(aff.get("affiliateId", "")) == aff_id:
				return aff
	return {
		"affiliateId": "lagos_meridian",
		"affiliateName": "Lagos Meridian Fibre Affiliates",
		"accentHex": "#D4AF37",
		"tagline": "Ultra-fast fibre connectivity powering TRC Studio A live broadcasts.",
		"miniGameTitle": "Meridian Signal Catch",
	}


func _build_shell() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	# Top Title & Navigation Banner (compact so mini-games sit fully above the fold)
	var hdr_panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_GOLD, 16, 10)
	var hdr_vb := VBoxContainer.new()
	hdr_vb.add_theme_constant_override("separation", 6)
	hdr_panel.add_child(hdr_vb)

	var top_row := HBoxContainer.new()
	top_row.add_theme_constant_override("separation", 8)
	top_row.add_child(TRCUIFactory.make_heading("Affiliate Mini-Games, Trivia & Scratch Cards", 20, TRCTheme.COL_WHITE))
	top_row.add_child(TRCUIFactory.make_badge("MOCK DEMO", TRCTheme.COL_AMBER))
	top_row.add_child(TRCUIFactory.make_badge("ENTRY BALANCE ONLY", TRCTheme.COL_CYAN))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_row.add_child(sp)
	top_row.add_child(TRCUIFactory.make_secondary_button("<- Raffle Home", func() -> void:
		ApplicationState.navigate_to("raffle_home")
	))
	top_row.add_child(TRCUIFactory.make_secondary_button("Sponsored Rounds", func() -> void:
		ApplicationState.navigate_to("sponsored_rounds")
	))
	hdr_vb.add_child(top_row)

	# Affiliate Selector Row
	var aff_row := HBoxContainer.new()
	aff_row.add_theme_constant_override("separation", 8)
	aff_row.add_child(TRCUIFactory.make_body("Affiliate:", 13, TRCTheme.COL_MUTED, false))
	_affiliate_buttons.clear()
	var aff_list: Variant = _trivia_bank.get("affiliates", [])
	if aff_list is Array:
		for aff in aff_list:
			if aff is Dictionary:
				var aid: String = str(aff.get("affiliateId", ""))
				var aname: String = str(aff.get("affiliateName", ""))
				var abtn := TRCUIFactory.make_secondary_button(aname, func() -> void:
					_selected_affiliate_id = aid
					_update_header_highlights()
					_render_active_mode()
				)
				abtn.custom_minimum_size = Vector2(170, 32)
				aff_row.add_child(abtn)
				_affiliate_buttons[aid] = abtn
	hdr_vb.add_child(aff_row)

	# Mode Switcher Tabs
	var tab_row := HBoxContainer.new()
	tab_row.add_theme_constant_override("separation", 10)
	_tab_buttons.clear()
	var modes: Array[Array] = [
		[MODE_TRIVIA, "1. Affiliate Trivia (5 Qs)"],
		[MODE_SIGNAL, "2. Meridian Signal Catch (25s)"],
		[MODE_SCRATCH, "3. Instant Scratch Card"],
	]
	for item in modes:
		var mid: String = str(item[0])
		var mlbl: String = str(item[1])
		var tbtn := TRCUIFactory.make_secondary_button(mlbl, func() -> void:
			if _signal_playfield != null and is_instance_valid(_signal_playfield):
				_signal_playfield.stop_game()
			_active_mode = mid
			_update_header_highlights()
			_render_active_mode()
		)
		tbtn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tbtn.custom_minimum_size = Vector2(160, 34)
		tab_row.add_child(tbtn)
		_tab_buttons[mid] = tbtn
	hdr_vb.add_child(tab_row)
	_content_box.add_child(hdr_panel)

	# Active Mode Container
	_mode_body = VBoxContainer.new()
	_mode_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_mode_body.add_theme_constant_override("separation", 12)
	_content_box.add_child(_mode_body)

	# Recent Mock Bonus Claims Log
	var claims_panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 16, 12)
	var cvb := VBoxContainer.new()
	cvb.add_theme_constant_override("separation", 6)
	claims_panel.add_child(cvb)
	cvb.add_child(TRCUIFactory.make_heading("Recent Bonus Entry Claims (MOCK DEMO — Idempotent Ledger)", 16, TRCTheme.COL_GOLD_LIGHT))
	_claims_box = VBoxContainer.new()
	_claims_box.add_theme_constant_override("separation", 4)
	cvb.add_child(_claims_box)
	_content_box.add_child(claims_panel)

	_update_header_highlights()
	_refresh_recent_claims()


func _update_header_highlights() -> void:
	for mid in _tab_buttons.keys():
		var btn: Button = _tab_buttons[mid]
		if is_instance_valid(btn):
			btn.add_theme_color_override("font_color", TRCTheme.COL_GOLD_LIGHT if mid == _active_mode else TRCTheme.COL_WHITE)
	for aid in _affiliate_buttons.keys():
		var abtn: Button = _affiliate_buttons[aid]
		if is_instance_valid(abtn):
			abtn.add_theme_color_override("font_color", TRCTheme.COL_CYAN if aid == _selected_affiliate_id else TRCTheme.COL_MUTED)


func _render_active_mode() -> void:
	for c in _mode_body.get_children():
		c.queue_free()
	_trivia_timer_lbl = null
	_trivia_timer_bar = null
	_trivia_feedback_lbl = null
	_trivia_next_btn = null
	_trivia_option_btns.clear()
	_signal_playfield = null
	_signal_reward_box = null
	_scratch_widget = null
	_scratch_reward_box = null

	match _active_mode:
		MODE_TRIVIA:
			_start_and_render_trivia()
		MODE_SIGNAL:
			_render_signal_catch_view()
		MODE_SCRATCH:
			_start_and_render_scratch_card()


# =============================================================================
# MODE 1: INTERACTIVE SPONSOR TRIVIA ROUND (5 Qs, 15s each, streak bonuses)
# =============================================================================

func _start_and_render_trivia() -> void:
	_trivia_active_claim = null
	_trivia_claim_receipt = {}
	_trivia_logic.start_round(_trivia_bank, _selected_affiliate_id)
	_trivia_last_whole_sec = int(SponsorTriviaLogic.DEFAULT_SECONDS_PER_QUESTION)
	_render_trivia_question_or_summary()


func _render_trivia_question_or_summary() -> void:
	for c in _mode_body.get_children():
		c.queue_free()
	_trivia_option_btns.clear()
	_trivia_timer_lbl = null
	_trivia_timer_bar = null
	_trivia_feedback_lbl = null
	_trivia_next_btn = null

	var accent := Color(_trivia_logic.accent_hex)
	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, accent, 18, 16)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 12)
	card.add_child(vb)

	if _trivia_logic.round_finished:
		var bonus_trc: int = _trivia_logic.calculate_bonus_entries_trc()
		var tier: String = _trivia_logic.get_tier_label()
		vb.add_child(TRCUIFactory.make_badge(_trivia_logic.affiliate_name.to_upper(), accent))
		vb.add_child(TRCUIFactory.make_heading("Trivia Round Complete — %s" % tier, 22, TRCTheme.COL_GOLD_LIGHT, true))

		var stats := HBoxContainer.new()
		stats.add_theme_constant_override("separation", 10)
		stats.add_child(TRCUIFactory.make_stat_tile("Correct Answers", "%d / %d" % [_trivia_logic.correct_count, _trivia_logic.questions.size()], TRCTheme.COL_EMERALD))
		stats.add_child(TRCUIFactory.make_stat_tile("Best Streak", "x%d" % _trivia_logic.best_streak, TRCTheme.COL_CYAN))
		stats.add_child(TRCUIFactory.make_stat_tile("Total Score", "%d pts" % _trivia_logic.score, TRCTheme.COL_WHITE))
		stats.add_child(TRCUIFactory.make_stat_tile("Bonus Raffle Entries", "+%s" % TRCApiContracts.format_trc(bonus_trc), TRCTheme.COL_GOLD_LIGHT))
		vb.add_child(stats)

		if _trivia_active_claim == null:
			_trivia_active_claim = SponsorRewardContract.create_claim(
				"trivia",
				_trivia_logic.affiliate_id,
				_trivia_logic.affiliate_name,
				_trivia_logic.score,
				bonus_trc,
				tier,
				"Trivia %d/%d (Best Streak x%d)" % [_trivia_logic.correct_count, _trivia_logic.questions.size(), _trivia_logic.best_streak],
				ApplicationState.next_sponsor_claim_seq()
			)

		var reward_box := VBoxContainer.new()
		reward_box.add_theme_constant_override("separation", 8)
		_populate_claim_controls(reward_box, _trivia_active_claim, _trivia_claim_receipt, func(rec: Dictionary) -> void:
			_trivia_claim_receipt = rec
			_render_trivia_question_or_summary()
		, func() -> void:
			_start_and_render_trivia()
		, "Play Another Trivia Round")
		vb.add_child(reward_box)
		_mode_body.add_child(card)
		return

	# Active Trivia Question HUD
	var q: Dictionary = _trivia_logic.get_current_question()
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 8)
	top.add_child(TRCUIFactory.make_badge(_trivia_logic.affiliate_name, accent))
	top.add_child(TRCUIFactory.make_badge("QUESTION %d OF %d" % [_trivia_logic.current_index + 1, _trivia_logic.questions.size()], TRCTheme.COL_CYAN))
	if _trivia_logic.current_streak >= 2:
		top.add_child(TRCUIFactory.make_badge("STREAK x%d (+%d BONUS)" % [_trivia_logic.current_streak, (_trivia_logic.current_streak - 1) * SponsorTriviaLogic.STREAK_BONUS_STEP], TRCTheme.COL_EMERALD))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(sp)
	top.add_child(TRCUIFactory.make_mono("Score: %d" % _trivia_logic.score, 15, TRCTheme.COL_GOLD_LIGHT))
	_trivia_timer_lbl = TRCUIFactory.make_mono("%02ds" % int(ceil(_trivia_logic.time_remaining)), 16, TRCTheme.COL_AMBER)
	top.add_child(_trivia_timer_lbl)
	vb.add_child(top)

	# Progress bar for 15s countdown
	_trivia_timer_bar = ProgressBar.new()
	_trivia_timer_bar.min_value = 0.0
	_trivia_timer_bar.max_value = SponsorTriviaLogic.DEFAULT_SECONDS_PER_QUESTION
	_trivia_timer_bar.value = _trivia_logic.time_remaining
	_trivia_timer_bar.show_percentage = false
	_trivia_timer_bar.custom_minimum_size = Vector2(0, 10)
	vb.add_child(_trivia_timer_bar)

	# Question Prompt
	vb.add_child(TRCUIFactory.make_heading(str(q.get("prompt", "")), 19, TRCTheme.COL_WHITE, true))

	# Multiple-Choice Options Grid (2x2)
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 10)
	var opts_raw: Variant = q.get("options", [])
	var letters: Array[String] = ["A", "B", "C", "D"]
	if opts_raw is Array:
		for i in range(opts_raw.size()):
			var opt_idx: int = i
			var prefix: String = letters[i] if i < letters.size() else str(i + 1)
			var opt_btn := TRCUIFactory.make_secondary_button("%s.  %s" % [prefix, str(opts_raw[i])], func() -> void:
				_on_trivia_option_selected(opt_idx)
			)
			opt_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			opt_btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
			opt_btn.custom_minimum_size = Vector2(220, 48)
			grid.add_child(opt_btn)
			_trivia_option_btns.append(opt_btn)
	vb.add_child(grid)

	_trivia_feedback_lbl = TRCUIFactory.make_body("", 14, TRCTheme.COL_MUTED)
	_trivia_feedback_lbl.visible = false
	vb.add_child(_trivia_feedback_lbl)

	var footer := HBoxContainer.new()
	footer.add_theme_constant_override("separation", 10)
	_trivia_next_btn = TRCUIFactory.make_primary_button("Next Question ->", func() -> void:
		_trivia_logic.advance_question()
		_trivia_last_whole_sec = int(SponsorTriviaLogic.DEFAULT_SECONDS_PER_QUESTION)
		_render_trivia_question_or_summary()
	)
	_trivia_next_btn.visible = false
	footer.add_child(_trivia_next_btn)
	vb.add_child(footer)

	_mode_body.add_child(card)


func _on_trivia_option_selected(opt_idx: int) -> void:
	if _trivia_logic.question_answered:
		return
	var res: Dictionary = _trivia_logic.submit_answer(opt_idx)
	if bool(res.get("is_correct", false)):
		AudioController.play_sfx("ui_confirm", clampf(1.0 + float(_trivia_logic.current_streak) * 0.05, 1.0, 1.3))
	else:
		AudioController.play_sfx("ui_error")
	_apply_trivia_answer_feedback(res)


func _apply_trivia_answer_feedback(res: Dictionary) -> void:
	var correct_idx: int = int(res.get("correct_index", -1))
	var selected_idx: int = int(res.get("selected_index", -1))
	for i in range(_trivia_option_btns.size()):
		var btn: Button = _trivia_option_btns[i]
		btn.disabled = true
		if i == correct_idx:
			var sb_ok := TRCTheme.make_stylebox(Color(0.10, 0.36, 0.25, 0.95), TRCTheme.COL_EMERALD, 2, 6, 14, 9)
			btn.add_theme_stylebox_override("disabled", sb_ok)
			btn.add_theme_color_override("font_disabled_color", TRCTheme.COL_WHITE)
		elif i == selected_idx:
			var sb_bad := TRCTheme.make_stylebox(Color(0.42, 0.12, 0.16, 0.95), TRCTheme.COL_CRIMSON, 2, 6, 14, 9)
			btn.add_theme_stylebox_override("disabled", sb_bad)
			btn.add_theme_color_override("font_disabled_color", TRCTheme.COL_WHITE)

	if _trivia_feedback_lbl != null:
		_trivia_feedback_lbl.visible = true
		if bool(res.get("is_correct", false)):
			_trivia_feedback_lbl.add_theme_color_override("font_color", TRCTheme.COL_EMERALD)
			_trivia_feedback_lbl.text = "CORRECT! +%d pts (Speed +%d, Streak +%d). %s" % [
				int(res.get("earned_points", 0)),
				int(res.get("speed_bonus", 0)),
				int(res.get("streak_bonus", 0)),
				str(res.get("explanation", "")),
			]
		elif bool(res.get("is_timeout", false)):
			_trivia_feedback_lbl.add_theme_color_override("font_color", TRCTheme.COL_AMBER)
			_trivia_feedback_lbl.text = "TIME EXPIRED! %s" % str(res.get("explanation", ""))
		else:
			_trivia_feedback_lbl.add_theme_color_override("font_color", TRCTheme.COL_CRIMSON)
			_trivia_feedback_lbl.text = "INCORRECT — Streak reset. %s" % str(res.get("explanation", ""))

	if _trivia_next_btn != null:
		var is_last: bool = (_trivia_logic.current_index + 1 >= _trivia_logic.questions.size())
		_trivia_next_btn.text = "View Round Rewards ->" if is_last else "Next Question ->"
		_trivia_next_btn.visible = true


# =============================================================================
# MODE 2: FAST-PACED 25-SECOND SPONSOR MINI-GAME ("MERIDIAN SIGNAL CATCH")
# =============================================================================

func _render_signal_catch_view() -> void:
	_signal_active_claim = null
	_signal_claim_receipt = {}
	var aff: Dictionary = _get_affiliate_info(_selected_affiliate_id)
	var accent := Color(str(aff.get("accentHex", "#D4AF37")))
	var aff_name: String = str(aff.get("affiliateName", "Lagos Meridian Fibre Affiliates"))
	var game_title: String = str(aff.get("miniGameTitle", "Meridian Signal Catch"))

	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, accent, 18, 14)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	card.add_child(vb)

	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 8)
	top.add_child(TRCUIFactory.make_badge(aff_name, accent))
	top.add_child(TRCUIFactory.make_badge("25-SECOND ARCADE", TRCTheme.COL_CYAN))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(sp)
	_signal_score_lbl = TRCUIFactory.make_mono("Score: 0", 16, TRCTheme.COL_GOLD_LIGHT)
	top.add_child(_signal_score_lbl)
	_signal_combo_lbl = TRCUIFactory.make_mono("Combo: x0", 15, TRCTheme.COL_EMERALD)
	top.add_child(_signal_combo_lbl)
	_signal_time_lbl = TRCUIFactory.make_mono("25.0s", 16, TRCTheme.COL_AMBER)
	top.add_child(_signal_time_lbl)
	vb.add_child(top)

	vb.add_child(TRCUIFactory.make_heading(game_title, 20, TRCTheme.COL_WHITE))

	_signal_time_bar = ProgressBar.new()
	_signal_time_bar.min_value = 0.0
	_signal_time_bar.max_value = SignalCatchLogic.ROUND_DURATION_SECONDS
	_signal_time_bar.value = SignalCatchLogic.ROUND_DURATION_SECONDS
	_signal_time_bar.show_percentage = false
	_signal_time_bar.custom_minimum_size = Vector2(0, 10)
	vb.add_child(_signal_time_bar)

	_signal_playfield = SignalCatchPlayfield.new()
	_signal_playfield.accent_colour = accent
	_signal_playfield.score_changed.connect(_on_signal_score_changed)
	_signal_playfield.round_finished.connect(_on_signal_round_finished)
	vb.add_child(_signal_playfield)

	var ctrl_row := HBoxContainer.new()
	ctrl_row.add_theme_constant_override("separation", 12)
	_signal_start_btn = TRCUIFactory.make_primary_button("Start 25s Run", func() -> void:
		_signal_active_claim = null
		_signal_claim_receipt = {}
		if _signal_reward_box != null:
			for ch in _signal_reward_box.get_children():
				ch.queue_free()
		_signal_start_btn.disabled = true
		_signal_playfield.start_game(_selected_affiliate_id, aff_name, accent)
	)
	_signal_start_btn.custom_minimum_size = Vector2(156, 38)
	_signal_start_btn.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	ctrl_row.add_child(_signal_start_btn)
	var sig_legend := TRCUIFactory.make_body("Gold Signal (+10)  •  Cyan Fibre Boost (+20)  •  Red Static Hazard (-15 & resets combo)", 13, TRCTheme.COL_MUTED)
	sig_legend.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sig_legend.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	ctrl_row.add_child(sig_legend)
	vb.add_child(ctrl_row)

	_signal_reward_box = VBoxContainer.new()
	_signal_reward_box.add_theme_constant_override("separation", 8)
	vb.add_child(_signal_reward_box)

	_mode_body.add_child(card)


func _on_signal_score_changed(p_score: int, p_combo: int, p_time_left: float) -> void:
	if _signal_score_lbl != null:
		_signal_score_lbl.text = "Score: %d" % p_score
	if _signal_combo_lbl != null:
		_signal_combo_lbl.text = "Combo: x%d" % p_combo
	if _signal_time_lbl != null:
		_signal_time_lbl.text = "%.1fs" % p_time_left
	if _signal_time_bar != null:
		_signal_time_bar.value = p_time_left


func _on_signal_round_finished(s_logic: SignalCatchLogic) -> void:
	if _signal_start_btn != null:
		_signal_start_btn.disabled = false
		_signal_start_btn.text = "Play 25s Run Again"
	var bonus_trc: int = s_logic.calculate_bonus_entries_trc()
	var tier: String = s_logic.get_tier_label()
	_signal_active_claim = SponsorRewardContract.create_claim(
		"signal_catch",
		s_logic.affiliate_id,
		s_logic.affiliate_name,
		s_logic.score,
		bonus_trc,
		tier,
		"Signal Catch %d pts (%d signals, %d boosts, best combo x%d)" % [s_logic.score, s_logic.signals_caught, s_logic.boosts_caught, s_logic.best_combo],
		ApplicationState.next_sponsor_claim_seq()
	)
	_render_signal_reward_panel()


func _render_signal_reward_panel() -> void:
	if _signal_reward_box == null or _signal_active_claim == null:
		return
	for ch in _signal_reward_box.get_children():
		ch.queue_free()
	var panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_GOLD, 14, 12)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	panel.add_child(vb)
	vb.add_child(TRCUIFactory.make_heading("Run Complete — %s (+%s)" % [_signal_active_claim.tier_label, TRCApiContracts.format_trc(_signal_active_claim.bonus_entries_trc)], 18, TRCTheme.COL_GOLD_LIGHT, true))
	vb.add_child(TRCUIFactory.make_body(_signal_active_claim.summary_text, 13, TRCTheme.COL_WHITE))
	_populate_claim_controls(vb, _signal_active_claim, _signal_claim_receipt, func(rec: Dictionary) -> void:
		_signal_claim_receipt = rec
		_render_signal_reward_panel()
	, func() -> void:
		_render_signal_catch_view()
	, "Reset Playfield")
	_signal_reward_box.add_child(panel)


# =============================================================================
# MODE 3: INSTANT-WIN DIGITAL SCRATCH CARD (GOLD / SILVER / BRONZE TIERS)
# =============================================================================

func _start_and_render_scratch_card() -> void:
	_scratch_active_claim = null
	_scratch_claim_receipt = {}
	for c in _mode_body.get_children():
		c.queue_free()

	var aff: Dictionary = _get_affiliate_info(_selected_affiliate_id)
	var accent := Color(str(aff.get("accentHex", "#D4AF37")))
	var aff_name: String = str(aff.get("affiliateName", "Lagos Meridian Fibre Affiliates"))

	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_GOLD, 18, 16)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 12)
	card.add_child(vb)

	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 8)
	top.add_child(TRCUIFactory.make_badge(aff_name, accent))
	top.add_child(TRCUIFactory.make_badge("INSTANT-WIN SCRATCH CARD", TRCTheme.COL_GOLD_LIGHT))
	top.add_child(TRCUIFactory.make_badge("MOCK DEMO", TRCTheme.COL_AMBER))
	vb.add_child(top)

	vb.add_child(TRCUIFactory.make_heading("TRC Affiliate Instant-Win Scratch Card", 21, TRCTheme.COL_WHITE))
	vb.add_child(TRCUIFactory.make_body(
		"Click/drag or tap each gold foil panel to reveal hidden affiliate emblems. Match 3 identical tier symbols to win: Gold Tier (+25 TRC), Silver Tier (+15 TRC), Bronze Tier (+8 TRC), or Participation (+5 TRC) into non-withdrawable Entry Balance.",
		13, TRCTheme.COL_MUTED
	))

	var body_row := HBoxContainer.new()
	body_row.add_theme_constant_override("separation", 16)

	_scratch_widget = ScratchCardWidget.new()
	_scratch_widget.cell_revealed.connect(_on_scratch_cell_revealed)
	_scratch_widget.card_completed.connect(_on_scratch_card_completed)
	body_row.add_child(_scratch_widget)

	var side := VBoxContainer.new()
	side.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	side.add_theme_constant_override("separation", 10)
	body_row.add_child(side)

	var legend := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_BORDER, 14, 12)
	var lvb := VBoxContainer.new()
	lvb.add_theme_constant_override("separation", 6)
	legend.add_child(lvb)
	lvb.add_child(TRCUIFactory.make_heading("Prize Tiers (Entry Balance)", 16, TRCTheme.COL_GOLD_LIGHT))
	lvb.add_child(TRCUIFactory.make_mono("★ 3x GOLD CROWN   -> +25 TRC", 13, TRCTheme.COL_GOLD_LIGHT))
	lvb.add_child(TRCUIFactory.make_mono("◆ 3x SILVER STAR  -> +15 TRC", 13, Color("#CBD5E1")))
	lvb.add_child(TRCUIFactory.make_mono("● 3x BRONZE SEAL  -> +8 TRC", 13, Color("#D98A4E")))
	lvb.add_child(TRCUIFactory.make_mono("✦ Participation   -> +5 TRC", 13, TRCTheme.COL_CYAN))
	side.add_child(legend)

	_scratch_status_lbl = TRCUIFactory.make_body("Scratching card: 0 / 9 panels revealed.", 14, TRCTheme.COL_WHITE)
	side.add_child(_scratch_status_lbl)

	var act_row := HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 8)
	act_row.add_child(TRCUIFactory.make_secondary_button("Reveal All Panels", func() -> void:
		if _scratch_widget != null:
			_scratch_widget.reveal_all_cells()
	))
	act_row.add_child(TRCUIFactory.make_secondary_button("New Scratch Card", func() -> void:
		_start_and_render_scratch_card()
	))
	side.add_child(act_row)

	_scratch_reward_box = VBoxContainer.new()
	_scratch_reward_box.add_theme_constant_override("separation", 8)
	side.add_child(_scratch_reward_box)

	vb.add_child(body_row)
	_mode_body.add_child(card)

	var issued: Dictionary = NetworkManager.request_mock_scratch_card(_selected_affiliate_id, aff_name)
	if bool(issued.get("ok", false)):
		_scratch_widget.load_card(issued)
		_scratch_status_lbl.text = "Card %s ready — scratch or tap all 9 panels (0/9 revealed)." % str(issued.get("card_id", ""))
	else:
		_scratch_status_lbl.text = str(issued.get("message", "Unable to issue mock scratch card while offline."))


func _on_scratch_cell_revealed(_idx: int, revealed_count: int) -> void:
	if _scratch_status_lbl != null and _scratch_widget != null:
		_scratch_status_lbl.text = "Card %s — %d / 9 panels revealed." % [_scratch_widget.logic.card_id, revealed_count]


func _on_scratch_card_completed(_tier: String, bonus_trc: int) -> void:
	if _scratch_widget == null:
		return
	var tier_name: String = _scratch_widget.logic.get_tier_display_name()
	if _scratch_status_lbl != null:
		_scratch_status_lbl.text = "REVEALED: %s! Ready to claim +%s (MOCK DEMO)." % [tier_name, TRCApiContracts.format_trc(bonus_trc)]
	_scratch_active_claim = SponsorRewardContract.create_claim(
		"scratch_card",
		_scratch_widget.logic.affiliate_id,
		_scratch_widget.logic.affiliate_name,
		bonus_trc * 10,
		bonus_trc,
		tier_name,
		"Scratch Card %s (%s)" % [_scratch_widget.logic.card_id, tier_name],
		ApplicationState.next_sponsor_claim_seq()
	)
	_render_scratch_reward_panel()


func _render_scratch_reward_panel() -> void:
	if _scratch_reward_box == null or _scratch_active_claim == null:
		return
	for ch in _scratch_reward_box.get_children():
		ch.queue_free()
	var panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_GOLD, 14, 12)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	panel.add_child(vb)
	vb.add_child(TRCUIFactory.make_heading("%s — +%s" % [_scratch_active_claim.tier_label, TRCApiContracts.format_trc(_scratch_active_claim.bonus_entries_trc)], 17, TRCTheme.COL_GOLD_LIGHT, true))
	_populate_claim_controls(vb, _scratch_active_claim, _scratch_claim_receipt, func(rec: Dictionary) -> void:
		_scratch_claim_receipt = rec
		_render_scratch_reward_panel()
	, func() -> void:
		_start_and_render_scratch_card()
	, "Play Another Scratch Card")
	_scratch_reward_box.add_child(panel)


# =============================================================================
# SHARED IDEMPOTENT MOCK CLAIM CONTROLS & LEDGER
# =============================================================================

func _populate_claim_controls(
	container: VBoxContainer,
	claim: SponsorRewardContract,
	receipt: Dictionary,
	on_claimed: Callable,
	on_replay: Callable,
	replay_label: String
) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	var already_done: bool = bool(receipt.get("ok", false))
	var claim_btn := TRCUIFactory.make_primary_button(
		"Claimed +%s (MOCK DEMO)" % TRCApiContracts.format_trc(claim.bonus_entries_trc) if already_done else "Claim +%s Bonus Entries (MOCK DEMO)" % TRCApiContracts.format_trc(claim.bonus_entries_trc),
		func() -> void:
			var res: Dictionary = NetworkManager.submit_sponsor_bonus_claim(claim)
			if bool(res.get("ok", false)):
				if claim.bonus_entries_trc >= 20:
					AudioController.play_sfx("fanfare")
				else:
					AudioController.play_sfx("cheer")
				if on_claimed.is_valid():
					on_claimed.call(res)
			else:
				AudioController.play_sfx("ui_error")
				ApplicationState.notification_pushed.emit(str(res.get("message", "Claim failed.")), "error")
	)
	claim_btn.disabled = already_done
	row.add_child(claim_btn)
	row.add_child(TRCUIFactory.make_secondary_button(replay_label, func() -> void:
		if on_replay.is_valid():
			on_replay.call()
	))
	container.add_child(row)

	if already_done:
		container.add_child(TRCUIFactory.make_mono(
			"Claim ID: %s  •  Target: Non-Withdrawable Entry Balance  •  %s" % [
				str(receipt.get("claim_id", claim.claim_id)),
				str(receipt.get("timestamp_wat", "")),
			],
			12, TRCTheme.COL_EMERALD, true
		))


func _refresh_recent_claims() -> void:
	if _claims_box == null or not is_instance_valid(_claims_box):
		return
	for c in _claims_box.get_children():
		c.queue_free()
	if ApplicationState.bonus_entry_claims.is_empty():
		_claims_box.add_child(TRCUIFactory.make_body(
			"No affiliate bonus claims recorded yet this session. Complete a Trivia round, 25s Signal Catch run, or Instant Scratch Card above to earn bonus Entry Balance.",
			13, TRCTheme.COL_MUTED
		))
		return
	for i in range(mini(6, ApplicationState.bonus_entry_claims.size())):
		var rec: Dictionary = ApplicationState.bonus_entry_claims[i]
		_claims_box.add_child(TRCUIFactory.make_body(
			"[MOCK DEMO] +%s  •  %s  •  %s  •  ID: %s (%s)" % [
				TRCApiContracts.format_trc(int(rec.get("credited_trc", 0))),
				str(rec.get("affiliate_name", "")),
				str(rec.get("summary_text", "")),
				str(rec.get("claim_id", "")),
				str(rec.get("timestamp_wat", "")),
			],
			12, TRCTheme.COL_WHITE
		))

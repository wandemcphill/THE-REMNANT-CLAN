class_name ScreenResultsHistory
extends Control
## Screen 14: Results and Draw History — Searchable and filterable historical draw results.

var _content_box: VBoxContainer
var _search_input: LineEdit
var _filter_status: String = "ALL"
var _list_box: VBoxContainer


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_shell()
	_refresh_list()


func on_screen_entered(_params: Dictionary, _studio: BroadcastController) -> void:
	_refresh_list()


func _build_shell() -> void:
	_content_box.add_child(TRCUIFactory.make_heading("Results & Historical Draw Archive", 24, TRCTheme.COL_WHITE))
	_content_box.add_child(TRCUIFactory.make_body(
		"All published results distinguish between Verified Draws and Settled / Prize Credited Draws. Personal details are never exposed.",
		13, TRCTheme.COL_MUTED
	))

	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 8)
	_search_input = LineEdit.new()
	_search_input.placeholder_text = "Search by Draw ID, ticket number, or public winner name..."
	_search_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_search_input.text_changed.connect(func(_t: String) -> void: _refresh_list())
	bar.add_child(_search_input)

	for st in ["ALL", "PRIZE_CREDITED", "SETTLEMENT_PENDING"]:
		var st_val: String = st
		bar.add_child(TRCUIFactory.make_secondary_button(st_val.replace("_", " "), func() -> void:
			_filter_status = st_val
			_refresh_list()
		))
	_content_box.add_child(bar)

	_list_box = VBoxContainer.new()
	_list_box.add_theme_constant_override("separation", 10)
	_content_box.add_child(_list_box)


func _refresh_list() -> void:
	if _list_box == null:
		return
	for c in _list_box.get_children():
		c.queue_free()

	var q: String = _search_input.text.strip_edges().to_lower() if _search_input != null else ""
	var shown: int = 0
	for r in ApplicationState.historical_results:
		var set_st: String = str(r.get("settlement_status", ""))
		if _filter_status != "ALL" and set_st != _filter_status:
			continue
		var hay: String = ("%s %s %s %d" % [
			str(r.get("draw_id", "")),
			str(r.get("winning_ticket_number", "")),
			str(r.get("public_winner_name", "")),
			int(r.get("denomination", 0)),
		]).to_lower()
		if not q.is_empty() and not hay.contains(q):
			continue
		shown += 1
		var p := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_BORDER, 16, 12)
		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 6)
		p.add_child(vb)

		var top := HBoxContainer.new()
		top.add_theme_constant_override("separation", 8)
		top.add_child(TRCUIFactory.make_mono("%s  •  %s" % [str(r.get("draw_id", "")), TRCApiContracts.format_trc(int(r.get("denomination", 0)))], 15, TRCTheme.COL_GOLD_LIGHT))
		var sp := Control.new()
		sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		top.add_child(sp)
		top.add_child(TRCUIFactory.make_badge("VERIFICATION: " + str(r.get("verification_status", "")), TRCTheme.COL_EMERALD))
		top.add_child(TRCUIFactory.make_badge("SETTLEMENT: " + set_st, TRCTheme.status_colour(set_st)))
		vb.add_child(top)

		vb.add_child(TRCUIFactory.make_body(
			"Winner: %s  |  Ticket: %s  |  %s: %s  |  Participants: %d  |  %s" % [
				str(r.get("public_winner_name", "")),
				str(r.get("winning_ticket_number", "")),
				str(r.get("prize_position", "")),
				TRCApiContracts.format_trc(int(r.get("prize_amount", 0))),
				int(r.get("participant_count", 0)),
				str(r.get("timestamp_wat", "")),
			],
			13, TRCTheme.COL_WHITE
		))
		_list_box.add_child(p)

	if shown == 0:
		_list_box.add_child(TRCUIFactory.make_body("No historical draws match your current filter.", 14, TRCTheme.COL_AMBER))

class_name TournamentBracketController
extends VBoxContainer
## Tournament centre: authoritative multi-table progression for up to 32 entrants (tables of 4,
## advancement each round, final table). Rendering only; the server plans and advances rounds.

signal tournament_action_requested(payload: Dictionary)

var _state: Dictionary = {}

func update_tournament_state(state: Dictionary) -> void:
	_state = state.duplicate(true)
	render()

func get_active_table_count() -> int:
	var n := 0
	for t in _state.get("tables", []):
		if str((t as Dictionary).get("status", "")) in ["in_progress", "lobby", "starting"]:
			n += 1
	return n

func render() -> void:
	UiKit.clear_children(self)
	add_theme_constant_override("separation", 6)
	if _state.is_empty():
		add_child(UiKit.label("No tournament selected.", 14, UiKit.MUTED))
		return
	add_child(UiKit.label(str(_state.get("name", "Tournament")), 18, UiKit.GOLD))
	add_child(UiKit.label("Status: %s  |  Round %d  |  %d / %d entrants" % [str(_state.get("status", "")), int(_state.get("currentRound", 0)), int(_state.get("entrants", 0)), int(_state.get("maxEntrants", 32))], 13, UiKit.MUTED))
	if str(_state.get("status", "")) == "registration" and not bool(_state.get("viewerRegistered", false)):
		var reg := UiKit.button("Register")
		reg.pressed.connect(func(): tournament_action_requested.emit({"action": "register"}))
		add_child(reg)
	for t in _state.get("tables", []):
		var td: Dictionary = t
		var names: Array = []
		for p in td.get("players", []):
			names.append(str((p as Dictionary).get("name", "")))
		var prefix := "FINAL" if bool(td.get("isFinal", false)) else "Round %d - Table %d" % [int(td.get("round", 0)), int(td.get("tableNumber", 0))]
		var l := UiKit.label("%s [%s]: %s" % [prefix, str(td.get("status", "")), ", ".join(names)], 13)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		add_child(l)
	var ranking: Array = _state.get("finalRanking", [])
	if not ranking.is_empty():
		add_child(HSeparator.new())
		add_child(UiKit.label("Final ranking", 16, UiKit.GOLD))
		var i := 1
		for r in ranking:
			add_child(UiKit.label("#%d  %s" % [i, str((r as Dictionary).get("name", r))], 15))
			i += 1

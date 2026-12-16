class_name RoomSetupController
extends VBoxContainer
## Room tab: create a room (Public / Private / Invite, Friendly / Equal Capital / Capitalist, timed or
## bankruptcy championship) and show the lobby. Real-value modes appear only when the host reports that
## the server-side feature flag is on; this UI never touches wallets.

signal room_action_requested(payload: Dictionary)

const MODES := [["FRIENDLY", "Friendly (no stake)"], ["EQUAL_CAPITAL", "Equal Capital (stake)"], ["CAPITALIST", "Capitalist (stake + top-ups)"]]
const OBJECTIVES := [["TIMED_CHAMPIONSHIP", "Timed championship"], ["BANKRUPTCY_CHAMPIONSHIP", "Bankruptcy championship"]]
const VISIBILITIES := [["public", "Public"], ["private", "Private (code)"], ["invite", "Invite only"]]

var _mode: OptionButton
var _objective: OptionButton
var _visibility: OptionButton
var _max_players: SpinBox
var _entry: SpinBox
var _real_value_enabled: bool = false
var _lobby: VBoxContainer
var _create_box: VBoxContainer

func _ready() -> void:
	add_theme_constant_override("separation", 8)
	_create_box = UiKit.vbox(6)
	add_child(_create_box)
	_create_box.add_child(UiKit.label("Create a room", 18, UiKit.GOLD))
	_visibility = _options(VISIBILITIES)
	_create_box.add_child(_visibility)
	_mode = _options(MODES)
	_create_box.add_child(_mode)
	_objective = _options(OBJECTIVES)
	_create_box.add_child(_objective)
	_max_players = SpinBox.new()
	_max_players.min_value = 2
	_max_players.max_value = 6
	_max_players.value = 4
	_max_players.prefix = "Max players "
	_max_players.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	_create_box.add_child(_max_players)
	_entry = SpinBox.new()
	_entry.min_value = 0
	_entry.max_value = 100000
	_entry.prefix = "Entry (TRC) "
	_entry.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	_create_box.add_child(_entry)
	var create := UiKit.button("Create room")
	create.pressed.connect(_on_create)
	_create_box.add_child(create)
	_lobby = UiKit.vbox(6)
	add_child(_lobby)
	_apply_real_value_gate()

func _options(items: Array) -> OptionButton:
	var o := OptionButton.new()
	o.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	for it in items:
		o.add_item(str(it[1]))
		o.set_item_metadata(o.item_count - 1, str(it[0]))
	return o

func _apply_real_value_gate() -> void:
	if _mode == null:
		return
	# Stake modes are selectable only when the server says real-value play is enabled.
	for i in range(_mode.item_count):
		var key := str(_mode.get_item_metadata(i))
		_mode.set_item_disabled(i, key != "FRIENDLY" and not _real_value_enabled)
	if not _real_value_enabled:
		_mode.select(0)
		_entry.value = 0
	_entry.editable = _real_value_enabled

func _on_create() -> void:
	var mode := str(_mode.get_item_metadata(_mode.selected))
	room_action_requested.emit({
		"action": "create",
		"visibility": str(_visibility.get_item_metadata(_visibility.selected)),
		"mode": mode,
		"objective": str(_objective.get_item_metadata(_objective.selected)),
		"maxPlayers": int(_max_players.value),
		"entryTrc": int(_entry.value) if mode != "FRIENDLY" else 0,
	})

## `data` = public room view from /api/property-tycoon/rooms/[id] plus {realValueEnabled, viewerIsHost, viewerReady}.
func render_room(data: Dictionary) -> void:
	_real_value_enabled = bool(data.get("realValueEnabled", false))
	_apply_real_value_gate()
	UiKit.clear_children(_lobby)
	var room: Variant = data.get("room", null)
	if typeof(room) != TYPE_DICTIONARY:
		_create_box.visible = true
		return
	var r: Dictionary = room
	_create_box.visible = false
	_lobby.add_child(UiKit.label("Room %s  -  %s" % [str(r.get("code", "")) if r.get("code", null) != null else "(public)", str(r.get("status", "")).capitalize()], 18, UiKit.GOLD))
	_lobby.add_child(UiKit.label("%s | %s | %d-%d players" % [str(r.get("mode", "")), str(r.get("objective", "")), int(r.get("minPlayers", 2)), int(r.get("maxPlayers", 6))], 13, UiKit.MUTED))
	for seat in r.get("seats", []):
		var sd: Dictionary = seat
		_lobby.add_child(UiKit.label("Seat %d  %s  %s" % [int(sd.get("seat", 0)), str(sd.get("displayName", "")), "READY" if bool(sd.get("ready", false)) else "not ready"], 15))
	var row := UiKit.hbox(6)
	_lobby.add_child(row)
	if str(r.get("status", "")) == "lobby":
		var ready_btn := UiKit.button("Not ready" if bool(data.get("viewerReady", false)) else "Ready")
		ready_btn.pressed.connect(func(): room_action_requested.emit({"action": "ready", "ready": not bool(data.get("viewerReady", false))}))
		row.add_child(ready_btn)
		if bool(data.get("viewerIsHost", false)):
			var start := UiKit.button("Start match")
			start.pressed.connect(func(): room_action_requested.emit({"action": "start"}))
			row.add_child(start)
		var leave := UiKit.button("Leave")
		leave.pressed.connect(func(): room_action_requested.emit({"action": "leave"}))
		row.add_child(leave)

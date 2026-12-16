class_name ActionDock
extends PanelContainer
## Bottom dock: dice readout and the primary turn actions. Buttons exist only for actions the server lists in
## `viewer.availableActions`; the client never enables an action on its own authority.

signal action_requested(action_type: String, payload: Dictionary)

var _dice_a: Label
var _dice_b: Label
var _row: HBoxContainer
var _status: Label
var _confirming: String = ""
var _busy: bool = false

func _ready() -> void:
	var v := UiKit.vbox(6)
	add_child(v)
	_status = UiKit.label("", 15, UiKit.MUTED)
	_status.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(_status)
	var h := UiKit.hbox(12)
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(h)
	_dice_a = _dice_box()
	_dice_b = _dice_box()
	h.add_child(_dice_a)
	h.add_child(_dice_b)
	_row = UiKit.hbox(8)
	_row.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_child(_row)

func _dice_box() -> Label:
	var l := UiKit.label("-", 26, UiKit.GOLD)
	l.custom_minimum_size = Vector2(46, 46)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.add_theme_stylebox_override("normal", UiKit.style(Color(0.1, 0.12, 0.2), 8, UiKit.GOLD, 2))
	return l

func set_busy(busy: bool) -> void:
	_busy = busy
	for c in _row.get_children():
		if c is Button:
			(c as Button).disabled = busy

func show_dice(dice: Array) -> void:
	if dice.size() < 2:
		return
	if QualitySettings.reduced_motion:
		_dice_a.text = str(int(dice[0]))
		_dice_b.text = str(int(dice[1]))
		return
	var tw := create_tween()
	for i in range(6):
		tw.tween_callback(func():
			_dice_a.text = str(1 + randi() % 6)
			_dice_b.text = str(1 + randi() % 6))
		tw.tween_interval(0.05)
	tw.tween_callback(func():
		_dice_a.text = str(int(dice[0]))
		_dice_b.text = str(int(dice[1])))

func render(s: Dictionary) -> void:
	_busy = false
	_confirming = ""
	UiKit.clear_children(_row)
	var dice: Variant = s.get("lastDice", null)
	if typeof(dice) == TYPE_ARRAY and (dice as Array).size() >= 2 and _dice_a.text == "-":
		_dice_a.text = str(int(dice[0]))
		_dice_b.text = str(int(dice[1]))
	if SnapshotModel.viewer_role(s) != "player":
		_status.text = "Spectating - actions are for seated players only."
		return
	var status := str(s.get("status", "ACTIVE"))
	if status != "ACTIVE":
		_status.text = "Match paused." if status == "PAUSED" else "Match finished."
		return
	var me := SnapshotModel.my_player(s)
	var cur := SnapshotModel.player_by_id(s, str(s.get("currentPlayerId", "")))
	if SnapshotModel.is_my_turn(s):
		_status.text = "Your turn - %s" % _phase_hint(str(s.get("turnPhase", "")))
	else:
		_status.text = "Waiting for %s..." % str(cur.get("name", "another player"))

	if SnapshotModel.can(s, "ROLL_DICE"):
		_add("Roll Dice  [Space]", "ROLL_DICE", {}, true)
	if SnapshotModel.can(s, "BUY_PROPERTY"):
		var pid := TileCatalog.property_for_tile(int(me.get("tileIndex", 0)))
		var price := TileCatalog.property_price(pid)
		_add("Buy %s" % (SnapshotModel.fmt_money(price) if price > 0 else "property"), "BUY_PROPERTY", {}, true)
	if SnapshotModel.can(s, "DECLINE_PROPERTY"):
		_add("Pass", "DECLINE_PROPERTY", {})
	if SnapshotModel.can(s, "PAY_PRISON_BAIL"):
		var prison: Variant = me.get("prison", null)
		var bail := int((prison as Dictionary).get("bailAmount", 0)) if typeof(prison) == TYPE_DICTIONARY else 0
		_add("Pay bail %s" % SnapshotModel.fmt_money(bail), "PAY_PRISON_BAIL", {}, true)
	if SnapshotModel.can(s, "ROLL_PRISON_ESCAPE"):
		_add("Try escape roll (doubles)", "ROLL_PRISON_ESCAPE", {})
	if SnapshotModel.can(s, "SERVE_PRISON_TURN"):
		_add("Serve turn", "SERVE_PRISON_TURN", {})
	if SnapshotModel.can(s, "PAY_DEBT"):
		_add("Pay debt", "PAY_DEBT", {}, true)
	if SnapshotModel.can(s, "END_TURN"):
		_add("End turn", "END_TURN", {})
	if SnapshotModel.can(s, "REQUEST_PAUSE"):
		_add("Request pause", "REQUEST_PAUSE", {})
	if SnapshotModel.can(s, "DECLARE_BANKRUPTCY"):
		_add_confirm("Declare bankruptcy", "DECLARE_BANKRUPTCY")
	if SnapshotModel.can(s, "FORFEIT_MATCH"):
		_add_confirm("Forfeit", "FORFEIT_MATCH")

func _phase_hint(phase: String) -> String:
	match phase:
		"AWAITING_ROLL": return "roll the dice"
		"AWAITING_ACTION": return "buy, build or end your turn"
		"AWAITING_EVENT": return "make your decision"
		"AWAITING_DEBT": return "settle your debt (sell, mortgage or declare bankruptcy)"
		_: return ""

func _add(text: String, action: String, payload: Dictionary, primary: bool = false) -> Button:
	var b := UiKit.button(text)
	if primary:
		b.add_theme_color_override("font_color", UiKit.GOLD)
	b.pressed.connect(func():
		set_busy(true)
		action_requested.emit(action, payload))
	_row.add_child(b)
	return b

func _add_confirm(text: String, action: String) -> void:
	var b := UiKit.button(text)
	b.add_theme_color_override("font_color", UiKit.BAD)
	b.pressed.connect(func():
		if _confirming == action:
			_confirming = ""
			set_busy(true)
			action_requested.emit(action, {})
		else:
			_confirming = action
			b.text = "Tap again to confirm"
			get_tree().create_timer(3.0).timeout.connect(func():
				if is_instance_valid(b) and _confirming == action:
					_confirming = ""
					b.text = text))
	_row.add_child(b)

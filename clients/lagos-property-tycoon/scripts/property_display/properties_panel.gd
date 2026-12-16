class_name PropertiesPanel
extends VBoxContainer
## "My portfolio" and trading tab. Management buttons (upgrade, sell, mortgage, utilities, trades) only
## exist when the server lists the matching action as available; all validation stays on the server.

signal action_requested(action_type: String, payload: Dictionary)

var _trade_partner: OptionButton
var _offer_prop: OptionButton
var _request_prop: OptionButton
var _offer_cash: SpinBox
var _request_cash: SpinBox
var _last_snapshot: Dictionary = {}

func render(s: Dictionary) -> void:
	_last_snapshot = s
	UiKit.clear_children(self)
	add_theme_constant_override("separation", 8)
	if SnapshotModel.viewer_role(s) != "player":
		add_child(UiKit.label("Spectators cannot see private negotiations or manage property.", 14, UiKit.MUTED))
		_render_public_ownership(s)
		return
	var me := SnapshotModel.my_player(s)
	var owned: Array = me.get("propertyIds", [])
	if owned.is_empty():
		add_child(UiKit.label("You do not own any property yet. Land on a plot and buy it.", 14, UiKit.MUTED))
	for pid in owned:
		_add_property_row(s, str(pid))
	_render_trades(s, me)

func _render_public_ownership(s: Dictionary) -> void:
	for p in s.get("players", []):
		var pd: Dictionary = p
		var ids: Array = pd.get("propertyIds", [])
		add_child(UiKit.label("%s: %d properties" % [str(pd.get("name", "")), ids.size()], 14))

func _add_property_row(s: Dictionary, pid: String) -> void:
	var st: Dictionary = (s.get("properties", {}) as Dictionary).get(pid, {})
	var level := clampi(int(st.get("level", 0)), 0, 4)
	var card := UiKit.panel(Color(0.09, 0.11, 0.17, 0.95), 8)
	var v := UiKit.vbox(4)
	card.add_child(v)
	var title := "%s%s" % [TileCatalog.property_name(pid), "  (mortgaged)" if bool(st.get("mortgaged", false)) else ""]
	v.add_child(UiKit.label(title, 16, UiKit.GOLD))
	v.add_child(UiKit.label("%s  |  rent %s" % [TileCatalog.LEVEL_NAMES[level], SnapshotModel.fmt_money(st.get("rent", 0))], 13, UiKit.MUTED))
	var utils: Array = st.get("utilities", [])
	if not utils.is_empty():
		var names: Array = []
		for u in utils:
			names.append(str(TileCatalog.UTILITIES.get(str(u), str(u))))
		v.add_child(UiKit.label("Utilities: %s" % ", ".join(names), 13, UiKit.MUTED))
	var row := UiKit.hbox(6)
	v.add_child(row)
	if SnapshotModel.can(s, "UPGRADE_PROPERTY") and level < 4:
		_btn(row, "Upgrade", "UPGRADE_PROPERTY", {"propertyId": pid})
	if SnapshotModel.can(s, "SELL_BUILDING") and level > 0:
		_btn(row, "Sell floor", "SELL_BUILDING", {"propertyId": pid})
	if SnapshotModel.can(s, "TOGGLE_MORTGAGE"):
		_btn(row, "Redeem" if bool(st.get("mortgaged", false)) else "Mortgage", "TOGGLE_MORTGAGE", {"propertyId": pid})
	if SnapshotModel.can(s, "INSTALL_UTILITY"):
		var opt := OptionButton.new()
		opt.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
		opt.add_item("Add utility...")
		var ids: Array = []
		for uid in TileCatalog.UTILITIES.keys():
			if not utils.has(uid):
				opt.add_item(str(TileCatalog.UTILITIES[uid]))
				ids.append(uid)
		opt.item_selected.connect(func(i: int):
			if i > 0 and i - 1 < ids.size():
				action_requested.emit("INSTALL_UTILITY", {"propertyId": pid, "utilityId": ids[i - 1]}))
		if ids.size() > 0:
			row.add_child(opt)
	add_child(card)

func _btn(parent: Node, text: String, action: String, payload: Dictionary) -> void:
	var b := UiKit.button(text)
	b.pressed.connect(func(): action_requested.emit(action, payload))
	parent.add_child(b)

func _render_trades(s: Dictionary, me: Dictionary) -> void:
	add_child(HSeparator.new())
	add_child(UiKit.label("Trades", 18, UiKit.GOLD))
	var trades: Array = s.get("trades", [])
	if trades.is_empty():
		add_child(UiKit.label("No pending trades.", 14, UiKit.MUTED))
	for t in trades:
		var td: Dictionary = t
		var from_p := SnapshotModel.player_by_id(s, str(td.get("fromId", "")))
		var to_p := SnapshotModel.player_by_id(s, str(td.get("toId", "")))
		var text := "%s offers %s + %d props for %s + %d props to %s" % [
			str(from_p.get("name", "?")), SnapshotModel.fmt_money(td.get("offerCash", 0)), (td.get("offerPropertyIds", []) as Array).size(),
			SnapshotModel.fmt_money(td.get("requestCash", 0)), (td.get("requestPropertyIds", []) as Array).size(), str(to_p.get("name", "?"))]
		var lbl := UiKit.label(text, 13)
		lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		add_child(lbl)
		var row := UiKit.hbox(6)
		add_child(row)
		var tid := str(td.get("id", ""))
		if str(td.get("toId", "")) == str(me.get("id", "")) and SnapshotModel.can(s, "RESPOND_TRADE"):
			_btn(row, "Accept", "RESPOND_TRADE", {"tradeId": tid, "decision": "ACCEPT"})
			_btn(row, "Decline", "RESPOND_TRADE", {"tradeId": tid, "decision": "DECLINE"})
		if str(td.get("fromId", "")) == str(me.get("id", "")) and SnapshotModel.can(s, "CANCEL_TRADE"):
			_btn(row, "Cancel", "CANCEL_TRADE", {"tradeId": tid})
	if SnapshotModel.can(s, "PROPOSE_TRADE"):
		_render_proposal_form(s, me)

func _render_proposal_form(s: Dictionary, me: Dictionary) -> void:
	add_child(UiKit.label("Propose a trade", 15))
	_trade_partner = OptionButton.new()
	_trade_partner.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	var partner_ids: Array = []
	for p in s.get("players", []):
		var pd: Dictionary = p
		if str(pd.get("id", "")) != str(me.get("id", "")) and not bool(pd.get("isBankrupt", false)):
			_trade_partner.add_item(str(pd.get("name", "")))
			partner_ids.append(str(pd.get("id", "")))
	if partner_ids.is_empty():
		return
	add_child(_trade_partner)
	_offer_prop = _prop_option("I give: (no property)", me.get("propertyIds", []))
	add_child(_offer_prop)
	_offer_cash = _cash_spin("I give cash")
	add_child(_offer_cash)
	_request_prop = OptionButton.new()
	_request_prop.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	add_child(_request_prop)
	_request_cash = _cash_spin("I ask cash")
	add_child(_request_cash)
	var refresh := func(_i: int = 0):
		_request_prop.clear()
		_request_prop.add_item("I ask: (no property)")
		var partner := SnapshotModel.player_by_id(s, partner_ids[_trade_partner.selected])
		for pid in partner.get("propertyIds", []):
			_request_prop.add_item(TileCatalog.property_name(str(pid)))
			_request_prop.set_item_metadata(_request_prop.item_count - 1, str(pid))
	_trade_partner.item_selected.connect(refresh)
	refresh.call()
	var send := UiKit.button("Send offer")
	send.pressed.connect(func():
		var offer_ids: Array = []
		var request_ids: Array = []
		if _offer_prop.selected > 0:
			offer_ids.append(str(_offer_prop.get_item_metadata(_offer_prop.selected)))
		if _request_prop.selected > 0:
			request_ids.append(str(_request_prop.get_item_metadata(_request_prop.selected)))
		action_requested.emit("PROPOSE_TRADE", {
			"toId": partner_ids[_trade_partner.selected],
			"offerPropertyIds": offer_ids,
			"requestPropertyIds": request_ids,
			"offerCash": int(_offer_cash.value),
			"requestCash": int(_request_cash.value),
		}))
	add_child(send)

func _prop_option(placeholder: String, ids: Array) -> OptionButton:
	var o := OptionButton.new()
	o.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	o.add_item(placeholder)
	for pid in ids:
		o.add_item(TileCatalog.property_name(str(pid)))
		o.set_item_metadata(o.item_count - 1, str(pid))
	return o

func _cash_spin(prefix: String) -> SpinBox:
	var sb := SpinBox.new()
	sb.min_value = 0
	sb.max_value = 100000000
	sb.step = 10000
	sb.prefix = prefix + " N"
	sb.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	return sb

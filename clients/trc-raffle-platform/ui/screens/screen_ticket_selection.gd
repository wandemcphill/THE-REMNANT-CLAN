class_name ScreenTicketSelection
extends Control
## Screen 4: Ticket Selection — Clean transactional quantity selector with separate Entry vs Prize balance notice.

var _content_box: VBoxContainer
var _qty: int = 1


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()


func on_screen_entered(_params: Dictionary, _studio: BroadcastController) -> void:
	_qty = 1
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	var d: Dictionary = ApplicationState.get_selected_draw()
	var did: String = str(d.get("draw_id", ""))
	var denom: int = int(d.get("denomination", 100))
	var total_cost: int = _qty * denom
	var sufficient: bool = ApplicationState.available_entry_balance >= total_cost

	_content_box.add_child(TRCUIFactory.make_heading("Ticket Selection — %s" % str(d.get("title", "")), 24, TRCTheme.COL_WHITE))
	_content_box.add_child(TRCUIFactory.make_body(
		"Demonstration Mode: Ticket purchases use clearly labelled mock transactions with idempotent request keys. Real TRC transactions are validated exclusively by the TRC backend.",
		13, TRCTheme.COL_AMBER
	))

	# Draw quick selector
	var draw_bar := HBoxContainer.new()
	draw_bar.add_theme_constant_override("separation", 6)
	for item in ApplicationState.draws:
		var item_id: String = str(item.get("draw_id", ""))
		var lbl: String = "%d TRC" % int(item.get("denomination", 100))
		var b: Button = TRCUIFactory.make_primary_button(lbl, func() -> void: pass) if item_id == did else TRCUIFactory.make_secondary_button(lbl, func() -> void:
			ApplicationState.selected_draw_id = item_id
			_build_ui()
		)
		b.custom_minimum_size = Vector2(88, 34)
		draw_bar.add_child(b)
	_content_box.add_child(draw_bar)

	# Quantity Selector Panel
	var panel := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_GOLD, 20, 18)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 14)
	panel.add_child(vb)

	vb.add_child(TRCUIFactory.make_heading("Select Ticket Quantity", 18, TRCTheme.COL_GOLD_LIGHT))

	var qty_row := HBoxContainer.new()
	qty_row.add_theme_constant_override("separation", 10)
	qty_row.add_child(TRCUIFactory.make_secondary_button("- 1", func() -> void:
		_qty = maxi(1, _qty - 1)
		_build_ui()
	))
	qty_row.add_child(TRCUIFactory.make_mono("  %d Ticket(s)  " % _qty, 22, TRCTheme.COL_WHITE))
	qty_row.add_child(TRCUIFactory.make_secondary_button("+ 1", func() -> void:
		_qty = mini(20, _qty + 1)
		_build_ui()
	))
	for preset in [1, 2, 5, 10]:
		var p_val: int = preset
		qty_row.add_child(TRCUIFactory.make_secondary_button("x%d" % p_val, func() -> void:
			_qty = p_val
			_build_ui()
		))
	vb.add_child(qty_row)

	# Cost & Balance Summary
	var summary := HBoxContainer.new()
	summary.add_theme_constant_override("separation", 12)
	summary.add_child(TRCUIFactory.make_stat_tile("Unit Denomination", TRCApiContracts.format_trc(denom), TRCTheme.COL_WHITE))
	summary.add_child(TRCUIFactory.make_stat_tile("Total Entry Cost (Display)", TRCApiContracts.format_trc(total_cost), TRCTheme.COL_GOLD_LIGHT))
	summary.add_child(TRCUIFactory.make_stat_tile(
		"Available Entry Balance",
		TRCApiContracts.format_trc(ApplicationState.available_entry_balance),
		TRCTheme.COL_EMERALD if sufficient else TRCTheme.COL_CRIMSON
	))
	vb.add_child(summary)

	if not sufficient:
		vb.add_child(TRCUIFactory.make_badge(
			"INSUFFICIENT ENTRY BALANCE — Note: Withdrawable Prize Balance (%s) is kept strictly separate." % TRCApiContracts.format_trc(ApplicationState.withdrawable_prize_balance),
			TRCTheme.COL_CRIMSON
		))

	var cta := HBoxContainer.new()
	cta.add_theme_constant_override("separation", 12)
	var review_btn := TRCUIFactory.make_primary_button("Review Purchase ->", func() -> void:
		RaffleManager.prepare_purchase(did, _qty)
		ApplicationState.navigate_to("purchase_confirmation", {"draw_id": did})
	)
	cta.add_child(review_btn)
	cta.add_child(TRCUIFactory.make_secondary_button("Cancel", func() -> void:
		ApplicationState.navigate_to("draw_details", {"draw_id": did})
	))
	vb.add_child(cta)
	_content_box.add_child(panel)

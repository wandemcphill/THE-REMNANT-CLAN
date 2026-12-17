class_name ScreenDrawVerification
extends Control
## Screen 15: Draw Integrity & Verification Presentation — Displays backend-supplied verification records accurately.

var _content_box: VBoxContainer
var _draw_id: String = "TRC-2026-12-13-D4"


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var pair: Array = TRCUIFactory.make_scroll_page()
	add_child(pair[0])
	_content_box = pair[1]
	_build_ui()


func on_screen_entered(params: Dictionary, _studio: BroadcastController) -> void:
	if params.has("draw_id"):
		_draw_id = str(params["draw_id"])
	_build_ui()


func _build_ui() -> void:
	for c in _content_box.get_children():
		c.queue_free()

	var rec: Dictionary = NetworkManager.fetch_verification_record(_draw_id)
	_content_box.add_child(TRCUIFactory.make_heading("Draw Integrity & Verification Record", 24, TRCTheme.COL_WHITE))
	_content_box.add_child(TRCUIFactory.make_body(
		"Important: This Godot client presents verification records supplied by the TRC backend. It does not generate cryptographic hashes or independently certify raffle fairness.",
		13, TRCTheme.COL_AMBER
	))

	var sel_row := HBoxContainer.new()
	sel_row.add_theme_constant_override("separation", 6)
	for d in ApplicationState.draws:
		var did: String = str(d.get("draw_id", ""))
		var b := TRCUIFactory.make_secondary_button("Draw %d" % int(d.get("draw_number", 1)), func() -> void:
			_draw_id = did
			_build_ui()
		)
		b.custom_minimum_size = Vector2(78, 32)
		sel_row.add_child(b)
	_content_box.add_child(sel_row)

	var card := TRCUIFactory.make_panel(TRCTheme.COL_BG_PANEL, TRCTheme.COL_CYAN, 20, 16)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	card.add_child(vb)

	var fields: Array[Array] = [
		["Draw Identifier", str(rec.get("draw_id", ""))],
		["Ticket Snapshot Status", str(rec.get("ticket_snapshot_status", ""))],
		["Eligible Ticket Count", str(int(rec.get("eligible_ticket_count", 0)))],
		["Commitment Hash", str(rec.get("commitment_hash", ""))],
		["Seed Commitment", str(rec.get("seed_commitment", ""))],
		["Seed Reveal", str(rec.get("seed_reveal", ""))],
		["Winner Verification", str(rec.get("winner_verification", ""))],
		["Draw Timestamp (WAT)", str(rec.get("draw_timestamp_wat", ""))],
		["Settlement Reference", str(rec.get("settlement_reference", ""))],
	]
	for pair_item in fields:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		var k_lbl := TRCUIFactory.make_body(str(pair_item[0]) + ":", 14, TRCTheme.COL_MUTED)
		k_lbl.custom_minimum_size = Vector2(210, 0)
		row.add_child(k_lbl)
		var v_lbl := TRCUIFactory.make_mono(str(pair_item[1]), 14, TRCTheme.COL_WHITE)
		v_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(v_lbl)
		vb.add_child(row)
	_content_box.add_child(card)

	var guide := TRCUIFactory.make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_BORDER, 16, 12)
	var gvb := VBoxContainer.new()
	gvb.add_theme_constant_override("separation", 6)
	guide.add_child(gvb)
	gvb.add_child(TRCUIFactory.make_heading("Understanding Verification & Settlement States", 16, TRCTheme.COL_GOLD_LIGHT))
	gvb.add_child(TRCUIFactory.make_body("• Ticket Snapshot Frozen: Entry window closed and eligible ticket list locked on the TRC backend.", 13, TRCTheme.COL_MUTED))
	gvb.add_child(TRCUIFactory.make_body("• Winner Verification Pending / Verified: Backend audit confirms winning ticket ownership and eligibility.", 13, TRCTheme.COL_MUTED))
	gvb.add_child(TRCUIFactory.make_body("• Settlement Pending / Prize Credited: Financial ledger credits the winner's separate Withdrawable Prize Balance.", 13, TRCTheme.COL_MUTED))
	_content_box.add_child(guide)

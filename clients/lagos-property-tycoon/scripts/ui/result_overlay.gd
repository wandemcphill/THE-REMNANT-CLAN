class_name ResultOverlay
extends PanelContainer
## End-of-match podium from the server's `result` (standings + prize shares). Display only.

signal exit_requested

var _title: Label
var _body: VBoxContainer

func _ready() -> void:
	visible = false
	custom_minimum_size = Vector2(480, 0)
	var v := UiKit.vbox(8)
	add_child(v)
	_title = UiKit.label("", 26, UiKit.GOLD)
	_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(_title)
	_body = UiKit.vbox(4)
	v.add_child(_body)
	var b := UiKit.button("Back to Property Tycoon lobby")
	b.pressed.connect(func(): exit_requested.emit())
	v.add_child(b)

func render(s: Dictionary) -> void:
	var result: Variant = s.get("result", null)
	if str(s.get("status", "")) != "COMPLETED" or typeof(result) != TYPE_DICTIONARY:
		visible = false
		return
	var r: Dictionary = result
	visible = true
	var winner := SnapshotModel.player_by_id(s, str(r.get("winnerId", "")))
	_title.text = "%s wins Lagos!" % str(winner.get("name", "Nobody")) if not winner.is_empty() else "Match complete"
	UiKit.clear_children(_body)
	var reason := str(r.get("reason", ""))
	_body.add_child(UiKit.label({"TIMER_EXPIRED": "Time is up - highest net worth wins.", "LAST_SURVIVOR": "Last player standing.", "ABANDONED": "Match abandoned."}.get(reason, reason), 14, UiKit.MUTED))
	var shares: Dictionary = {}
	for sh in r.get("prizeShares", []):
		shares[str((sh as Dictionary).get("playerId", ""))] = int((sh as Dictionary).get("sharePct", 0))
	for row in r.get("standings", []):
		var d: Dictionary = row
		var share := int(shares.get(str(d.get("playerId", "")), 0))
		var text := "#%d  %s  -  net worth %s%s" % [int(d.get("rank", 0)), str(d.get("name", "")), SnapshotModel.fmt_money(d.get("netWorth", 0)), ("   (%d%% of pool)" % share) if share > 0 else ""]
		_body.add_child(UiKit.label(text, 16, UiKit.GOLD if int(d.get("rank", 0)) == 1 else UiKit.TEXT))

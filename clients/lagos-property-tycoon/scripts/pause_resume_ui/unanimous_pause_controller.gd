class_name UnanimousPauseController
extends PanelContainer
## Overlay for the Unanimous Pause protocol: any player may request, every active player must approve, and
## resume needs every player to mark ready. Spectators only see the status.

signal action_requested(action_type: String, payload: Dictionary)

var _title: Label
var _detail: Label
var _row: HBoxContainer

func _ready() -> void:
	visible = false
	custom_minimum_size = Vector2(420, 0)
	var v := UiKit.vbox(8)
	add_child(v)
	_title = UiKit.label("", 22, UiKit.GOLD)
	_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(_title)
	_detail = UiKit.label("", 15)
	_detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_detail.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(_detail)
	_row = UiKit.hbox(8)
	_row.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(_row)

static func banner_label(status: String) -> String:
	match status:
		"PAUSE_REQUESTED": return "PAUSE REQUESTED"
		"PAUSED": return "UNANIMOUS PAUSE CONFIRMED"
		"RESUME_WAITING": return "WAITING FOR PLAYERS TO RESUME"
		_: return "LIVE MATCH"

func render(s: Dictionary) -> void:
	var pause: Dictionary = s.get("pause", {})
	var status := str(pause.get("status", "ACTIVE"))
	UiKit.clear_children(_row)
	if status == "ACTIVE" or str(s.get("status", "")) == "COMPLETED":
		visible = false
		return
	visible = true
	_title.text = banner_label(status)
	var approvals: Dictionary = pause.get("approvals", {})
	var ready: Dictionary = pause.get("ready", {})
	var requester := SnapshotModel.player_by_id(s, str(pause.get("requestedBy", "")))
	match status:
		"PAUSE_REQUESTED":
			_detail.text = "%s asked to pause. Approved: %s" % [str(requester.get("name", "A player")), _names(s, approvals)]
			if SnapshotModel.can(s, "APPROVE_PAUSE"):
				_btn("Approve pause", "APPROVE_PAUSE")
			if SnapshotModel.can(s, "DENY_PAUSE"):
				_btn("Deny", "DENY_PAUSE")
		"PAUSED", "RESUME_WAITING":
			_detail.text = "The match clock is frozen. Ready to resume: %s" % _names(s, ready)
			if SnapshotModel.can(s, "MARK_READY_TO_RESUME"):
				_btn("I'm ready to resume", "MARK_READY_TO_RESUME")

func _names(s: Dictionary, flags: Dictionary) -> String:
	var out: Array = []
	for p in s.get("players", []):
		var pd: Dictionary = p
		if bool(flags.get(str(pd.get("id", "")), false)):
			out.append(str(pd.get("name", "")))
	return ", ".join(out) if not out.is_empty() else "nobody yet"

func _btn(text: String, action: String) -> void:
	var b := UiKit.button(text)
	b.pressed.connect(func():
		b.disabled = true
		action_requested.emit(action, {}))
	_row.add_child(b)

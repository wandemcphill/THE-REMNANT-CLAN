class_name EventDialog
extends PanelContainer
## Centre-screen theatrical event card. Choices are shown only to the target player (the server sends
## `choices` as null to everyone else); other viewers see who is deciding.

signal choice_selected(choice_id: String)

var _title: Label
var _subtitle: Label
var _dialogue: Label
var _choices: VBoxContainer
var _instance_id: String = ""

func _ready() -> void:
	visible = false
	custom_minimum_size = Vector2(460, 0)
	var v := UiKit.vbox(8)
	add_child(v)
	_title = UiKit.label("", 24, UiKit.GOLD)
	_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_title)
	_subtitle = UiKit.label("", 15, UiKit.MUTED)
	_subtitle.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_subtitle)
	_dialogue = UiKit.label("", 17)
	_dialogue.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_dialogue)
	_choices = UiKit.vbox(6)
	v.add_child(_choices)

func current_instance() -> String:
	return _instance_id

func render(s: Dictionary) -> void:
	var ev: Variant = s.get("activeEvent", null)
	if typeof(ev) != TYPE_DICTIONARY:
		visible = false
		_instance_id = ""
		return
	var e: Dictionary = ev
	var instance := str(e.get("instanceId", ""))
	var target_id := str(e.get("targetPlayerId", ""))
	var target := SnapshotModel.player_by_id(s, target_id)
	_title.text = str(e.get("title", ""))
	_subtitle.text = str(e.get("subtitle", ""))
	_dialogue.text = str(e.get("dialogue", ""))
	if instance != _instance_id:
		_instance_id = instance
		UiKit.clear_children(_choices)
	visible = true
	UiKit.clear_children(_choices)
	var choices: Variant = e.get("choices", null)
	var mine := SnapshotModel.viewer_player_id(s) == target_id and typeof(choices) == TYPE_ARRAY
	if mine and SnapshotModel.can(s, "RESOLVE_EVENT_CHOICE"):
		for c in choices:
			var cd: Dictionary = c
			var label := str(cd.get("label", cd.get("id", "")))
			var b := UiKit.button(label)
			var cid := str(cd.get("id", ""))
			b.pressed.connect(func():
				_set_all_disabled(true)
				choice_selected.emit(cid))
			_choices.add_child(b)
	else:
		_choices.add_child(UiKit.label("Waiting for %s to decide..." % str(target.get("name", "the player")), 15, UiKit.MUTED))

func _set_all_disabled(d: bool) -> void:
	for c in _choices.get_children():
		if c is Button:
			(c as Button).disabled = d

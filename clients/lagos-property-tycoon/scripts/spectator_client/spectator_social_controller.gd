class_name SpectatorSocialController
extends VBoxContainer
## Social tab: broadcast camera presets (spectators), the viewer's OWN chat channel and cosmetic gift cues.
##
## Chat isolation is enforced by the server: the channel is derived from the authenticated seat list, so a
## spectator is never sent the players channel and the client cannot choose a channel. This UI just renders
## whatever channel the host reports and sends only the message body.
## Gifts and reactions are cosmetic: they animate here but never become game actions.

signal camera_preset_selected(preset_name: String)
signal chat_submitted(text: String)
## Asks the web host to open its gift picker. Payment stays on the TRC API; the game only asks.
signal gift_picker_requested

const PRESETS := [
	["FULL_BOARD", "Full board"], ["ACTIVE_PROPERTY", "Active property"], ["CURRENT_PLAYER", "Current player"],
	["EVENT_CAMERA", "Event"], ["CITY_OVERVIEW", "City"], ["PRISON_TRANSPORT", "Prison transport"],
	["TRAFFIC_CAMERA", "Traffic"], ["TOURNAMENT_OVERVIEW", "Tournament"],
]

var is_spectator_mode: bool = false
var channel: String = ""
var _presence: Label
var _camera_box: GridContainer
var _chat_title: Label
var _chat_log: RichTextLabel
var _input: LineEdit
var _gift_banner: Label
var _gift_clear: SceneTreeTimer

func _ready() -> void:
	add_theme_constant_override("separation", 6)
	_presence = UiKit.label("", 14, UiKit.MUTED)
	add_child(_presence)
	_camera_box = GridContainer.new()
	_camera_box.columns = 2
	add_child(_camera_box)
	for p in PRESETS:
		var b := UiKit.button(str(p[1]))
		var key := str(p[0])
		b.pressed.connect(func(): camera_preset_selected.emit(key))
		_camera_box.add_child(b)
	add_child(HSeparator.new())
	_chat_title = UiKit.label("Chat", 16, UiKit.GOLD)
	add_child(_chat_title)
	_chat_log = RichTextLabel.new()
	_chat_log.bbcode_enabled = false
	_chat_log.scroll_following = true
	_chat_log.custom_minimum_size = Vector2(0, 180)
	_chat_log.size_flags_vertical = Control.SIZE_EXPAND_FILL
	add_child(_chat_log)
	var row := UiKit.hbox(6)
	add_child(row)
	_input = LineEdit.new()
	_input.placeholder_text = "Say something..."
	_input.max_length = 500
	_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_input.custom_minimum_size = Vector2(0, UiKit.MIN_TOUCH)
	_input.text_submitted.connect(_submit)
	row.add_child(_input)
	var send := UiKit.button("Send")
	send.pressed.connect(func(): _submit(_input.text))
	row.add_child(send)
	var gift_btn := UiKit.button("Send a gift")
	gift_btn.pressed.connect(func(): gift_picker_requested.emit())
	add_child(gift_btn)
	_gift_banner = UiKit.label("", 18, UiKit.GOLD)
	_gift_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(_gift_banner)
	set_spectator_mode(false)

func set_spectator_mode(enabled: bool) -> void:
	is_spectator_mode = enabled
	if _camera_box:
		# Camera presets are a broadcast feature for spectators; seated players keep the auto-director.
		_camera_box.visible = enabled
	if _chat_title and channel == "":
		_chat_title.text = "Spectator chat" if enabled else "Players chat (private)"

func set_presence(players: int, spectators: int) -> void:
	_presence.text = "%d playing  |  %d watching" % [players, spectators]

## `data` = {channel: "players"|"spectators", messages: [{id, userId, displayName, body, createdAtMs}]}
func render_chat(data: Dictionary) -> void:
	channel = str(data.get("channel", ""))
	_chat_title.text = "Players chat (private)" if channel == "players" else "Spectator chat"
	_chat_log.clear()
	for m in data.get("messages", []):
		var md: Dictionary = m
		_chat_log.append_text("%s: %s\n" % [str(md.get("displayName", "?")), str(md.get("body", ""))])

func _submit(text: String) -> void:
	var t := text.strip_edges()
	if t == "":
		return
	_input.text = ""
	chat_submitted.emit(t)

## `data` = {giftName, senderName, recipientName?}. Cosmetic only.
func show_gift_cue(data: Dictionary) -> void:
	_gift_banner.text = "%s sent %s!" % [str(data.get("senderName", "Someone")), str(data.get("giftName", "a gift"))]
	if _gift_clear:
		_gift_clear.timeout.disconnect(_clear_gift)
	_gift_clear = get_tree().create_timer(3.5)
	_gift_clear.timeout.connect(_clear_gift)
	if not QualitySettings.reduced_motion:
		var tw := create_tween()
		_gift_banner.scale = Vector2(1.2, 1.2)
		tw.tween_property(_gift_banner, "scale", Vector2.ONE, 0.3)

func _clear_gift() -> void:
	_gift_banner.text = ""
	_gift_clear = null

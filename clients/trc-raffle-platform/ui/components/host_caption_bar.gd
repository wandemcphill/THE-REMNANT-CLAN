class_name HostCaptionBar
extends PanelContainer
## Broadcast lower-third caption / subtitle callout for Nigerian TV Host voiceovers.
## Listens to AudioController.host_voice_started / host_voice_finished and fades smoothly.

var _speaker_lbl: Label = null
var _caption_lbl: Label = null
var _hide_timer: float = 0.0
var _active: bool = false


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false
	_apply_style()
	_build_ui()

	if not AudioController.host_voice_started.is_connected(_on_voice_started):
		AudioController.host_voice_started.connect(_on_voice_started)
	if not AudioController.host_voice_finished.is_connected(_on_voice_finished):
		AudioController.host_voice_finished.connect(_on_voice_finished)


func _exit_tree() -> void:
	if AudioController.host_voice_started.is_connected(_on_voice_started):
		AudioController.host_voice_started.disconnect(_on_voice_started)
	if AudioController.host_voice_finished.is_connected(_on_voice_finished):
		AudioController.host_voice_finished.disconnect(_on_voice_finished)


func _apply_style() -> void:
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.025, 0.055, 0.125, 0.92)
	sb.border_color = TRCTheme.COL_GOLD
	sb.set_border_width_all(1)
	sb.border_width_left = 4
	sb.set_corner_radius_all(8)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	add_theme_stylebox_override("panel", sb)


func _build_ui() -> void:
	var is_touch: bool = DisplayServer.is_touchscreen_available()
	var row := HBoxContainer.new()
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_theme_constant_override("separation", 10)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	add_child(row)

	var badge := TRCUIFactory.make_badge("HOST TUNDE  •  ON AIR", TRCTheme.COL_GOLD)
	badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	badge.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(badge)

	_caption_lbl = Label.new()
	_caption_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_caption_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_caption_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_caption_lbl.add_theme_font_override("font", TRCTheme.get_regular_font())
	_caption_lbl.add_theme_font_size_override("font_size", 14 if is_touch else 12)
	_caption_lbl.add_theme_color_override("font_color", TRCTheme.COL_WHITE)
	row.add_child(_caption_lbl)


func show_caption(text: String, duration_sec: float = 5.5) -> void:
	if _caption_lbl == null or text.strip_edges().is_empty():
		return
	_caption_lbl.text = "\"%s\"" % text.strip_edges()
	_hide_timer = maxf(2.5, duration_sec + 0.6)
	_active = true
	visible = true
	modulate.a = 1.0


func _process(delta: float) -> void:
	if not _active:
		return
	_hide_timer -= delta
	if _hide_timer <= 0.0:
		_active = false
		visible = false
	elif _hide_timer < 0.45 and not AppConfig.reduced_motion:
		modulate.a = clampf(_hide_timer / 0.45, 0.0, 1.0)


func _on_voice_started(_cue_id: String, caption_text: String, duration_sec: float) -> void:
	show_caption(caption_text, duration_sec)


func _on_voice_finished(_cue_id: String) -> void:
	if _active:
		_hide_timer = minf(_hide_timer, 1.2)

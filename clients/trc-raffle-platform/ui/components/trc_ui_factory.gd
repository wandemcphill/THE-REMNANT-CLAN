class_name TRCUIFactory
extends RefCounted
## Reusable UI component factory for TRC screens (cards, badges, headers, primary/gold buttons, tables).


static func make_heading(text: String, size: int = 24, colour: Color = TRCTheme.COL_WHITE, wrap: bool = false) -> Label:
	var lbl := Label.new()
	lbl.text = text
	lbl.add_theme_font_override("font", TRCTheme.get_bold_font())
	lbl.add_theme_font_size_override("font_size", int(round(float(size) * AppConfig.text_scale_multiplier)))
	lbl.add_theme_color_override("font_color", colour)
	if wrap:
		lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return lbl


static func make_body(text: String, size: int = 14, colour: Color = TRCTheme.COL_MUTED, wrap: bool = true) -> Label:
	var lbl := Label.new()
	lbl.text = text
	lbl.add_theme_font_override("font", TRCTheme.get_regular_font())
	lbl.add_theme_font_size_override("font_size", int(round(float(size) * AppConfig.text_scale_multiplier)))
	lbl.add_theme_color_override("font_color", colour)
	if wrap:
		lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return lbl


static func make_mono(text: String, size: int = 15, colour: Color = TRCTheme.COL_GOLD_LIGHT, wrap: bool = false) -> Label:
	var lbl := Label.new()
	lbl.text = text
	lbl.add_theme_font_override("font", TRCTheme.get_mono_font())
	lbl.add_theme_font_size_override("font_size", int(round(float(size) * AppConfig.text_scale_multiplier)))
	lbl.add_theme_color_override("font_color", colour)
	if wrap:
		lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return lbl


static func make_badge(text: String, accent: Color) -> PanelContainer:
	var p := PanelContainer.new()
	var bg := Color(accent.r, accent.g, accent.b, 0.16)
	p.add_theme_stylebox_override("panel", TRCTheme.make_stylebox(bg, accent, 1, 4, 8, 3))
	var lbl := Label.new()
	lbl.text = text
	lbl.add_theme_font_override("font", TRCTheme.get_bold_font())
	lbl.add_theme_font_size_override("font_size", 12)
	lbl.add_theme_color_override("font_color", accent)
	p.add_child(lbl)
	return p


static func make_panel(bg: Color = TRCTheme.COL_BG_PANEL, border: Color = TRCTheme.COL_BORDER, pad_x: int = 16, pad_y: int = 14) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", TRCTheme.make_stylebox(bg, border, 1, 8, pad_x, pad_y))
	return p


static func make_primary_button(text: String, callback: Callable) -> Button:
	var btn := Button.new()
	btn.text = text
	btn.focus_mode = Control.FOCUS_NONE
	var is_touch: bool = DisplayServer.is_touchscreen_available()
	btn.custom_minimum_size = Vector2(120, 52 if is_touch else 38)
	var sb_n := TRCTheme.make_stylebox(TRCTheme.COL_GOLD, TRCTheme.COL_GOLD_LIGHT, 1, 6, 16, 9)
	var sb_h := TRCTheme.make_stylebox(TRCTheme.COL_GOLD_LIGHT, TRCTheme.COL_WHITE, 1, 6, 16, 9)
	var sb_p := TRCTheme.make_stylebox(Color("#B5922A"), TRCTheme.COL_GOLD_LIGHT, 1, 6, 16, 9)
	btn.add_theme_stylebox_override("normal", sb_n)
	btn.add_theme_stylebox_override("hover", sb_h)
	btn.add_theme_stylebox_override("pressed", sb_p)
	btn.add_theme_color_override("font_color", TRCTheme.COL_BG_DEEP)
	btn.add_theme_color_override("font_hover_color", TRCTheme.COL_BG_DEEP)
	btn.add_theme_color_override("font_pressed_color", TRCTheme.COL_BG_DEEP)
	btn.pressed.connect(func() -> void:
		AudioController.play_sfx("ui_click")
		if callback.is_valid():
			callback.call()
	)
	return btn


static func make_secondary_button(text: String, callback: Callable) -> Button:
	var btn := Button.new()
	btn.text = text
	btn.focus_mode = Control.FOCUS_NONE
	var is_touch: bool = DisplayServer.is_touchscreen_available()
	btn.custom_minimum_size = Vector2(96, 48 if is_touch else 36)
	btn.pressed.connect(func() -> void:
		AudioController.play_sfx("ui_click")
		if callback.is_valid():
			callback.call()
	)
	return btn


static func make_scroll_page() -> Array:
	var scroll := ScrollContainer.new()
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var margin := MarginContainer.new()
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_theme_constant_override("margin_left", 18)
	margin.add_theme_constant_override("margin_right", 18)
	margin.add_theme_constant_override("margin_top", 14)
	margin.add_theme_constant_override("margin_bottom", 24)
	scroll.add_child(margin)
	var vbox := VBoxContainer.new()
	vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vbox.add_theme_constant_override("separation", 14)
	margin.add_child(vbox)
	return [scroll, vbox]


static func make_stat_tile(title: String, value: String, value_colour: Color = TRCTheme.COL_WHITE) -> PanelContainer:
	var p := make_panel(TRCTheme.COL_BG_ELEVATED, TRCTheme.COL_BORDER, 14, 10)
	p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 4)
	p.add_child(vb)
	vb.add_child(make_body(title, 12, TRCTheme.COL_MUTED))
	vb.add_child(make_mono(value, 18, value_colour))
	return p

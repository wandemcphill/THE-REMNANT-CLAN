class_name UIThemeHelper
extends RefCounted
## Shared modern minimalist UI theme builder for TRC Ludo 3D.
## Pairs NotoSans-Bold (display/headers) with VarelaRound-Regular (body copy)
## and chains symbol/emoji fallbacks for clean web rendering.

const BG_DARK := Color(0.08, 0.09, 0.12, 0.96)
const PANEL_BG := Color(0.13, 0.15, 0.19, 0.96)
const PANEL_LIGHT := Color(0.18, 0.21, 0.27, 0.96)
const BORDER_SUBTLE := Color(0.28, 0.32, 0.40, 0.85)
const ACCENT_GOLD := Color(0.92, 0.72, 0.22, 1.0)
const ACCENT_EMERALD := Color(0.15, 0.70, 0.40, 1.0)
const TEXT_PRIMARY := Color(0.96, 0.97, 0.98, 1.0)
const TEXT_MUTED := Color(0.72, 0.76, 0.82, 1.0)

static var _cached_bold: FontVariation = null
static var _cached_regular: FontVariation = null


static func get_bold_font() -> Font:
	if _cached_bold == null:
		_cached_bold = _make_font("res://assets/fonts/NotoSans-Bold.ttf")
	return _cached_bold


static func get_regular_font() -> Font:
	if _cached_regular == null:
		if ResourceLoader.exists("res://assets/fonts/VarelaRound-Regular.ttf"):
			_cached_regular = _make_font("res://assets/fonts/VarelaRound-Regular.ttf")
		else:
			_cached_regular = _make_font("res://assets/fonts/NotoSans-Bold.ttf")
	return _cached_regular


static func _make_font(ttf_path: String) -> FontVariation:
	var fv := FontVariation.new()
	fv.base_font = load(ttf_path)
	var fbs: Array[Font] = []
	if ResourceLoader.exists("res://assets/fonts/NotoSansSymbols2-Regular.ttf"):
		fbs.append(load("res://assets/fonts/NotoSansSymbols2-Regular.ttf"))
	if ResourceLoader.exists("res://assets/fonts/NotoEmoji-Regular.ttf"):
		fbs.append(load("res://assets/fonts/NotoEmoji-Regular.ttf"))
	fv.fallbacks = fbs
	return fv


static func is_touch_device() -> bool:
	return DisplayServer.is_touchscreen_available() or OS.has_feature("web_android") or OS.has_feature("web_ios")


static func make_panel_style(bg: Color = PANEL_BG, border: Color = BORDER_SUBTLE, radius: int = 12, pad_x: int = 16, pad_y: int = 12, border_w: int = 1) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = pad_x
	sb.content_margin_right = pad_x
	sb.content_margin_top = pad_y
	sb.content_margin_bottom = pad_y
	return sb


static func make_button_style(bg: Color, border: Color, radius: int = 10, pad_x: int = 16, pad_y: int = 10) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = pad_x
	sb.content_margin_right = pad_x
	sb.content_margin_top = pad_y
	sb.content_margin_bottom = pad_y
	return sb


static func build_app_theme() -> Theme:
	var theme := Theme.new()
	var touch: bool = is_touch_device()
	var body_size: int = 20 if touch else 15
	var btn_size: int = 20 if touch else 15

	theme.default_font = get_regular_font()
	theme.default_font_size = body_size

	theme.set_font("font", "Label", get_regular_font())
	theme.set_font_size("font_size", "Label", body_size)
	theme.set_color("font_color", "Label", TEXT_PRIMARY)

	theme.set_font("font", "Button", get_bold_font())
	theme.set_font_size("font_size", "Button", btn_size)
	theme.set_color("font_color", "Button", TEXT_PRIMARY)
	theme.set_color("font_hover_color", "Button", Color.WHITE)
	theme.set_color("font_pressed_color", "Button", Color.WHITE)
	theme.set_color("font_disabled_color", "Button", Color(0.55, 0.58, 0.65, 0.7))

	theme.set_stylebox("normal", "Button", make_button_style(PANEL_LIGHT, BORDER_SUBTLE))
	theme.set_stylebox("hover", "Button", make_button_style(Color(0.24, 0.28, 0.36), ACCENT_GOLD))
	theme.set_stylebox("pressed", "Button", make_button_style(Color(0.14, 0.17, 0.22), ACCENT_GOLD))
	theme.set_stylebox("disabled", "Button", make_button_style(Color(0.11, 0.12, 0.15, 0.7), Color(0.2, 0.22, 0.26, 0.5)))

	theme.set_stylebox("panel", "PanelContainer", make_panel_style(PANEL_BG, BORDER_SUBTLE))

	theme.set_stylebox("normal", "LineEdit", make_panel_style(Color(0.10, 0.11, 0.15), BORDER_SUBTLE, 8, 12, 8, 1))
	theme.set_stylebox("focus", "LineEdit", make_panel_style(Color(0.12, 0.14, 0.19), ACCENT_GOLD, 8, 12, 8, 2))
	theme.set_color("font_color", "LineEdit", TEXT_PRIMARY)
	theme.set_color("font_placeholder_color", "LineEdit", TEXT_MUTED)

	return theme


static func style_primary_button(btn: Button, accent: Color = ACCENT_EMERALD) -> void:
	btn.add_theme_stylebox_override("normal", make_button_style(accent, accent.lightened(0.25), 10, 18, 11))
	btn.add_theme_stylebox_override("hover", make_button_style(accent.lightened(0.12), Color.WHITE, 10, 18, 11))
	btn.add_theme_stylebox_override("pressed", make_button_style(accent.darkened(0.15), Color.WHITE, 10, 18, 11))
	btn.add_theme_color_override("font_color", Color.WHITE)


static func style_tab_button(btn: Button, active: bool) -> void:
	if active:
		btn.add_theme_stylebox_override("normal", make_button_style(Color(0.20, 0.24, 0.32), ACCENT_GOLD, 10, 14, 10))
		btn.add_theme_color_override("font_color", ACCENT_GOLD)
	else:
		btn.add_theme_stylebox_override("normal", make_button_style(Color(0.11, 0.13, 0.17), Color(0.22, 0.25, 0.32), 10, 14, 10))
		btn.add_theme_color_override("font_color", TEXT_MUTED)

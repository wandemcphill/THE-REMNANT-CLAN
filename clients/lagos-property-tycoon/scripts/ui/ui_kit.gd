class_name UiKit
extends RefCounted
## Tiny UI construction kit: consistent dark/gold styling and touch-friendly sizing.

const PANEL_BG := Color(0.063, 0.075, 0.118, 0.92)
const PANEL_BORDER := Color(1, 1, 1, 0.09)
const GOLD := Color(0.961, 0.773, 0.259)
const TEXT := Color(0.93, 0.94, 0.97)
const MUTED := Color(0.62, 0.66, 0.75)
const GOOD := Color(0.36, 0.85, 0.55)
const BAD := Color(1.0, 0.36, 0.40)
const MIN_TOUCH := 44.0

static func style(bg: Color = PANEL_BG, radius: int = 10, border: Color = PANEL_BORDER, pad: int = 10) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.set_corner_radius_all(radius)
	sb.set_border_width_all(1)
	sb.border_color = border
	sb.content_margin_left = pad
	sb.content_margin_right = pad
	sb.content_margin_top = pad
	sb.content_margin_bottom = pad
	return sb

static func make_theme() -> Theme:
	var t := Theme.new()
	t.default_font_size = 16
	t.set_color("font_color", "Label", TEXT)
	t.set_stylebox("normal", "Button", style(Color(0.13, 0.16, 0.25, 0.95), 8, PANEL_BORDER, 12))
	t.set_stylebox("hover", "Button", style(Color(0.19, 0.23, 0.36, 1.0), 8, GOLD, 12))
	t.set_stylebox("pressed", "Button", style(Color(0.26, 0.20, 0.08, 1.0), 8, GOLD, 12))
	t.set_stylebox("disabled", "Button", style(Color(0.09, 0.10, 0.14, 0.7), 8, PANEL_BORDER, 12))
	t.set_stylebox("focus", "Button", style(Color(0, 0, 0, 0), 8, GOLD, 12))
	t.set_color("font_color", "Button", TEXT)
	t.set_color("font_hover_color", "Button", GOLD)
	t.set_color("font_disabled_color", "Button", Color(0.45, 0.48, 0.56))
	t.set_stylebox("panel", "PanelContainer", style())
	return t

static func label(text: String, size: int = 16, color: Color = TEXT) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l

static func button(text: String, tooltip: String = "") -> Button:
	var b := Button.new()
	b.text = text
	b.tooltip_text = tooltip
	b.custom_minimum_size = Vector2(0, MIN_TOUCH)
	b.focus_mode = Control.FOCUS_ALL
	return b

static func panel(bg: Color = PANEL_BG, pad: int = 10) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", style(bg, 10, PANEL_BORDER, pad))
	return p

static func vbox(sep: int = 6) -> VBoxContainer:
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", sep)
	return v

static func hbox(sep: int = 8) -> HBoxContainer:
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", sep)
	return h

static func clear_children(node: Node) -> void:
	for c in node.get_children():
		node.remove_child(c)
		c.queue_free()

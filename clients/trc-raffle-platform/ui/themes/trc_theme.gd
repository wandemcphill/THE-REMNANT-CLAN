class_name TRCTheme
extends RefCounted
## Builds the shared TRC Broadcast UI Theme (Deep Navy, Obsidian, Crisp White, Refined Champagne Gold).
## Handles desktop vs mobile touch target scaling and FontVariation symbol/emoji fallbacks.

const COL_BG_DEEP := Color("#070D1B")
const COL_BG_PANEL := Color("#0C1730")
const COL_BG_ELEVATED := Color("#132346")
const COL_BG_GLASS := Color(0.04, 0.08, 0.17, 0.84)
const COL_BORDER := Color("#233966")
const COL_GOLD := Color("#D4AF37")
const COL_GOLD_LIGHT := Color("#F2D272")
const COL_WHITE := Color("#F4F7FC")
const COL_MUTED := Color("#9FB0CE")
const COL_EMERALD := Color("#24C17E")
const COL_AMBER := Color("#E8A838")
const COL_CRIMSON := Color("#E04F5F")
const COL_CYAN := Color("#38BDF8")

static var _cached_theme: Theme = null
static var _font_bold: FontVariation = null
static var _font_regular: FontVariation = null
static var _font_mono: FontVariation = null


static func get_theme() -> Theme:
	if _cached_theme != null:
		return _cached_theme
	_ensure_fonts()
	var t := Theme.new()
	var is_touch: bool = DisplayServer.is_touchscreen_available()
	var base_size: int = 18 if is_touch else 15
	t.default_font = _font_regular
	t.default_font_size = base_size

	# Panels
	var panel_sb := make_stylebox(COL_BG_PANEL, COL_BORDER, 1, 8, 14, 12)
	t.set_stylebox("panel", "PanelContainer", panel_sb)

	# Buttons
	var btn_normal := make_stylebox(COL_BG_ELEVATED, COL_BORDER, 1, 6, 14, 9)
	var btn_hover := make_stylebox(Color("#1A305E"), COL_GOLD, 1, 6, 14, 9)
	var btn_pressed := make_stylebox(Color("#0E1D3C"), COL_GOLD_LIGHT, 2, 6, 14, 9)
	var btn_disabled := make_stylebox(Color("#0A1224"), Color("#1A2742"), 1, 6, 14, 9)
	t.set_stylebox("normal", "Button", btn_normal)
	t.set_stylebox("hover", "Button", btn_hover)
	t.set_stylebox("pressed", "Button", btn_pressed)
	t.set_stylebox("focus", "Button", btn_hover)
	t.set_stylebox("disabled", "Button", btn_disabled)
	t.set_color("font_color", "Button", COL_WHITE)
	t.set_color("font_hover_color", "Button", COL_GOLD_LIGHT)
	t.set_color("font_pressed_color", "Button", COL_GOLD_LIGHT)
	t.set_color("font_disabled_color", "Button", Color("#5B6B8A"))
	t.set_font("font", "Button", _font_bold)
	t.set_font_size("font_size", "Button", 17 if is_touch else 14)

	# Labels
	t.set_color("font_color", "Label", COL_WHITE)
	t.set_font("font", "Label", _font_regular)

	# LineEdit
	var le_normal := make_stylebox(Color("#081022"), COL_BORDER, 1, 6, 10, 8)
	var le_focus := make_stylebox(Color("#0B1630"), COL_GOLD, 1, 6, 10, 8)
	t.set_stylebox("normal", "LineEdit", le_normal)
	t.set_stylebox("focus", "LineEdit", le_focus)
	t.set_color("font_color", "LineEdit", COL_WHITE)
	t.set_color("font_placeholder_color", "LineEdit", COL_MUTED)

	# ProgressBar
	var pb_bg := make_stylebox(Color("#081022"), COL_BORDER, 1, 4, 2, 2)
	var pb_fill := make_stylebox(COL_GOLD, COL_GOLD, 0, 4, 2, 2)
	t.set_stylebox("background", "ProgressBar", pb_bg)
	t.set_stylebox("fill", "ProgressBar", pb_fill)

	_cached_theme = t
	return _cached_theme


static func get_bold_font() -> Font:
	_ensure_fonts()
	return _font_bold


static func get_regular_font() -> Font:
	_ensure_fonts()
	return _font_regular


static func get_mono_font() -> Font:
	_ensure_fonts()
	return _font_mono


static func _ensure_fonts() -> void:
	if _font_bold != null:
		return
	_font_bold = _make_font("res://assets/fonts/ChakraPetch-Bold.ttf")
	_font_regular = _make_font("res://assets/fonts/ChakraPetch-Regular.ttf")
	_font_mono = _make_font("res://assets/fonts/SpaceMono-Bold.ttf")


static func _make_font(ttf_path: String) -> FontVariation:
	var fv := FontVariation.new()
	if ResourceLoader.exists(ttf_path):
		fv.base_font = load(ttf_path)
	var fbs: Array[Font] = []
	if ResourceLoader.exists("res://assets/fonts/NotoSansSymbols2-Regular.ttf"):
		fbs.append(load("res://assets/fonts/NotoSansSymbols2-Regular.ttf"))
	if ResourceLoader.exists("res://assets/fonts/NotoEmoji-Regular.ttf"):
		fbs.append(load("res://assets/fonts/NotoEmoji-Regular.ttf"))
	fv.fallbacks = fbs
	return fv


static func make_stylebox(bg: Color, border: Color, border_w: int = 1, radius: int = 8, pad_x: int = 12, pad_y: int = 10) -> StyleBoxFlat:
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


static func status_colour(status: String) -> Color:
	match status.to_upper():
		"OPEN", "VERIFIED", "SETTLED", "PRIZE_CREDITED", "ACTIVE", "CONFIRMED_MOCK_ENTRY":
			return COL_EMERALD
		"CLOSING_SOON", "AWAITING_VERIFICATION", "VERIFICATION_PENDING", "SETTLEMENT_PENDING", "PENDING_SETTLEMENT", "PENDING_SNAPSHOT", "UPCOMING":
			return COL_AMBER
		"BROADCASTING":
			return COL_CYAN
		"CLOSED", "FAILED":
			return COL_CRIMSON
		_:
			return COL_MUTED

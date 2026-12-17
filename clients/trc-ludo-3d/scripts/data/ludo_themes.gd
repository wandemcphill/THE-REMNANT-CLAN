class_name LudoThemes
extends RefCounted
## Visual theme definitions for TRC Ludo 3D.
## Changing themes alters board surfaces, trim, lighting tint, token finishes,
## and dice skins without ever changing game rules or board layout.

const THEMES: Array[Dictionary] = [
	{
		"id": "classic",
		"name": "Classic",
		"subtitle": "Clean modern minimalist ivory & slate",
		"tier": "Starter",
		"free": true,
		"table_color": Color(0.14, 0.16, 0.20),
		"frame_color": Color(0.22, 0.24, 0.28),
		"frame_metallic": 0.08,
		"frame_roughness": 0.45,
		"board_base_color": Color(0.95, 0.94, 0.91),
		"tile_color": Color(0.98, 0.97, 0.95),
		"tile_alt_color": Color(0.92, 0.91, 0.88),
		"board_roughness": 0.42,
		"red": Color(0.86, 0.19, 0.21),
		"green": Color(0.14, 0.64, 0.34),
		"yellow": Color(0.93, 0.72, 0.12),
		"blue": Color(0.16, 0.45, 0.85),
		"token_metallic": 0.12,
		"token_roughness": 0.24,
		"dice_body": Color(0.98, 0.97, 0.94),
		"dice_pip": Color(0.12, 0.12, 0.14),
		"accent_gold": Color(0.84, 0.68, 0.26),
	},
	{
		"id": "wooden",
		"name": "Wooden",
		"subtitle": "Warm walnut table & lacquered maple board",
		"tier": "Starter",
		"free": true,
		"table_color": Color(0.20, 0.13, 0.09),
		"frame_color": Color(0.32, 0.19, 0.11),
		"frame_metallic": 0.04,
		"frame_roughness": 0.52,
		"board_base_color": Color(0.85, 0.74, 0.56),
		"tile_color": Color(0.91, 0.82, 0.66),
		"tile_alt_color": Color(0.84, 0.73, 0.55),
		"board_roughness": 0.55,
		"red": Color(0.76, 0.18, 0.16),
		"green": Color(0.18, 0.52, 0.26),
		"yellow": Color(0.88, 0.65, 0.14),
		"blue": Color(0.17, 0.38, 0.68),
		"token_metallic": 0.05,
		"token_roughness": 0.30,
		"dice_body": Color(0.86, 0.72, 0.50),
		"dice_pip": Color(0.18, 0.10, 0.06),
		"accent_gold": Color(0.78, 0.56, 0.22),
	},
	{
		"id": "marble",
		"name": "Marble",
		"subtitle": "Polished Carrara stone & obsidian slate",
		"tier": "Premium",
		"free": false,
		"table_color": Color(0.11, 0.12, 0.14),
		"frame_color": Color(0.18, 0.19, 0.22),
		"frame_metallic": 0.25,
		"frame_roughness": 0.25,
		"board_base_color": Color(0.92, 0.93, 0.95),
		"tile_color": Color(0.96, 0.97, 0.99),
		"tile_alt_color": Color(0.86, 0.88, 0.91),
		"board_roughness": 0.18,
		"red": Color(0.80, 0.17, 0.24),
		"green": Color(0.12, 0.58, 0.42),
		"yellow": Color(0.89, 0.69, 0.18),
		"blue": Color(0.18, 0.42, 0.79),
		"token_metallic": 0.18,
		"token_roughness": 0.16,
		"dice_body": Color(0.94, 0.95, 0.97),
		"dice_pip": Color(0.15, 0.17, 0.22),
		"accent_gold": Color(0.76, 0.78, 0.82),
	},
	{
		"id": "african_heritage",
		"name": "African Heritage",
		"subtitle": "Rich mahogany, terracotta & kente gold trim",
		"tier": "Starter",
		"free": true,
		"table_color": Color(0.18, 0.11, 0.08),
		"frame_color": Color(0.45, 0.22, 0.10),
		"frame_metallic": 0.15,
		"frame_roughness": 0.46,
		"board_base_color": Color(0.92, 0.84, 0.68),
		"tile_color": Color(0.95, 0.88, 0.74),
		"tile_alt_color": Color(0.87, 0.76, 0.56),
		"board_roughness": 0.48,
		"red": Color(0.82, 0.18, 0.14),
		"green": Color(0.08, 0.54, 0.28),
		"yellow": Color(0.95, 0.70, 0.08),
		"blue": Color(0.12, 0.36, 0.72),
		"token_metallic": 0.16,
		"token_roughness": 0.26,
		"dice_body": Color(0.95, 0.87, 0.70),
		"dice_pip": Color(0.22, 0.10, 0.06),
		"accent_gold": Color(0.92, 0.68, 0.14),
	},
	{
		"id": "royal_gold",
		"name": "Royal Gold",
		"subtitle": "Deep obsidian surface with brushed gold trim",
		"tier": "Premium",
		"free": false,
		"table_color": Color(0.08, 0.08, 0.10),
		"frame_color": Color(0.82, 0.65, 0.22),
		"frame_metallic": 0.78,
		"frame_roughness": 0.24,
		"board_base_color": Color(0.15, 0.15, 0.18),
		"tile_color": Color(0.21, 0.21, 0.25),
		"tile_alt_color": Color(0.16, 0.16, 0.20),
		"board_roughness": 0.30,
		"red": Color(0.88, 0.18, 0.22),
		"green": Color(0.14, 0.68, 0.38),
		"yellow": Color(0.96, 0.76, 0.16),
		"blue": Color(0.20, 0.50, 0.92),
		"token_metallic": 0.48,
		"token_roughness": 0.20,
		"dice_body": Color(0.14, 0.14, 0.17),
		"dice_pip": Color(0.95, 0.78, 0.28),
		"accent_gold": Color(0.95, 0.78, 0.26),
	},
	{
		"id": "neon",
		"name": "Neon",
		"subtitle": "Midnight carbon board with luminous accents",
		"tier": "Premium",
		"free": false,
		"table_color": Color(0.06, 0.07, 0.12),
		"frame_color": Color(0.12, 0.14, 0.22),
		"frame_metallic": 0.35,
		"frame_roughness": 0.28,
		"board_base_color": Color(0.10, 0.11, 0.17),
		"tile_color": Color(0.15, 0.17, 0.25),
		"tile_alt_color": Color(0.12, 0.14, 0.21),
		"board_roughness": 0.32,
		"red": Color(1.0, 0.20, 0.38),
		"green": Color(0.10, 0.88, 0.52),
		"yellow": Color(1.0, 0.84, 0.14),
		"blue": Color(0.18, 0.64, 1.0),
		"token_metallic": 0.28,
		"token_roughness": 0.18,
		"dice_body": Color(0.12, 0.14, 0.22),
		"dice_pip": Color(0.32, 0.96, 0.86),
		"accent_gold": Color(0.28, 0.92, 0.88),
	},
	{
		"id": "luxury",
		"name": "Luxury",
		"subtitle": "Emerald baize table, pearl inlay & rose gold",
		"tier": "Premium",
		"free": false,
		"table_color": Color(0.07, 0.22, 0.17),
		"frame_color": Color(0.76, 0.52, 0.46),
		"frame_metallic": 0.68,
		"frame_roughness": 0.22,
		"board_base_color": Color(0.96, 0.94, 0.92),
		"tile_color": Color(0.98, 0.96, 0.95),
		"tile_alt_color": Color(0.92, 0.88, 0.86),
		"board_roughness": 0.20,
		"red": Color(0.82, 0.15, 0.28),
		"green": Color(0.08, 0.56, 0.38),
		"yellow": Color(0.92, 0.72, 0.20),
		"blue": Color(0.16, 0.42, 0.78),
		"token_metallic": 0.36,
		"token_roughness": 0.16,
		"dice_body": Color(0.97, 0.94, 0.92),
		"dice_pip": Color(0.72, 0.46, 0.40),
		"accent_gold": Color(0.84, 0.60, 0.52),
	},
	{
		"id": "seasonal",
		"name": "Seasonal",
		"subtitle": "Festive cedar wood, warm crimson & gilded gold",
		"tier": "Premium",
		"free": false,
		"table_color": Color(0.16, 0.10, 0.12),
		"frame_color": Color(0.46, 0.14, 0.16),
		"frame_metallic": 0.22,
		"frame_roughness": 0.38,
		"board_base_color": Color(0.95, 0.91, 0.84),
		"tile_color": Color(0.98, 0.95, 0.90),
		"tile_alt_color": Color(0.91, 0.86, 0.78),
		"board_roughness": 0.38,
		"red": Color(0.84, 0.14, 0.18),
		"green": Color(0.12, 0.52, 0.30),
		"yellow": Color(0.94, 0.70, 0.14),
		"blue": Color(0.16, 0.40, 0.74),
		"token_metallic": 0.25,
		"token_roughness": 0.22,
		"dice_body": Color(0.96, 0.92, 0.84),
		"dice_pip": Color(0.62, 0.14, 0.16),
		"accent_gold": Color(0.90, 0.72, 0.24),
	},
]


static func get_theme(theme_id: String) -> Dictionary:
	for t in THEMES:
		if t["id"] == theme_id:
			return t
	return THEMES[0]


static func get_player_color(theme: Dictionary, color: int) -> Color:
	match color:
		LudoTypes.PlayerColor.RED:
			return theme["red"]
		LudoTypes.PlayerColor.GREEN:
			return theme["green"]
		LudoTypes.PlayerColor.YELLOW:
			return theme["yellow"]
		LudoTypes.PlayerColor.BLUE:
			return theme["blue"]
		_:
			return Color.WHITE

## Resolves a theme id to a visual theme. Catalogue ids use the hand-tuned looks above; an id the client does
## not know (a theme an admin created) is built from the palette the server sent for it.
static func resolve(theme_id: String, server_palettes: Dictionary = {}) -> Dictionary:
	for t in THEMES:
		if t["id"] == theme_id:
			return t
	if server_palettes.has(theme_id) and typeof(server_palettes[theme_id]) == TYPE_DICTIONARY:
		return from_palette(server_palettes[theme_id])
	return THEMES[0]


static func from_palette(p: Dictionary) -> Dictionary:
	var base: Dictionary = THEMES[0].duplicate()
	base["id"] = "custom"
	if p.has("board") and _is_hex(str(p["board"])):
		var b := Color.html(str(p["board"]))
		base["board_base_color"] = b
		base["tile_color"] = b.lightened(0.04)
		base["tile_alt_color"] = b.darkened(0.05)
		base["dice_body"] = b.lightened(0.05)
	if p.has("frame") and _is_hex(str(p["frame"])):
		var f := Color.html(str(p["frame"]))
		base["frame_color"] = f
		base["table_color"] = f.darkened(0.7)
	for key in ["red", "green", "yellow", "blue"]:
		if p.has(key) and _is_hex(str(p[key])):
			base[key] = Color.html(str(p[key]))
	return base


static func _is_hex(s: String) -> bool:
	var re := RegEx.new()
	re.compile("^#[0-9a-fA-F]{6}$")
	return re.search(s) != null

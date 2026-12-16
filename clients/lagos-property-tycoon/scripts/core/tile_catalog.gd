class_name TileCatalog
extends RefCounted
## Static board/property catalogue loaded once from res://data. Used for labelling and geometry only;
## prices, rents and rules live on the server.

const BOARD_PATH := "res://data/board/board_config.json"
const PROPERTY_PATH := "res://data/properties/property_catalogue.json"

const DISTRICT_COLORS := {
	"badagry": Color(0.36, 0.55, 0.45),
	"epe": Color(0.30, 0.58, 0.55),
	"apapa": Color(0.55, 0.50, 0.38),
	"surulere": Color(0.62, 0.42, 0.35),
	"yaba": Color(0.42, 0.45, 0.68),
	"ikeja": Color(0.50, 0.40, 0.62),
	"lagos_island": Color(0.72, 0.55, 0.25),
	"ajah": Color(0.35, 0.62, 0.38),
	"lekki": Color(0.28, 0.58, 0.70),
	"ikoyi": Color(0.62, 0.34, 0.50),
	"victoria_island": Color(0.20, 0.48, 0.74),
	"eko_atlantic": Color(0.82, 0.70, 0.30),
}

const TYPE_COLORS := {
	"START": Color(0.96, 0.77, 0.26),
	"PRISON_KIRIKIRI": Color(0.45, 0.30, 0.30),
	"PRISON_IKOYI": Color(0.38, 0.38, 0.50),
	"POLICE_CHECKPOINT": Color(0.15, 0.30, 0.65),
	"AGBERO_CHECKPOINT": Color(0.80, 0.55, 0.12),
	"THEATRICAL_EVENT": Color(0.50, 0.25, 0.62),
	"SEASONAL_EVENT": Color(0.15, 0.55, 0.52),
	"TRAFFIC_GRIDLOCK": Color(0.80, 0.30, 0.15),
}

static var _loaded: bool = false
static var _tiles: Array = []
static var _property_tile: Dictionary = {}
static var _property_meta: Dictionary = {}

static func ensure_loaded() -> void:
	if _loaded:
		return
	_loaded = true
	var board: Variant = _read_json(BOARD_PATH)
	if typeof(board) == TYPE_DICTIONARY:
		_tiles = (board as Dictionary).get("tiles", [])
		for t in _tiles:
			var pid := str((t as Dictionary).get("property_id", ""))
			if pid != "":
				_property_tile[pid] = int((t as Dictionary).get("index", 0))
	var props: Variant = _read_json(PROPERTY_PATH)
	if typeof(props) == TYPE_DICTIONARY:
		for p in (props as Dictionary).get("properties", []):
			_property_meta[str((p as Dictionary).get("property_id", (p as Dictionary).get("id", "")))] = p

static func _read_json(path: String) -> Variant:
	if not FileAccess.file_exists(path):
		push_warning("Missing catalogue: %s" % path)
		return null
	return JSON.parse_string(FileAccess.get_file_as_string(path))

static func tiles() -> Array:
	ensure_loaded()
	return _tiles

static func tile_count() -> int:
	ensure_loaded()
	return maxi(1, _tiles.size())

static func tile(index: int) -> Dictionary:
	ensure_loaded()
	if _tiles.is_empty():
		return {}
	return _tiles[posmod(index, _tiles.size())]

static func tile_for_property(property_id: String) -> int:
	ensure_loaded()
	return int(_property_tile.get(property_id, -1))

static func property_name(property_id: String) -> String:
	ensure_loaded()
	var meta: Variant = _property_meta.get(property_id, null)
	if typeof(meta) == TYPE_DICTIONARY:
		return str((meta as Dictionary).get("name", property_id))
	var idx := tile_for_property(property_id)
	return str(tile(idx).get("name", property_id)) if idx >= 0 else property_id

static func district_color(district_id: String) -> Color:
	return DISTRICT_COLORS.get(district_id, Color(0.4, 0.45, 0.55))

## Display-only (the server charges the real price).
static func property_price(property_id: String) -> int:
	ensure_loaded()
	var meta: Variant = _property_meta.get(property_id, null)
	return int((meta as Dictionary).get("purchase_value", 0)) if typeof(meta) == TYPE_DICTIONARY else 0

static func property_for_tile(index: int) -> String:
	return str(tile(index).get("property_id", ""))

const LEVEL_NAMES := ["Empty plot", "Bungalow", "Duplex", "Office tower", "Landmark tower"]
const UTILITIES := {
	"util_solar_inverter": "Solar + inverter",
	"util_backup_generator": "Backup generator",
	"util_borehole_tank": "Borehole + tank",
	"util_waste_drainage": "Waste & drainage",
	"util_estate_security": "Estate security",
}

static func tile_color(t: Dictionary) -> Color:
	var type := str(t.get("type", ""))
	if TYPE_COLORS.has(type):
		return TYPE_COLORS[type]
	return district_color(str(t.get("district_id", "")))

class_name SnapshotModel
extends RefCounted
## Read-only helpers over the authoritative snapshot (schema trc.property-tycoon.snapshot/1).
## Nothing here computes balances, rent, dice or outcomes: those only ever come from the server.

const SCHEMA := "trc.property-tycoon.snapshot/1"

## Returns "" when the snapshot is usable, otherwise a short reason.
static func validate(snapshot: Variant) -> String:
	if typeof(snapshot) != TYPE_DICTIONARY:
		return "not_object"
	var s: Dictionary = snapshot
	if str(s.get("schema", "")) != SCHEMA:
		return "schema_mismatch"
	if str(s.get("matchId", "")) == "":
		return "missing_match_id"
	if not s.has("snapshotVersion"):
		return "missing_version"
	if typeof(s.get("players")) != TYPE_ARRAY:
		return "missing_players"
	if typeof(s.get("properties")) != TYPE_DICTIONARY:
		return "missing_properties"
	if typeof(s.get("viewer")) != TYPE_DICTIONARY:
		return "missing_viewer"
	return ""

## A snapshot is applied only if it is for a new match or strictly newer than the current one.
static func should_apply(incoming: Dictionary, current: Dictionary) -> bool:
	if current.is_empty():
		return true
	if str(incoming.get("matchId", "")) != str(current.get("matchId", "")):
		return true
	return int(incoming.get("snapshotVersion", 0)) > int(current.get("snapshotVersion", 0))

static func viewer_role(s: Dictionary) -> String:
	return str((s.get("viewer", {}) as Dictionary).get("role", "spectator"))

static func viewer_player_id(s: Dictionary) -> String:
	var v: Variant = (s.get("viewer", {}) as Dictionary).get("playerId", null)
	return "" if v == null else str(v)

static func available_actions(s: Dictionary) -> Array:
	var a: Variant = (s.get("viewer", {}) as Dictionary).get("availableActions", [])
	return a if typeof(a) == TYPE_ARRAY else []

static func can(s: Dictionary, action: String) -> bool:
	return viewer_role(s) == "player" and available_actions(s).has(action)

static func is_my_turn(s: Dictionary) -> bool:
	var me := viewer_player_id(s)
	return me != "" and str(s.get("currentPlayerId", "")) == me

static func player_by_id(s: Dictionary, id: String) -> Dictionary:
	for p in s.get("players", []):
		if str((p as Dictionary).get("id", "")) == id:
			return p
	return {}

static func my_player(s: Dictionary) -> Dictionary:
	var me := viewer_player_id(s)
	return player_by_id(s, me) if me != "" else {}

static func hex_color(hex: String, fallback: Color = Color.WHITE) -> Color:
	if hex.length() >= 6 and Color.html_is_valid(hex):
		return Color.html(hex)
	return fallback

static func fmt_money(amount: Variant) -> String:
	var v := int(amount)
	var digits := str(absi(v))
	var out := ""
	var n := 0
	for i in range(digits.length() - 1, -1, -1):
		out = digits[i] + out
		n += 1
		if n % 3 == 0 and i > 0:
			out = "," + out
	return ("-" if v < 0 else "") + "N" + out

static func fmt_clock(ms: Variant) -> String:
	if ms == null:
		return "--:--"
	var total := maxi(0, int(ms) / 1000)
	return "%02d:%02d" % [total / 60, total % 60]

## Tile index a viewer should be looking at for the "active" camera presets.
static func focus_tile(s: Dictionary) -> int:
	var ev: Variant = s.get("activeEvent", null)
	if typeof(ev) == TYPE_DICTIONARY and (ev as Dictionary).get("tileIndex", null) != null:
		return int((ev as Dictionary)["tileIndex"])
	var cur := player_by_id(s, str(s.get("currentPlayerId", "")))
	return int(cur.get("tileIndex", 0))

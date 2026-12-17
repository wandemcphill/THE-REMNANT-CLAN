class_name BridgeProtocol
extends RefCounted
## Pure, side-effect-free rules for the Godot <-> TRC host (React) bridge so they can be unit tested headless.
##
## Security model
##  * The game only ever talks to ONE origin, handed over as `?po=<origin>` and cross-checked against the
##    browser-reported embedder (ancestorOrigins / referrer). There is no wildcard target origin anywhere.
##  * The host proves it is the embedding page by sending HOST_INIT first with a random nonce; every later
##    inbound message must echo that nonce. A second HOST_INIT can never rebind the session.
##  * Outbound messages never carry an actor / user identity. The server derives the actor from the
##    authenticated TRC session. Any such key a caller tries to include is stripped before sending.

const PROTOCOL := "trc.property-tycoon.bridge/1"
const HOST_SOURCE := "TRC_LAGOS_HOST"
const GAME_SOURCE := "TRC_LAGOS_GODOT"
const MAX_MESSAGE_CHARS := 262144

const INBOUND_TYPES: Array[String] = [
	"HOST_INIT", "GAME_SNAPSHOT", "PUBLIC_EVENT", "SETTINGS_UPDATE", "ROOM_STATE",
	"TOURNAMENT_STATE", "CHAT_STATE", "GIFT_CUE", "ACTION_RESULT",
]

## Mirrors TYCOON_INTENT_TYPES in src/lib/games/property-tycoon/types.ts
const INTENT_TYPES: Array[String] = [
	"ROLL_DICE", "BUY_PROPERTY", "DECLINE_PROPERTY", "UPGRADE_PROPERTY", "SELL_BUILDING",
	"INSTALL_UTILITY", "TOGGLE_MORTGAGE", "RESOLVE_EVENT_CHOICE", "PAY_PRISON_BAIL",
	"ROLL_PRISON_ESCAPE", "SERVE_PRISON_TURN", "PROPOSE_TRADE", "RESPOND_TRADE", "CANCEL_TRADE",
	"PAY_DEBT", "DECLARE_BANKRUPTCY", "END_TURN", "REQUEST_PAUSE", "APPROVE_PAUSE", "DENY_PAUSE",
	"MARK_READY_TO_RESUME", "FORFEIT_MATCH",
]

const UI_REQUEST_KINDS: Array[String] = [
	"CHAT_SEND", "ROOM_ACTION", "TOURNAMENT_ACTION", "TOPUP_REQUEST", "SETTINGS_CHANGED", "RECONNECT_REQUEST", "OPEN_GIFT_PICKER",
]

const FORBIDDEN_PAYLOAD_KEYS: Array[String] = [
	"actorId", "actor_id", "userId", "user_id", "playerId", "player_id", "seatToken", "seat_token", "sessionToken",
]

static func origin_is_valid(origin: String) -> bool:
	if origin.length() < 8 or origin.length() > 200:
		return false
	var re := RegEx.new()
	re.compile("^https?://[A-Za-z0-9.\\-]+(:[0-9]{1,5})?$")
	return re.search(origin) != null

## Exact match only. Never accepts an empty or wildcard expectation.
static func origin_matches(origin: String, expected: String) -> bool:
	if not origin_is_valid(expected):
		return false
	return origin == expected

static func sanitize_payload(value: Variant) -> Variant:
	if typeof(value) == TYPE_DICTIONARY:
		var out := {}
		for k in value.keys():
			if FORBIDDEN_PAYLOAD_KEYS.has(str(k)):
				continue
			out[k] = sanitize_payload(value[k])
		return out
	if typeof(value) == TYPE_ARRAY:
		var arr: Array = []
		for item in value:
			arr.append(sanitize_payload(item))
		return arr
	return value

static func _bad(reason: String) -> Dictionary:
	return {"ok": false, "reason": reason}

## Validates one raw inbound message against the session. `session` holds {"nonce": String}.
static func parse_inbound(raw: Variant, session: Dictionary) -> Dictionary:
	if typeof(raw) != TYPE_STRING:
		return _bad("not_string")
	var text: String = raw
	if text.length() > MAX_MESSAGE_CHARS:
		return _bad("too_large")
	var parsed: Variant = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return _bad("not_object")
	var msg: Dictionary = parsed
	if str(msg.get("source", "")) != HOST_SOURCE:
		return _bad("bad_source")
	if str(msg.get("protocol", "")) != PROTOCOL:
		return _bad("bad_protocol")
	var msg_type := str(msg.get("type", ""))
	if not INBOUND_TYPES.has(msg_type):
		return _bad("unknown_type")
	var nonce := str(msg.get("nonce", ""))
	var data: Variant = msg.get("data", {})
	if typeof(data) != TYPE_DICTIONARY:
		data = {}
	if msg_type == "HOST_INIT":
		if str(session.get("nonce", "")) != "":
			return _bad("already_initialised")
		if nonce.length() < 16 or nonce.length() > 128:
			return _bad("bad_nonce")
		return {"ok": true, "type": msg_type, "data": data, "nonce": nonce}
	var expected := str(session.get("nonce", ""))
	if expected == "":
		return _bad("not_initialised")
	if nonce != expected:
		return _bad("bad_nonce")
	return {"ok": true, "type": msg_type, "data": data}

static func ready_message() -> Dictionary:
	return {"source": GAME_SOURCE, "protocol": PROTOCOL, "type": "GODOT_READY"}

## Returns {} when the intent type is not on the allow-list.
static func game_action(nonce: String, seq: int, action_type: String, payload: Dictionary, client_action_id: String) -> Dictionary:
	if not INTENT_TYPES.has(action_type):
		return {}
	return {
		"source": GAME_SOURCE,
		"protocol": PROTOCOL,
		"nonce": nonce,
		"seq": seq,
		"type": "GAME_ACTION",
		"action": {
			"type": action_type,
			"clientActionId": client_action_id,
			"payload": sanitize_payload(payload),
		},
	}

static func ui_request(nonce: String, seq: int, kind: String, payload: Dictionary) -> Dictionary:
	if not UI_REQUEST_KINDS.has(kind):
		return {}
	return {
		"source": GAME_SOURCE,
		"protocol": PROTOCOL,
		"nonce": nonce,
		"seq": seq,
		"type": "UI_REQUEST",
		"kind": kind,
		"payload": sanitize_payload(payload),
	}


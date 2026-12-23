class_name LudoBridgeProtocol
extends RefCounted
## Pure, side-effect-free rules for the Godot <-> TRC host (React) bridge so they can be unit tested headless.
## Mirrors src/lib/ludo/client/bridge-host.ts (the host half of the same contract).
##
## Security model
##  * The game only ever talks to ONE origin, handed over as `?po=<origin>` and cross-checked against the
##    browser-reported embedder (ancestorOrigins / referrer). There is no wildcard target origin anywhere.
##  * The host proves it is the embedding page by sending HOST_INIT first with a random nonce; every later
##    inbound message must echo that nonce. A second HOST_INIT can never rebind the session.
##  * Outbound messages never carry an actor / user identity or a seat token. The host holds the seat token
##    and the server derives the actor from the authenticated TRC session. Any such key is stripped.
##  * The game can only ask for an action (roll / move / resign). There is no message that can carry dice,
##    a result, a balance, a theme grant or a payment.

const PROTOCOL := "trc.ludo-3d.bridge/1"
const HOST_SOURCE := "TRC_LUDO_HOST"
const GAME_SOURCE := "TRC_LUDO_GODOT"
const MAX_MESSAGE_CHARS := 262144

const INBOUND_TYPES: Array[String] = [
	"HOST_INIT", "MATCH_SNAPSHOT", "SETTINGS_UPDATE", "ACTION_RESULT",
]

## Mirrors the player-intent envelope accepted by POST /api/ludo/matches/[id]/act.
const INTENT_TYPES: Array[String] = ["REQUEST_ROLL", "SELECT_MOVE", "RESIGN"]

const UI_REQUEST_KINDS: Array[String] = [
	"LEAVE_MATCH", "REQUEST_SNAPSHOT", "REMATCH", "SETTINGS_CHANGED", "HEARTBEAT", "PRACTICE_STATE",
]

const FORBIDDEN_PAYLOAD_KEYS: Array[String] = [
	"actorId", "actor_id", "userId", "user_id", "playerId", "player_id",
	"seatToken", "seat_token", "sessionToken", "session_token",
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


## Returns {} when the kind is not on the allow-list.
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

extends Node
## TRC host bridge (Autoload: TrcBridge).
##
## Handshake-based and origin-checked; see LudoBridgeProtocol for the security model.
## States: standalone (no host) -> handshaking -> connected | blocked.
## The game NEVER assumes an action succeeded: it only reacts to authoritative snapshots.

signal bridge_state_changed(state: String)
signal host_init_received(data: Dictionary)
signal match_snapshot_received(data: Dictionary)
signal runtime_settings_changed(settings: Dictionary)
signal action_result_received(data: Dictionary)
signal outbound_sent(message: Dictionary)

const READY_RETRY_SEC := 1.0
const READY_MAX_TRIES := 60

var state: String = "standalone"
var expected_origin: String = ""
var session: Dictionary = {"nonce": ""}
var rejected_count: int = 0
var last_reject_reason: String = ""

var _seq: int = 0
var _js_callback: Variant = null
var _window: Variant = null
var _ready_tries: int = 0
var _ready_timer: Timer


func _ready() -> void:
	if OS.has_feature("web"):
		_setup_web_bridge()


func _set_state(next: String) -> void:
	if state == next:
		return
	state = next
	bridge_state_changed.emit(state)


func is_connected_to_host() -> bool:
	return state == "connected"


# ───────────────────────────── web wiring ─────────────────────────────

func _setup_web_bridge() -> void:
	var po := str(JavaScriptBridge.eval("(new URLSearchParams(window.location.search)).get('po') || ''", true))
	if not LudoBridgeProtocol.origin_is_valid(po):
		# Not embedded by TRC (or no parent origin supplied): stay standalone, never post anywhere.
		return
	var ancestor := str(JavaScriptBridge.eval("(window.location.ancestorOrigins && window.location.ancestorOrigins.length) ? window.location.ancestorOrigins[0] : ''", true))
	if ancestor != "" and ancestor != po:
		_block("ancestor_origin_mismatch")
		return
	if ancestor == "":
		var ref_origin := str(JavaScriptBridge.eval("(function(){try{return document.referrer?new URL(document.referrer).origin:''}catch(e){return ''}})()", true))
		if ref_origin != "" and ref_origin != po:
			_block("referrer_origin_mismatch")
			return
	expected_origin = po
	_js_callback = JavaScriptBridge.create_callback(_on_parent_message)
	_window = JavaScriptBridge.get_interface("window")
	if _window == null:
		_block("no_window")
		return
	_window.trcGodotReceiveMessage = _js_callback
	var install_js := "(function(expected){ if (window.__trcBridgeInstalled) return; window.__trcBridgeInstalled = true; window.addEventListener('message', function(e){ if (e.origin !== expected || e.source !== window.parent) return; try { window.trcGodotReceiveMessage(JSON.stringify(e.data)); } catch (err) {} }); window.__trcPost = function(json){ window.parent.postMessage(JSON.parse(json), expected); }; })(\"%s\");" % po
	JavaScriptBridge.eval(install_js, true)
	_set_state("handshaking")
	_ready_timer = Timer.new()
	_ready_timer.wait_time = READY_RETRY_SEC
	_ready_timer.one_shot = false
	_ready_timer.timeout.connect(_announce_ready)
	add_child(_ready_timer)
	_announce_ready()
	_ready_timer.start()


func _block(reason: String) -> void:
	last_reject_reason = reason
	_set_state("blocked")
	push_warning("TRC bridge blocked: %s" % reason)


func _announce_ready() -> void:
	if state != "handshaking":
		if _ready_timer:
			_ready_timer.stop()
		return
	_ready_tries += 1
	if _ready_tries > READY_MAX_TRIES:
		_ready_timer.stop()
		return
	_post(LudoBridgeProtocol.ready_message())


func _on_parent_message(args: Array) -> void:
	if args.is_empty():
		return
	handle_raw(str(args[0]))


func _post(message: Dictionary) -> void:
	outbound_sent.emit(message)
	if _window == null or expected_origin == "":
		return
	_window.__trcPost(JSON.stringify(message))


# ───────────────────────────── inbound ─────────────────────────────

## Single entry point for inbound traffic (also used by the headless tests).
func handle_raw(raw: Variant) -> bool:
	var result := LudoBridgeProtocol.parse_inbound(raw, session)
	if not bool(result.get("ok", false)):
		rejected_count += 1
		last_reject_reason = str(result.get("reason", "rejected"))
		return false
	var data: Dictionary = result.get("data", {})
	match str(result["type"]):
		"HOST_INIT":
			session["nonce"] = str(result["nonce"])
			_set_state("connected")
			if _ready_timer:
				_ready_timer.stop()
			host_init_received.emit(data)
			if data.has("settings") and typeof(data["settings"]) == TYPE_DICTIONARY:
				runtime_settings_changed.emit(data["settings"])
		"MATCH_SNAPSHOT":
			match_snapshot_received.emit(data)
		"SETTINGS_UPDATE":
			runtime_settings_changed.emit(data)
		"ACTION_RESULT":
			action_result_received.emit(data)
	return true


# ───────────────────────────── outbound ─────────────────────────────

func _next_client_action_id() -> String:
	_seq += 1
	return "g%d_%d_%d" % [Time.get_ticks_msec(), _seq, randi() % 100000]


## Requests a game intent. Returns the clientActionId, or "" when it was not sent.
## No actor identity or seat token is included: the host attaches the seat token, the server resolves the actor.
func send_game_action(action_type: String, payload: Dictionary = {}) -> String:
	if not is_connected_to_host():
		return ""
	var action_id := _next_client_action_id()
	var envelope := LudoBridgeProtocol.game_action(str(session["nonce"]), _seq, action_type, payload, action_id)
	if envelope.is_empty():
		return ""
	_post(envelope)
	return action_id


func send_ui_request(kind: String, payload: Dictionary = {}) -> bool:
	if not is_connected_to_host():
		return false
	_seq += 1
	var envelope := LudoBridgeProtocol.ui_request(str(session["nonce"]), _seq, kind, payload)
	if envelope.is_empty():
		return false
	_post(envelope)
	return true


## Test hook only: pretends the handshake completed.
func _test_force_connected(nonce: String) -> void:
	session["nonce"] = nonce
	_set_state("connected")

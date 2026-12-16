extends Node
## TRC Web & Parent Application Bridge (Autoload: TrcWebBridge)
## Connects the Godot 4 WebAssembly export to the TRC React parent wrapper:
## <LagosPropertyTycoonVisual data={propertyGameData} lowData={false} muted={false} onGameAction={...} />

signal authoritative_snapshot_received(snapshot: Dictionary)
signal public_event_received(event_payload: Dictionary)
signal runtime_settings_changed(settings: Dictionary)

var _js_callback: Variant = null

func _ready() -> void:
	if OS.has_feature("web"):
		_setup_web_bridge()

func _setup_web_bridge() -> void:
	_js_callback = JavaScriptBridge.create_callback(_on_parent_message)
	var window_obj = JavaScriptBridge.get_interface("window")
	if window_obj != null:
		window_obj.trcGodotReceiveMessage = _js_callback
		JavaScriptBridge.eval("window.parent && window.parent.postMessage({ source: 'TRC_LAGOS_GODOT', type: 'GODOT_READY' }, '*');")

func _on_parent_message(args: Array) -> void:
	if args.is_empty():
		return
	var raw_json := str(args[0])
	var parsed = JSON.parse_string(raw_json)
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var msg_type := str(parsed.get("type", ""))
	match msg_type:
		"GAME_SNAPSHOT":
			authoritative_snapshot_received.emit(parsed.get("data", {}))
		"PUBLIC_EVENT":
			public_event_received.emit(parsed.get("data", {}))
		"SETTINGS_UPDATE":
			runtime_settings_changed.emit(parsed.get("data", {}))

## Emit a formal client action request (NEVER assumed accepted until authoritative snapshot arrives)
func emit_game_action_request(action_type: String, actor_id: String, payload: Dictionary = {}) -> void:
	var envelope := {
		"source": "TRC_LAGOS_GODOT",
		"actionId": "godot_%d_%d" % [Time.get_ticks_msec(), randi() % 10000],
		"type": action_type,
		"actorId": actor_id,
		"payload": payload,
		"clientTimestamp": Time.get_unix_time_from_system()
	}
	if OS.has_feature("web"):
		var serialized := JSON.stringify(envelope)
		JavaScriptBridge.eval("window.parent && window.parent.postMessage(%s, '*');" % serialized)

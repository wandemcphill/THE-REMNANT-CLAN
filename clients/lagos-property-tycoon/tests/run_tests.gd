extends Node
## Headless test runner:
##   godot --headless --path clients/lagos-property-tycoon res://tests/TestMain.tscn -- --demo
## Exits 1 on any failure. Covers: script compilation, bridge security rules, snapshot contract helpers,
## catalogue/data integrity, cinematic pairing rules, and a scene-level walk through every demo scenario.

var _pass: int = 0
var _fail: int = 0
var _failures: Array[String] = []

func _ok(cond: bool, name: String) -> void:
	if cond:
		_pass += 1
	else:
		_fail += 1
		_failures.append(name)
		print("  FAIL: %s" % name)

func _ready() -> void:
	_run.call_deferred()

func _run() -> void:
	test_scripts_compile()
	test_bridge_protocol()
	test_bridge_autoload()
	test_snapshot_model()
	test_catalogue_and_data()
	test_cinematic_rules()
	test_police_lights()
	test_demo_story_contract()
	await test_scene_walkthrough()
	print("")
	print("GODOT TESTS: %d passed, %d failed" % [_pass, _fail])
	for f in _failures:
		print(" - %s" % f)
	get_tree().quit(1 if _fail > 0 else 0)

# ───────────────────────────── compilation ─────────────────────────────

func _scripts_in(dir_path: String, out: Array[String]) -> void:
	var d := DirAccess.open(dir_path)
	if d == null:
		return
	d.list_dir_begin()
	var name := d.get_next()
	while name != "":
		var full := dir_path.path_join(name)
		if d.current_is_dir():
			if not name.begins_with("."):
				_scripts_in(full, out)
		elif name.ends_with(".gd"):
			out.append(full)
		name = d.get_next()

func test_scripts_compile() -> void:
	print("[compile]")
	var files: Array[String] = []
	_scripts_in("res://scripts", files)
	_ok(files.size() >= 25, "found at least 25 scripts (found %d)" % files.size())
	for f in files:
		var s := load(f)
		_ok(s != null and s is GDScript, "compiles: %s" % f)

# ───────────────────────────── bridge protocol ─────────────────────────────

func test_bridge_protocol() -> void:
	print("[bridge protocol]")
	_ok(BridgeProtocol.origin_is_valid("https://theremnantclan.com"), "https origin valid")
	_ok(BridgeProtocol.origin_is_valid("http://localhost:3000"), "localhost origin valid")
	_ok(not BridgeProtocol.origin_is_valid("*"), "wildcard origin invalid")
	_ok(not BridgeProtocol.origin_is_valid(""), "empty origin invalid")
	_ok(not BridgeProtocol.origin_is_valid("https://evil.com/path"), "origin with path invalid")
	_ok(not BridgeProtocol.origin_is_valid("javascript:alert(1)"), "javascript: invalid")
	_ok(not BridgeProtocol.origin_matches("https://evil.com", "https://trc.example"), "mismatched origin refused")
	_ok(not BridgeProtocol.origin_matches("https://trc.example", "*"), "wildcard expectation refused")
	_ok(BridgeProtocol.origin_matches("https://trc.example", "https://trc.example"), "exact origin accepted")

	var nonce := "0123456789abcdef0123"
	var host := BridgeProtocol.HOST_SOURCE
	var proto := BridgeProtocol.PROTOCOL
	var session := {"nonce": ""}
	var snap_msg := JSON.stringify({"source": host, "protocol": proto, "type": "GAME_SNAPSHOT", "nonce": nonce, "data": {}})
	_ok(not bool(BridgeProtocol.parse_inbound(snap_msg, session)["ok"]), "snapshot before handshake rejected")
	_ok(not bool(BridgeProtocol.parse_inbound("not json", session)["ok"]), "non-JSON rejected")
	_ok(not bool(BridgeProtocol.parse_inbound(42, session)["ok"]), "non-string rejected")
	_ok(not bool(BridgeProtocol.parse_inbound("x".repeat(BridgeProtocol.MAX_MESSAGE_CHARS + 1), session)["ok"]), "oversized rejected")
	var short_init := JSON.stringify({"source": host, "protocol": proto, "type": "HOST_INIT", "nonce": "short"})
	_ok(not bool(BridgeProtocol.parse_inbound(short_init, session)["ok"]), "weak nonce rejected")
	var init := JSON.stringify({"source": host, "protocol": proto, "type": "HOST_INIT", "nonce": nonce, "data": {}})
	var r_init := BridgeProtocol.parse_inbound(init, session)
	_ok(bool(r_init["ok"]) and r_init["nonce"] == nonce, "valid HOST_INIT accepted")
	session["nonce"] = nonce
	_ok(not bool(BridgeProtocol.parse_inbound(init, session)["ok"]), "second HOST_INIT cannot rebind the session")
	_ok(bool(BridgeProtocol.parse_inbound(snap_msg, session)["ok"]), "snapshot with correct nonce accepted")
	var bad_nonce := JSON.stringify({"source": host, "protocol": proto, "type": "GAME_SNAPSHOT", "nonce": "wrongwrongwrongwrong", "data": {}})
	_ok(not bool(BridgeProtocol.parse_inbound(bad_nonce, session)["ok"]), "wrong nonce rejected")
	var bad_src := JSON.stringify({"source": "SOMEONE_ELSE", "protocol": proto, "type": "GAME_SNAPSHOT", "nonce": nonce, "data": {}})
	_ok(not bool(BridgeProtocol.parse_inbound(bad_src, session)["ok"]), "wrong source rejected")
	var bad_proto := JSON.stringify({"source": host, "protocol": "other/9", "type": "GAME_SNAPSHOT", "nonce": nonce, "data": {}})
	_ok(not bool(BridgeProtocol.parse_inbound(bad_proto, session)["ok"]), "wrong protocol rejected")
	var unknown := JSON.stringify({"source": host, "protocol": proto, "type": "EVAL_JS", "nonce": nonce, "data": {}})
	_ok(not bool(BridgeProtocol.parse_inbound(unknown, session)["ok"]), "unknown message type rejected")

	var env := BridgeProtocol.game_action(nonce, 1, "BUY_PROPERTY", {"actorId": "evil", "nested": {"userId": "x", "seatToken": "t", "ok": 1}, "list": [{"playerId": "p"}]}, "cid1")
	var txt := JSON.stringify(env)
	_ok(not txt.contains("actorId") and not txt.contains("userId") and not txt.contains("seatToken") and not txt.contains("playerId"), "identity keys stripped at every depth")
	_ok(txt.contains("\"ok\":1"), "legitimate payload keys preserved")
	_ok(BridgeProtocol.game_action(nonce, 1, "SEND_MONEY", {}, "x").is_empty(), "unknown intent type refused")
	_ok(BridgeProtocol.ui_request(nonce, 1, "DROP_TABLE", {}).is_empty(), "unknown ui request kind refused")
	_ok(not JSON.stringify(BridgeProtocol.ready_message()).contains("*"), "no wildcard in ready message")
	# Every client intent type must exist on the server (kept in sync with types.ts by the vitest suite).
	_ok(BridgeProtocol.INTENT_TYPES.size() == 22, "22 intent types mirrored")

func test_bridge_autoload() -> void:
	print("[bridge autoload]")
	var bridge := get_tree().root.get_node_or_null("TrcWebBridge")
	_ok(bridge != null, "TrcWebBridge autoload present")
	if bridge == null:
		return
	_ok(bridge.send_game_action("ROLL_DICE", {}) == "", "no action is sent before the handshake")
	var sent: Array = []
	bridge.outbound_sent.connect(func(m): sent.append(m))
	bridge._test_force_connected("0123456789abcdef0123")
	var id: String = bridge.send_game_action("ROLL_DICE", {"actorId": "evil"})
	_ok(id != "" and sent.size() == 1, "action sent after handshake")
	var msg: Dictionary = sent[0]
	_ok(str(msg.get("type", "")) == "GAME_ACTION" and not JSON.stringify(msg).contains("actorId"), "outbound GAME_ACTION has no actor identity")
	_ok(str(msg.get("nonce", "")) == "0123456789abcdef0123", "outbound carries the session nonce")
	_ok(bridge.send_game_action("TRANSFER_COINS", {}) == "", "unknown intent not sent")
	var got: Array = []
	bridge.authoritative_snapshot_received.connect(func(d): got.append(d))
	var good := JSON.stringify({"source": BridgeProtocol.HOST_SOURCE, "protocol": BridgeProtocol.PROTOCOL, "type": "GAME_SNAPSHOT", "nonce": "0123456789abcdef0123", "data": {"snapshotVersion": 3}})
	_ok(bridge.handle_raw(good) and got.size() == 1, "snapshot delivered with correct nonce")
	var bad := JSON.stringify({"source": BridgeProtocol.HOST_SOURCE, "protocol": BridgeProtocol.PROTOCOL, "type": "GAME_SNAPSHOT", "nonce": "xxxxxxxxxxxxxxxxxxxx", "data": {}})
	var before: int = bridge.rejected_count
	_ok(not bridge.handle_raw(bad) and got.size() == 1 and bridge.rejected_count == before + 1, "forged message dropped and counted")
	# reset for the scene walkthrough
	bridge.session["nonce"] = ""
	bridge.state = "standalone"

# ───────────────────────────── snapshot helpers ─────────────────────────────

func test_snapshot_model() -> void:
	print("[snapshot model]")
	_ok(SnapshotModel.validate(null) == "not_object", "null snapshot invalid")
	_ok(SnapshotModel.validate({"schema": "wrong"}) == "schema_mismatch", "wrong schema invalid")
	var demo := DemoStory.new()
	var s := demo.get_snapshot(0)
	_ok(SnapshotModel.validate(s) == "", "demo snapshot valid")
	var older := s.duplicate(true)
	older["snapshotVersion"] = int(s["snapshotVersion"]) - 1
	_ok(not SnapshotModel.should_apply(older, s), "stale snapshot not applied")
	_ok(not SnapshotModel.should_apply(s, s), "same version not re-applied")
	var newer := s.duplicate(true)
	newer["snapshotVersion"] = int(s["snapshotVersion"]) + 1
	_ok(SnapshotModel.should_apply(newer, s), "newer snapshot applied")
	var other := s.duplicate(true)
	other["matchId"] = "another"
	other["snapshotVersion"] = 1
	_ok(SnapshotModel.should_apply(other, s), "new match always applied")
	_ok(SnapshotModel.can(s, "ROLL_DICE"), "player can roll when server lists ROLL_DICE")
	_ok(not SnapshotModel.can(s, "BUY_PROPERTY"), "action not listed by server is not available")
	demo.set_spectator(true)
	var spec := demo.get_snapshot(0)
	_ok(not SnapshotModel.can(spec, "ROLL_DICE"), "spectator can never act")
	_ok(SnapshotModel.fmt_money(1500000) == "N1,500,000", "money formatting")
	_ok(SnapshotModel.fmt_money(-1200) == "-N1,200", "negative money formatting")
	_ok(SnapshotModel.fmt_clock(125000) == "02:05", "clock formatting")

# ───────────────────────────── data integrity ─────────────────────────────

func test_catalogue_and_data() -> void:
	print("[catalogue]")
	_ok(TileCatalog.tile_count() == 32, "board has 32 tiles")
	var seen: Dictionary = {}
	var props := 0
	for t in TileCatalog.tiles():
		var td: Dictionary = t
		seen[LagosBoardController.get_tile_world_position(int(td["index"]))] = true
		if str(td.get("type", "")) == "PROPERTY":
			props += 1
	_ok(seen.size() == 32, "all 32 tile positions distinct")
	_ok(props >= 20, "at least 20 property tiles (%d)" % props)
	_ok(TileCatalog.tile_for_property("prop_apapa_logistics") == 4, "property -> tile lookup")
	_ok(TileCatalog.property_price("prop_apapa_logistics") > 0, "property price display data")
	for path in PropertyPlotNode.TIER_MODELS.values():
		_ok(ResourceLoader.exists(path), "tier model exists: %s" % path)
	for path in PropertyPlotNode.UTILITY_MODELS.values():
		_ok(ResourceLoader.exists(path), "utility model exists: %s" % path)
	_ok(PropertyPlotNode.TIER_MODELS.size() == 4, "4 built tiers + empty plot = 5 tiers")
	var ev: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/events/event_catalogue.json"))
	var refs := 0
	for e in (ev as Dictionary).get("events", []):
		var ref := str((e as Dictionary).get("scene_ref", ""))
		if ref != "":
			refs += 1
			_ok(TheatricalEventDirector.is_allowed_scene_ref(ref) and ResourceLoader.exists(ref), "event scene exists and allowed: %s" % ref)
	_ok(refs > 10, "events reference scenes (%d)" % refs)

# ───────────────────────────── cinematic + event rules ─────────────────────────────

func test_cinematic_rules() -> void:
	print("[cinematics]")
	_ok(PrisonTransportCinematic.vehicle_for_prison("kirikiri_prison") == "res://assets/vehicles/yellow_danfo.glb", "Kirikiri uses the yellow Danfo")
	_ok(PrisonTransportCinematic.vehicle_for_prison("ikoyi_prison") == "res://assets/vehicles/white_korope.glb", "Ikoyi uses the white Korope")
	_ok(PrisonTransportCinematic.vehicle_for_prison("../../evil") == "res://assets/vehicles/yellow_danfo.glb", "unknown prison falls back safely")
	_ok(PrisonTransportCinematic.banner_for_prison("kirikiri_prison") == "YOU HAVE BEEN SENT TO KIRIKIRI!", "Kirikiri banner")
	_ok(PrisonTransportCinematic.banner_for_prison("ikoyi_prison") == "YOU HAVE BEEN SENT TO IKOYI PRISON!", "Ikoyi banner")
	_ok(TheatricalEventDirector.is_allowed_scene_ref("res://scenes/events/OmoOnileEvent.tscn"), "event scene allowed")
	_ok(not TheatricalEventDirector.is_allowed_scene_ref("res://scripts/bridge/trc_web_bridge.gd"), "script path not loadable as event")
	_ok(not TheatricalEventDirector.is_allowed_scene_ref("res://scenes/events/../../project.godot"), "path traversal refused")
	_ok(not TheatricalEventDirector.is_allowed_scene_ref("user://evil.tscn"), "user:// refused")
	_ok(not TheatricalEventDirector.is_allowed_scene_ref("https://evil.example/x.tscn"), "remote refused")

func test_police_lights() -> void:
	print("[police lights]")
	var packed := load("res://scenes/checkpoints/PoliceCheckpoint.tscn") as PackedScene
	var cp := packed.instantiate() as PoliceCheckpointController
	get_tree().root.add_child(cp)
	QualitySettings.reduced_motion = false
	var red: OmniLight3D = cp.get_node("RedBeaconLight")
	var blue: OmniLight3D = cp.get_node("BlueBeaconLight")
	_ok(red != null and blue != null, "red and blue OmniLight3D beacons exist")
	var saw_red_on := false
	var saw_blue_on := false
	for i in range(40):
		cp._process(0.05)
		var r_on := red.light_energy > 1.0
		var b_on := blue.light_energy > 1.0
		if i % 13 == 0:
			_ok(not (r_on and b_on), "lights alternate (never both bright) at step %d" % i)
		saw_red_on = saw_red_on or r_on
		saw_blue_on = saw_blue_on or b_on
	_ok(saw_red_on and saw_blue_on, "both red and blue phases occur")
	cp.queue_free()

# ───────────────────────────── demo contract ─────────────────────────────

func test_demo_story_contract() -> void:
	print("[demo contract]")
	var demo := DemoStory.new()
	for step in range(demo.scene_count()):
		var s := demo.get_snapshot(step)
		_ok(SnapshotModel.validate(s) == "", "demo step %d is a valid snapshot" % step)
		_ok(not JSON.stringify(s).contains("rngSeed"), "demo step %d exposes no seed" % step)
	var kk := demo.get_snapshot(4)
	_ok(str((kk["prisonTransit"] as Dictionary)["prisonId"]) == "kirikiri_prison", "demo Kirikiri scene")
	var ik := demo.get_snapshot(5)
	_ok(str((ik["prisonTransit"] as Dictionary)["prisonId"]) == "ikoyi_prison", "demo Ikoyi scene")
	demo.set_spectator(true)
	var ev := demo.get_snapshot(6)
	_ok((ev["activeEvent"] as Dictionary)["choices"] == null, "spectators receive no event choices")

# ───────────────────────────── scene walkthrough ─────────────────────────────

func _frames(n: int) -> void:
	for i in range(n):
		await get_tree().process_frame

func test_scene_walkthrough() -> void:
	print("[scene walkthrough]")
	var packed := load("res://scenes/main/LagosPropertyTycoonRoot.tscn") as PackedScene
	var game := packed.instantiate() as LagosPropertyTycoonRoot
	get_tree().root.add_child(game)
	var waited := 0
	while not game._assets_ready and waited < 600:
		await get_tree().process_frame
		waited += 1
	_ok(game._assets_ready, "assets streamed and game ready (%d frames)" % waited)
	_ok(game.demo_mode, "demo mode on (run with -- --demo)")
	if not game._assets_ready or not game.demo_mode:
		game.queue_free()
		return
	await _frames(2)
	_ok(game.board.plot_count() >= 20, "plots built (%d)" % game.board.plot_count())
	_ok(game.board.pawn_count() == 4, "4 pawns present")

	game.demo_goto(3)
	await _frames(3)
	var plot: PropertyPlotNode = game.board.get_plot("prop_apapa_logistics")
	_ok(plot != null and plot.current_level == 4, "tier-4 landmark rendered")
	_ok(plot != null and plot.installed_utilities.size() == 3, "utilities rendered")
	var plot0: PropertyPlotNode = game.board.get_plot("prop_badagry_heritage")
	_ok(plot0 != null and plot0.current_level == 0, "tier-0 empty plot")
	_ok(plot0 != null and plot0.get_node("BuildingMount").get_child_count() == 0, "empty plot has no building")

	game.demo_goto(4)
	await _frames(3)
	_ok(game.transport.is_playing(), "Kirikiri cinematic playing")
	_ok(game.transport.active_vehicle_model().ends_with("yellow_danfo.glb"), "Kirikiri cinematic uses the yellow Danfo")
	game.demo_goto(5)
	await _frames(3)
	_ok(game.transport.is_playing() and game.transport.active_vehicle_model().ends_with("white_korope.glb"), "Ikoyi cinematic uses the white Korope")

	game.demo_goto(6)
	await _frames(3)
	_ok(game.events.has_stage(), "Omo Onile stage present")
	_ok(game.hud.event_dialog.visible, "event dialog visible with choices")
	game.demo_goto(7)
	await _frames(3)
	_ok(game.events.has_stage(), "police checkpoint stage present")
	game.demo_goto(8)
	await _frames(3)
	var gate := game.board.get_checkpoint_node("agbero_oshodi_gate") as AgberoCheckpointController
	_ok(gate != null and gate.is_active(), "Agbero gate encounter active")
	game.demo_goto(9)
	await _frames(3)
	_ok(game.traffic.is_active() and game.traffic.vehicle_count() > 0, "gridlock vehicles spawned (%d)" % game.traffic.vehicle_count())
	for step in [10, 11, 12, 13, 14]:
		game.demo_goto(step)
		await _frames(3)
		_ok(game.events.has_stage(), "event stage present at demo step %d" % step)
	game.demo_goto(15)
	await _frames(2)
	_ok(game.hud.pause_overlay.visible, "unanimous pause overlay visible")
	game.demo_goto(16)
	await _frames(2)
	_ok(game.hud.result_overlay.visible, "result overlay visible")

	# Spectator view: no action buttons and no event choices.
	game._demo.set_spectator(true)
	game.demo_goto(6)
	await _frames(3)
	var buttons := 0
	for c in game.hud.event_dialog.find_children("*", "Button", true, false):
		buttons += 1
	_ok(buttons == 0, "spectator sees no event choice buttons")
	game.demo_goto(0)
	await _frames(3)
	var dock_buttons := game.hud.dock.find_children("*", "Button", true, false).size()
	_ok(dock_buttons == 0, "spectator dock has no action buttons")
	_ok(not game.request_action("ROLL_DICE"), "spectator action request refused client-side")
	game.queue_free()
	await _frames(2)

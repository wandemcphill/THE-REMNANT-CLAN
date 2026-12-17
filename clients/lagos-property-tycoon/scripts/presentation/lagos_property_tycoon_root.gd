class_name LagosPropertyTycoonRoot
extends Node3D
## Root controller for TRC Lagos Property Tycoon.
##
## The game is a *view* of the server-authoritative match:
##   host -> GAME_SNAPSHOT / PUBLIC_EVENT -> this node -> board, cinematics, HUD
##   HUD  -> request_action() -> bridge GAME_ACTION (no actor identity) -> host -> server validates
## Nothing is assumed to have succeeded until the next authoritative snapshot arrives. Rent, dice, balances,
## prison sentences and settlements are never computed here.

signal snapshot_applied(snapshot_version: int, state_hash: String)
signal action_sent(action_type: String, client_action_id: String)

const ACTION_LOCK_MS := 4000

@onready var board: LagosBoardController = $LagosCityBoard
@onready var camera_rig: CameraRigController = $CameraRig
@onready var transport: PrisonTransportCinematic = $PrisonTransportCinematic
@onready var traffic: TrafficGridlockController = $TrafficGridlockController
@onready var events: TheatricalEventDirector = $TheatricalEventDirector
@onready var seasons: SeasonalEventScheduler = $SeasonalEventScheduler
@onready var audio: AudioDirector = $AudioDirector
@onready var hud: EconomyHudController = $CanvasLayer/GameHUD
@onready var world_env: WorldEnvironment = $WorldEnvironment
@onready var sun: DirectionalLight3D = $SunKeyLight

var demo_mode: bool = false

var _demo: DemoStory
var _demo_step: int = 0
var _snapshot: Dictionary = {}
var _queued_snapshot: Dictionary = {}
var _assets_ready: bool = false
var _pending: Dictionary = {}
var _loading: PanelContainer
var _loading_label: Label

func _ready() -> void:
	demo_mode = _detect_demo()
	transport.board = board
	transport.audio = audio
	traffic.audio = audio
	events.board = board
	events.audio = audio
	events.environment = world_env

	TrcWebBridge.authoritative_snapshot_received.connect(receive_game_snapshot)
	TrcWebBridge.public_event_received.connect(receive_public_event)
	TrcWebBridge.runtime_settings_changed.connect(QualitySettings.apply_settings)
	TrcWebBridge.bridge_state_changed.connect(hud.set_bridge_state)
	TrcWebBridge.room_state_received.connect(hud.render_room)
	TrcWebBridge.tournament_state_received.connect(hud.render_tournament)
	TrcWebBridge.chat_state_received.connect(hud.render_chat)
	TrcWebBridge.gift_cue_received.connect(hud.show_gift)
	TrcWebBridge.action_result_received.connect(_on_action_result)
	hud.set_bridge_state(TrcWebBridge.state)

	hud.action_requested.connect(request_action)
	hud.camera_preset_requested.connect(_on_camera_preset)
	hud.chat_requested.connect(func(t): TrcWebBridge.send_ui_request("CHAT_SEND", {"body": t}))
	hud.room_action_requested.connect(_on_room_action)
	hud.tournament_action_requested.connect(func(p): TrcWebBridge.send_ui_request("TOURNAMENT_ACTION", p))
	hud.gift_picker_requested.connect(func(): TrcWebBridge.send_ui_request("OPEN_GIFT_PICKER", {}))
	hud.exit_requested.connect(func(): TrcWebBridge.send_ui_request("ROOM_ACTION", {"action": "exit_match"}))
	hud.quality_cycle_requested.connect(func():
		var tier := QualitySettings.cycle_tier()
		hud.toast("Quality: %s" % tier.replace("_", " ").capitalize(), UiKit.GOLD)
		TrcWebBridge.send_ui_request("SETTINGS_CHANGED", {"qualityTier": tier}))
	transport.cinematic_started.connect(_on_cinematic_started)
	QualitySettings.quality_changed.connect(_on_quality_changed)
	_on_quality_changed(QualitySettings.profile())

	_build_loading_screen()
	AssetStreamer.progress_changed.connect(_on_asset_progress)
	AssetStreamer.group_ready.connect(_on_group_ready)
	AssetStreamer.start_default()
	hud.set_demo(demo_mode)

func _detect_demo() -> bool:
	if OS.get_cmdline_user_args().has("--demo"):
		return true
	if OS.has_feature("web"):
		var embedded := BridgeProtocol.origin_is_valid(str(JavaScriptBridge.eval("(new URLSearchParams(window.location.search)).get('po') || ''", true)))
		if embedded:
			return false # never show fake state inside the real TRC host
		return str(JavaScriptBridge.eval("(new URLSearchParams(window.location.search)).get('demo') || ''", true)) == "1"
	return false

func _build_loading_screen() -> void:
	_loading = UiKit.panel(Color(0.027, 0.027, 0.035, 1.0), 24)
	_loading.set_anchors_preset(Control.PRESET_FULL_RECT)
	_loading_label = UiKit.label("Loading Lagos...", 26, UiKit.GOLD)
	_loading_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_loading_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_loading.add_child(_loading_label)
	$CanvasLayer.add_child(_loading)
	_loading.z_index = 100

func _on_asset_progress(done: int, total: int) -> void:
	if _loading and is_instance_valid(_loading):
		_loading_label.text = "Loading Lagos...  %d / %d" % [done, total]

func _on_group_ready(group: String) -> void:
	if group != "core" or _assets_ready:
		return
	_assets_ready = true
	if _loading and is_instance_valid(_loading):
		_loading.queue_free()
	audio.start_ambience()
	if demo_mode:
		_demo = DemoStory.new()
		_apply_demo_step()
	elif not _queued_snapshot.is_empty():
		var q := _queued_snapshot
		_queued_snapshot = {}
		receive_game_snapshot(q)
	elif TrcWebBridge.state == "standalone":
		hud.toast("Standalone: open this game from TRC to join a match.", UiKit.MUTED)

func _on_quality_changed(profile: Dictionary) -> void:
	if sun:
		sun.shadow_enabled = bool(profile.get("shadows", false))
	if world_env and world_env.environment:
		world_env.environment.fog_enabled = QualitySettings.quality_tier != "LOW_MOBILE"

# ───────────────────────────── authoritative input ─────────────────────────────

func receive_game_snapshot(snapshot: Dictionary) -> void:
	var problem := SnapshotModel.validate(snapshot)
	if problem != "":
		hud.toast("Ignored an invalid game update (%s)." % problem, UiKit.BAD)
		return
	if not _assets_ready:
		_queued_snapshot = snapshot
		return
	if not SnapshotModel.should_apply(snapshot, _snapshot):
		return
	_snapshot = snapshot.duplicate(true)
	_pending.clear()
	hud.dock.set_busy(false)
	board.apply_snapshot(_snapshot)
	traffic.apply_traffic(_snapshot.get("traffic", {}))
	events.apply_active_event(_snapshot.get("activeEvent", null))
	var transit: Variant = _snapshot.get("prisonTransit", null)
	if typeof(transit) == TYPE_DICTIONARY:
		transport.present(transit, int((_snapshot.get("clock", {}) as Dictionary).get("playClockMs", 0)))
	seasons.apply_season(_snapshot.get("season", {}))
	hud.set_season_text(seasons.summary())
	hud.render_snapshot(_snapshot)
	_direct_camera()
	snapshot_applied.emit(int(_snapshot.get("snapshotVersion", 0)), str(_snapshot.get("stateHash", "")))

func receive_public_event(data: Dictionary) -> void:
	var kind := str(data.get("kind", ""))
	var pid := str(data.get("playerId", ""))
	var who := str(SnapshotModel.player_by_id(_snapshot, pid).get("name", "A player"))
	match kind:
		"DICE_ROLLED":
			var dice: Variant = data.get("dice", [])
			if typeof(dice) == TYPE_ARRAY:
				hud.show_dice(dice)
			audio.play_sfx("confirm", -10.0)
		"PLAYER_MOVED":
			var path: Variant = data.get("path", [])
			if typeof(path) == TYPE_ARRAY:
				board.queue_path(pid, (path as Array).map(func(x): return int(x)))
		"PROPERTY_PURCHASED":
			audio.play_sfx("purchase")
			var tile := TileCatalog.tile_for_property(str(data.get("propertyId", "")))
			if tile >= 0:
				board.floating_text(tile, "SOLD", UiKit.GOLD)
			hud.toast("%s bought %s." % [who, TileCatalog.property_name(str(data.get("propertyId", "")))], UiKit.GOOD)
		"PROPERTY_DEVELOPED":
			audio.play_sfx("construction", -10.0)
			hud.toast("%s upgraded %s." % [who, TileCatalog.property_name(str(data.get("propertyId", "")))], UiKit.GOOD)
		"RENT_PAID":
			var rtile := TileCatalog.tile_for_property(str(data.get("propertyId", "")))
			if rtile >= 0:
				board.floating_text(rtile, "-" + SnapshotModel.fmt_money(data.get("rent", 0)), UiKit.BAD)
			hud.toast("%s paid rent %s." % [who, SnapshotModel.fmt_money(data.get("rent", 0))], UiKit.TEXT)
		"PASSED_START":
			hud.toast("%s collected %s for passing Start." % [who, SnapshotModel.fmt_money(data.get("amount", 0))], UiKit.GOOD)
		"EVENT_RESOLVED":
			hud.toast(str(data.get("outcomeText", "Decision made.")), UiKit.GOLD)
		"OMO_ONILE_AVERTED":
			hud.toast("%s avoided an Omo Onile confrontation." % who, UiKit.GOOD)
		"PLAYER_BANKRUPT":
			hud.toast("%s is bankrupt!" % who, UiKit.BAD)
		"TRAFFIC_ACTIVATED":
			hud.toast("%s" % str(data.get("title", "Gridlock!")), UiKit.BAD)
		"SEASON_OPENED":
			hud.toast("Season window: %s" % str(data.get("label", "")), UiKit.GOLD)
		"TURN_STARTED":
			if pid != "" and pid == SnapshotModel.viewer_player_id(_snapshot):
				hud.toast("Your turn!", UiKit.GOLD)
				audio.play_sfx("confirm")
		"PRISON_RELEASED":
			hud.toast("%s was released from prison." % who, UiKit.GOOD)

func _on_room_action(payload: Dictionary) -> void:
	# Capital top-ups are priced and charged by the server; the game only forwards the pack id.
	if str(payload.get("action", "")) == "topup":
		TrcWebBridge.send_ui_request("TOPUP_REQUEST", payload)
	else:
		TrcWebBridge.send_ui_request("ROOM_ACTION", payload)

func _on_action_result(data: Dictionary) -> void:
	hud.dock.set_busy(false)
	if bool(data.get("ok", false)):
		return
	hud.toast(str(data.get("message", "That action was not accepted.")), UiKit.BAD)

# ───────────────────────────── player intent ─────────────────────────────

## Sends an intent request. Returns false when it was not sent. The server decides everything.
func request_action(action_type: String, payload: Dictionary = {}) -> bool:
	if SnapshotModel.viewer_role(_snapshot) != "player":
		return false
	if demo_mode:
		_demo_step += 1
		_apply_demo_step()
		return true
	if not SnapshotModel.available_actions(_snapshot).has(action_type):
		return false
	var id := TrcWebBridge.send_game_action(action_type, payload)
	if id == "":
		hud.toast("Not connected to TRC.", UiKit.BAD)
		return false
	_pending[id] = {"type": action_type, "atMs": Time.get_ticks_msec()}
	hud.dock.set_busy(true)
	get_tree().create_timer(ACTION_LOCK_MS / 1000.0).timeout.connect(func():
		if _pending.has(id):
			_pending.erase(id)
			hud.dock.set_busy(false))
	action_sent.emit(action_type, id)
	return true

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("roll_dice") and SnapshotModel.can(_snapshot, "ROLL_DICE"):
		request_action("ROLL_DICE")
	elif demo_mode and event is InputEventKey and (event as InputEventKey).pressed and not (event as InputEventKey).echo:
		var key := (event as InputEventKey).keycode
		if key == KEY_N or key == KEY_RIGHT:
			_demo_step += 1
			_apply_demo_step()
		elif key == KEY_P or key == KEY_LEFT:
			_demo_step -= 1
			_apply_demo_step()
		elif key == KEY_V and _demo:
			_demo.set_spectator(not _demo.is_spectator())
			_apply_demo_step()

# ───────────────────────────── demo (preview only) ─────────────────────────────

func _apply_demo_step() -> void:
	if _demo == null:
		return
	_demo_step = posmod(_demo_step, _demo.scene_count())
	var s := _demo.get_snapshot(_demo_step)
	s["snapshotVersion"] = int(s["snapshotVersion"]) + int(Time.get_ticks_msec() / 10)
	_snapshot = {}
	receive_game_snapshot(s)
	hud.toast("Demo %d/%d: %s   [N next, P prev, V spectator]" % [_demo_step + 1, _demo.scene_count(), _demo.scene_name(_demo_step)], UiKit.GOLD)

func demo_goto(step: int) -> void:
	_demo_step = step
	_apply_demo_step()

# ───────────────────────────── cameras ─────────────────────────────

func _on_camera_preset(preset_name: String) -> void:
	var focus := board.get_tile_world_position(SnapshotModel.focus_tile(_snapshot))
	camera_rig.set_camera_preset_by_name(preset_name, focus, true)

func _on_cinematic_started(_player_id: String, _prison_id: String, banner_text: String, focus: Vector3) -> void:
	hud.show_prison_banner(banner_text)
	camera_rig.direct(CameraRigController.CameraPreset.PRISON_TRANSPORT, focus)

func _direct_camera() -> void:
	if transport.is_playing():
		return
	var ev: Variant = _snapshot.get("activeEvent", null)
	if typeof(ev) == TYPE_DICTIONARY:
		camera_rig.direct(CameraRigController.CameraPreset.EVENT_CAMERA, LagosBoardController.get_tile_world_position(SnapshotModel.focus_tile(_snapshot)))
		return
	if traffic.is_active():
		var zones: Array = (_snapshot.get("traffic", {}) as Dictionary).get("zones", [])
		var tiles: Array = (zones[0] as Dictionary).get("affectedTileIndices", [0])
		camera_rig.direct(CameraRigController.CameraPreset.TRAFFIC_CAMERA, LagosBoardController.get_tile_world_position(int(tiles[0])))
		return
	if SnapshotModel.viewer_role(_snapshot) != "player":
		camera_rig.direct(CameraRigController.CameraPreset.CURRENT_PLAYER, LagosBoardController.get_tile_world_position(SnapshotModel.focus_tile(_snapshot)))
	else:
		camera_rig.direct(CameraRigController.CameraPreset.FULL_BOARD)

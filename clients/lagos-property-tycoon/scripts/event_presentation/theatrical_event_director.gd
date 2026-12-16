class_name TheatricalEventDirector
extends Node3D
## Stages the server's `activeEvent` in 3D: Omo Onile site, Agbero checkpoint, Police checkpoint, Ileya ram,
## Christmas cow & chicken, Owambe party, Lagos Babe Tax, NEPA/water utility wahala.
## It only ever loads scenes under res://scenes/events/ (allow-list) so server data cannot pull arbitrary resources.

signal event_stage_opened(instance_id: String, category: String, focus: Vector3)
signal event_stage_closed(instance_id: String)

const SCENE_PREFIX := "res://scenes/events/"
const STAGE_OFFSET := Vector3(0.0, 0.0, 0.0)

var audio: AudioDirector
var board: LagosBoardController
var environment: WorldEnvironment

var _instance_id: String = ""
var _stage: Node3D = null
var _category: String = ""
var _t: float = 0.0
var _flicker_base: float = -1.0

static func is_allowed_scene_ref(ref: String) -> bool:
	return ref.begins_with(SCENE_PREFIX) and ref.ends_with(".tscn") and not ref.contains("..")

func current_instance_id() -> String:
	return _instance_id

func has_stage() -> bool:
	return _stage != null and is_instance_valid(_stage)

## `event` is snapshot.activeEvent (or null to clear).
func apply_active_event(event: Variant) -> void:
	if typeof(event) != TYPE_DICTIONARY:
		clear_active_event()
		return
	var ev: Dictionary = event
	var instance := str(ev.get("instanceId", ""))
	if instance == _instance_id and _instance_id != "":
		return
	clear_active_event()
	_instance_id = instance
	_category = str(ev.get("category", ""))
	var tile := int(ev.get("tileIndex", 0)) if ev.get("tileIndex", null) != null else 0
	var focus := LagosBoardController.get_tile_world_position(tile)
	_stage = Node3D.new()
	_stage.name = "EventStage_%s" % _category
	add_child(_stage)
	_stage.position = focus + STAGE_OFFSET

	var checkpoint: Variant = ev.get("checkpoint", null)
	if typeof(checkpoint) == TYPE_DICTIONARY:
		_open_checkpoint(checkpoint as Dictionary)
	var scene_ref := str(ev.get("sceneRef", ""))
	if is_allowed_scene_ref(scene_ref):
		var packed := AssetStreamer.get_scene(scene_ref)
		if packed:
			var inst := packed.instantiate() as Node3D
			if inst:
				inst.position = Vector3(0, 0, -2.2)
				_stage.add_child(inst)
	_decorate(_category)
	event_stage_opened.emit(_instance_id, _category, focus)

func clear_active_event() -> void:
	if _instance_id == "" and _stage == null:
		return
	if board:
		for id in ["agbero_oshodi_gate", "agbero_marina_toll"]:
			var gate := board.get_checkpoint_node(id) as AgberoCheckpointController
			if gate:
				gate.end_encounter(true)
		for id in ["police_apapa_corridor", "police_vi_bridge"]:
			var cp := board.get_checkpoint_node(id) as PoliceCheckpointController
			if cp:
				cp.set_alert(false)
				cp.set_barrier_open(true)
	if _stage and is_instance_valid(_stage):
		_stage.queue_free()
	_stage = null
	_restore_environment()
	var old := _instance_id
	_instance_id = ""
	_category = ""
	if old != "":
		event_stage_closed.emit(old)

func _open_checkpoint(cp: Dictionary) -> void:
	if board == null:
		return
	var node := board.get_checkpoint_node(str(cp.get("checkpointId", "")))
	if node is AgberoCheckpointController:
		(node as AgberoCheckpointController).trigger_encounter()
	elif node is PoliceCheckpointController:
		(node as PoliceCheckpointController).set_alert(true)
		(node as PoliceCheckpointController).set_barrier_open(false)
		if audio:
			audio.play_sfx("siren", -8.0)

func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	return m

func _add_box(size: Vector3, color: Color, pos: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = _mat(color)
	mi.position = pos
	_stage.add_child(mi)
	return mi

func _add_figures(count: int, color: Color, spread: float) -> void:
	for i in range(count):
		var f := MeshInstance3D.new()
		var cap := CapsuleMesh.new()
		cap.radius = 0.2
		cap.height = 0.95
		f.mesh = cap
		f.material_override = _mat(color)
		f.position = Vector3(-spread + float(i) * (2.0 * spread / maxf(1.0, float(count - 1))), 0.5, 1.9)
		f.set_meta("phase", float(i))
		f.add_to_group("event_figure")
		_stage.add_child(f)

## Category-specific staging props (procedural, so every theatrical event has visible 3D action).
func _decorate(category: String) -> void:
	match category:
		"OMO_ONILE":
			_add_figures(4, Color(0.15, 0.15, 0.18), 1.4)
			_add_box(Vector3(0.9, 0.5, 0.9), Color(0.5, 0.35, 0.2), Vector3(1.8, 0.25, -0.6))
			if audio:
				audio.play_sfx("construction", -6.0)
		"AGBERO", "POLICE_CHECKPOINT":
			pass # staged by the checkpoint controllers
		"FAMILY_ILEYA":
			if audio:
				audio.play_sfx("owambe", -8.0)
		"FAMILY_CHRISTMAS":
			_spawn_glb("res://assets/city_models/festive_cow.glb", Vector3(-1.2, 0, 1.4))
			_spawn_glb("res://assets/city_models/festive_chicken.glb", Vector3(1.2, 0, 1.4))
			if audio:
				audio.play_sfx("owambe", -8.0)
		"OWAMBE":
			_spawn_glb("res://assets/city_models/owambe_stage.glb", Vector3(0, 0, -1.0))
			_add_spotlights()
			if audio:
				audio.play_sfx("owambe", -6.0)
		"LAGOS_BABE_TAX":
			for i in range(5):
				var bag := _add_box(Vector3(0.35, 0.45, 0.2), Color.from_hsv(float(i) / 5.0, 0.6, 0.95), Vector3(-1.4 + float(i) * 0.7, 0.3, 1.6))
				bag.set_meta("phase", float(i))
				bag.add_to_group("event_figure")
		"UTILITY_WAHALA", "CITY_OPPORTUNITY":
			_start_power_flicker()
		"TRAFFIC_GRIDLOCK":
			pass
		_:
			pass

func _spawn_glb(path: String, pos: Vector3) -> void:
	var packed := AssetStreamer.get_scene(path)
	if packed == null:
		return
	var n := packed.instantiate() as Node3D
	n.position = pos
	n.set_meta("phase", pos.x)
	n.add_to_group("event_figure")
	_stage.add_child(n)

func _add_spotlights() -> void:
	if not bool(QualitySettings.profile().get("shadows", false)) and QualitySettings.quality_tier == "LOW_MOBILE":
		return
	for i in range(2):
		var sl := OmniLight3D.new()
		sl.light_color = Color.from_hsv(0.08 + 0.5 * float(i), 0.8, 1.0)
		sl.light_energy = 2.4
		sl.omni_range = 7.0
		sl.position = Vector3(-1.5 + 3.0 * float(i), 3.0, 0.0)
		_stage.add_child(sl)

func _start_power_flicker() -> void:
	if environment == null or environment.environment == null or QualitySettings.reduced_motion:
		return
	_flicker_base = environment.environment.ambient_light_energy

func _restore_environment() -> void:
	if _flicker_base >= 0.0 and environment and environment.environment:
		environment.environment.ambient_light_energy = _flicker_base
	_flicker_base = -1.0

func _process(delta: float) -> void:
	if not has_stage():
		return
	_t += delta
	if _flicker_base >= 0.0 and environment and environment.environment:
		var dip := 0.35 if fmod(_t, 1.7) < 0.25 else 1.0
		environment.environment.ambient_light_energy = _flicker_base * dip
	if QualitySettings.reduced_motion:
		return
	for f in get_tree().get_nodes_in_group("event_figure"):
		var n := f as Node3D
		if n == null or not _stage.is_ancestor_of(n):
			continue
		var phase := float(n.get_meta("phase", 0.0))
		n.position.y = absf(sin(_t * 3.0 + phase)) * 0.25 if n is MeshInstance3D else n.position.y
		if not (n is MeshInstance3D):
			n.rotation.y = sin(_t + phase) * 0.6

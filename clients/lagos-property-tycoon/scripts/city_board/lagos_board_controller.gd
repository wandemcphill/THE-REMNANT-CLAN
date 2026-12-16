class_name LagosBoardController
extends Node3D
## Builds the 32-tile Lagos metropolis from res://data/board/board_config.json and renders pawns and plots
## from authoritative snapshots. Pawn motion follows server-provided paths; it never invents outcomes.

signal pawn_arrived(player_id: String, tile_index: int)

const TILE_SPACING := 4.2
const BOARD_HALF := 4.0 * TILE_SPACING
const PLOT_SCENE := "res://scenes/properties/PropertyPlot.tscn"
const MAX_WALK_STEPS := 12

const CHECKPOINT_NODES := {
	"police_apapa_corridor": "PoliceCheckpointApapa",
	"police_vi_bridge": "PoliceCheckpointVIBridge",
	"agbero_oshodi_gate": "AgberoTollGateOshodi",
	"agbero_marina_toll": "AgberoTollGateMarina",
}

var _plots: Dictionary = {}
var _pawns: Dictionary = {}
var _pawn_tiles: Dictionary = {}
var _pawn_tweens: Dictionary = {}
var _pawn_direct_ms: Dictionary = {}
var _held: Dictionary = {}
var _queued_paths: Dictionary = {}
var _colors: Dictionary = {}
var _tile_labels: Array[Label3D] = []
var _highlight: MeshInstance3D
var _built: bool = false

static func get_tile_world_position(index: int) -> Vector3:
	var idx := posmod(index, 32)
	if idx < 8:
		return Vector3(-BOARD_HALF + idx * TILE_SPACING, 0.1, BOARD_HALF)
	elif idx < 16:
		return Vector3(BOARD_HALF, 0.1, BOARD_HALF - (idx - 8) * TILE_SPACING)
	elif idx < 24:
		return Vector3(BOARD_HALF - (idx - 16) * TILE_SPACING, 0.1, -BOARD_HALF)
	else:
		return Vector3(-BOARD_HALF, 0.1, -BOARD_HALF + (idx - 24) * TILE_SPACING)

func _ready() -> void:
	_build_board()
	_tag_checkpoints()
	QualitySettings.quality_changed.connect(_on_quality_changed)
	_on_quality_changed(QualitySettings.profile())

func _build_board() -> void:
	if _built:
		return
	_built = true
	var plot_scene := load(PLOT_SCENE) as PackedScene
	var tile_mesh := BoxMesh.new()
	tile_mesh.size = Vector3(3.6, 0.2, 3.6)
	var materials: Dictionary = {}
	for t in TileCatalog.tiles():
		var tile: Dictionary = t
		var idx := int(tile.get("index", 0))
		var pos := get_tile_world_position(idx)
		var color := TileCatalog.tile_color(tile)
		var key := color.to_html()
		if not materials.has(key):
			var m := StandardMaterial3D.new()
			m.albedo_color = color
			m.roughness = 0.8
			materials[key] = m
		var mi := MeshInstance3D.new()
		mi.mesh = tile_mesh
		mi.material_override = materials[key]
		mi.position = pos - Vector3(0, 0.05, 0)
		mi.name = "Tile_%02d" % idx
		add_child(mi)
		var label := Label3D.new()
		label.text = str(tile.get("name", ""))
		label.font_size = 28
		label.pixel_size = 0.006
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.no_depth_test = true
		label.outline_size = 10
		label.position = pos + Vector3(0, 2.7, 0)
		add_child(label)
		_tile_labels.append(label)
		if str(tile.get("type", "")) == "PROPERTY" and plot_scene != null:
			var plot := plot_scene.instantiate() as PropertyPlotNode
			plot.property_id = str(tile.get("property_id", ""))
			plot.district_id = str(tile.get("district_id", ""))
			plot.position = pos
			add_child(plot)
			_plots[plot.property_id] = plot
	_highlight = MeshInstance3D.new()
	var ring := TorusMesh.new()
	ring.inner_radius = 1.5
	ring.outer_radius = 1.75
	_highlight.mesh = ring
	var hm := StandardMaterial3D.new()
	hm.albedo_color = UiKit.GOLD
	hm.emission_enabled = true
	hm.emission = UiKit.GOLD
	hm.emission_energy_multiplier = 1.4
	_highlight.material_override = hm
	_highlight.visible = false
	add_child(_highlight)

func _tag_checkpoints() -> void:
	for cp_id in CHECKPOINT_NODES.keys():
		var node := get_node_or_null(str(CHECKPOINT_NODES[cp_id]))
		if node:
			node.set_meta("checkpoint_id", cp_id)
			if node is AgberoCheckpointController:
				(node as AgberoCheckpointController).checkpoint_id = cp_id

func get_checkpoint_node(checkpoint_id: String) -> Node3D:
	var n: String = str(CHECKPOINT_NODES.get(checkpoint_id, ""))
	return get_node_or_null(n) as Node3D if n != "" else null

func get_plot(property_id: String) -> PropertyPlotNode:
	return _plots.get(property_id, null)

func plot_count() -> int:
	return _plots.size()

func pawn_count() -> int:
	return _pawns.size()

func _on_quality_changed(profile: Dictionary) -> void:
	for l in _tile_labels:
		l.visible = bool(profile.get("tile_labels", true))

# ───────────────────────────── snapshot ─────────────────────────────

func apply_snapshot(snapshot: Dictionary) -> void:
	var players: Array = snapshot.get("players", [])
	for p in players:
		_colors[str((p as Dictionary).get("id", ""))] = SnapshotModel.hex_color(str((p as Dictionary).get("colorHex", "")), UiKit.GOLD)

	var props: Dictionary = snapshot.get("properties", {})
	for prop_id in props.keys():
		var plot: PropertyPlotNode = _plots.get(prop_id, null)
		if plot == null:
			continue
		var st: Dictionary = props[prop_id]
		var owner_variant: Variant = st.get("ownerId", null)
		var owner_color: Color = _colors.get(str(owner_variant), Color(0, 0, 0, 0)) if owner_variant != null else Color(0, 0, 0, 0)
		plot.update_property_state(st, owner_color)

	var transit: Variant = snapshot.get("prisonTransit", null)
	var transit_player := ""
	if typeof(transit) == TYPE_DICTIONARY:
		transit_player = str((transit as Dictionary).get("playerId", ""))

	var live_ids: Dictionary = {}
	for p in players:
		var pd: Dictionary = p
		var pid := str(pd.get("id", ""))
		live_ids[pid] = true
		var pawn := _ensure_pawn(pd)
		var bankrupt := bool(pd.get("isBankrupt", false))
		pawn.visible = not bankrupt and not _held.has(pid)
		if bankrupt or pid == transit_player or _held.has(pid):
			continue
		_move_pawn_to(pid, int(pd.get("tileIndex", 0)))
	for pid in _pawns.keys():
		if not live_ids.has(pid):
			_pawns[pid].queue_free()
			_pawns.erase(pid)
			_pawn_tiles.erase(pid)

	var cur := SnapshotModel.player_by_id(snapshot, str(snapshot.get("currentPlayerId", "")))
	if _highlight and not cur.is_empty() and str(snapshot.get("status", "ACTIVE")) != "COMPLETED":
		_highlight.visible = true
		_highlight.position = get_tile_world_position(int(cur.get("tileIndex", 0))) + Vector3(0, 0.12, 0)
	elif _highlight:
		_highlight.visible = false

func _process(delta: float) -> void:
	if _highlight and _highlight.visible and not QualitySettings.reduced_motion:
		_highlight.rotate_y(delta * 1.2)

# ───────────────────────────── pawns ─────────────────────────────

func _ensure_pawn(p: Dictionary) -> Node3D:
	var pid := str(p.get("id", ""))
	if _pawns.has(pid):
		return _pawns[pid]
	var root := Node3D.new()
	root.name = "Pawn_%s" % pid.left(8)
	var color: Color = _colors.get(pid, UiKit.GOLD)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = 0.5
	var body_holder := Node3D.new()
	body_holder.name = "Body"
	root.add_child(body_holder)
	var base := MeshInstance3D.new()
	var base_mesh := CylinderMesh.new()
	base_mesh.top_radius = 0.34
	base_mesh.bottom_radius = 0.38
	base_mesh.height = 0.12
	base.mesh = base_mesh
	base.material_override = mat
	base.position = Vector3(0, 0.06, 0)
	body_holder.add_child(base)
	var body := MeshInstance3D.new()
	var capsule := CapsuleMesh.new()
	capsule.radius = 0.2
	capsule.height = 0.8
	body.mesh = capsule
	body.material_override = mat
	body.position = Vector3(0, 0.55, 0)
	body_holder.add_child(body)
	var head := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 0.17
	sphere.height = 0.34
	head.mesh = sphere
	head.material_override = mat
	head.position = Vector3(0, 1.1, 0)
	body_holder.add_child(head)
	var label := Label3D.new()
	label.text = str(p.get("name", ""))
	label.font_size = 24
	label.pixel_size = 0.006
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.no_depth_test = true
	label.outline_size = 8
	label.position = Vector3(0, 1.6, 0)
	root.add_child(label)
	add_child(root)
	_pawns[pid] = root
	root.set_meta("slot", maxi(0, int(p.get("seat", 1)) - 1))
	return root

func _slot_offset(pid: String) -> Vector3:
	var slot := int(_pawns[pid].get_meta("slot", 0))
	var angle := TAU * float(slot) / 6.0
	return Vector3(cos(angle), 0.0, sin(angle)) * 0.95

func _pawn_ground_position(pid: String, tile: int) -> Vector3:
	return get_tile_world_position(tile) + _slot_offset(pid) + Vector3(0, 0.1, 0)

func _move_pawn_to(pid: String, tile: int) -> void:
	var old: int = int(_pawn_tiles.get(pid, -1))
	if old == tile:
		return
	_pawn_tiles[pid] = tile
	var pawn: Node3D = _pawns[pid]
	if old == -1:
		pawn.position = _pawn_ground_position(pid, tile)
		return
	var path: Array = []
	if _queued_paths.has(pid) and int((_queued_paths[pid] as Array).back()) == tile:
		path = _queued_paths[pid]
		_queued_paths.erase(pid)
	else:
		var forward := posmod(tile - old, TileCatalog.tile_count())
		if forward >= 1 and forward <= MAX_WALK_STEPS:
			for i in range(1, forward + 1):
				path.append(posmod(old + i, TileCatalog.tile_count()))
		else:
			path = [tile]
	_pawn_direct_ms[pid] = Time.get_ticks_msec()
	_walk(pid, path)

## PLAYER_MOVED public event: replay the exact server path even if the snapshot already moved the pawn.
func queue_path(pid: String, path: Array) -> void:
	if path.is_empty() or not _pawns.has(pid):
		return
	var last := int(path.back())
	if int(_pawn_tiles.get(pid, -1)) == last and path.size() > 1 and Time.get_ticks_msec() - int(_pawn_direct_ms.get(pid, -100000)) < 1500:
		_kill_tween(pid)
		_pawns[pid].position = _pawn_ground_position(pid, int(path[0]))
		_walk(pid, path.slice(1))
	else:
		_queued_paths[pid] = path

func hold_pawn(pid: String, held: bool) -> void:
	if held:
		_held[pid] = true
		if _pawns.has(pid):
			_pawns[pid].visible = false
	else:
		_held.erase(pid)

func release_pawn(pid: String, tile: int) -> void:
	_held.erase(pid)
	if not _pawns.has(pid):
		return
	_kill_tween(pid)
	_pawn_tiles[pid] = tile
	_pawns[pid].position = _pawn_ground_position(pid, tile)
	_pawns[pid].visible = true

func _kill_tween(pid: String) -> void:
	var tw: Tween = _pawn_tweens.get(pid, null)
	if tw and tw.is_valid():
		tw.kill()
	_pawn_tweens.erase(pid)

func _walk(pid: String, path: Array) -> void:
	_kill_tween(pid)
	var pawn: Node3D = _pawns[pid]
	var body := pawn.get_node_or_null("Body") as Node3D
	var step_time := 0.07 if QualitySettings.reduced_motion else 0.22
	var tween := create_tween()
	_pawn_tweens[pid] = tween
	var current_tile := -1
	for step in path:
		var tile := int(step)
		var target := _pawn_ground_position(pid, tile)
		tween.tween_property(pawn, "position", target, step_time).set_trans(Tween.TRANS_SINE)
		if body and not QualitySettings.reduced_motion:
			tween.parallel().tween_property(body, "position:y", 0.45, step_time * 0.5).set_ease(Tween.EASE_OUT)
			tween.tween_property(body, "position:y", 0.0, step_time * 0.5).set_ease(Tween.EASE_IN)
		current_tile = tile
	var final_tile := current_tile
	tween.tween_callback(func(): pawn_arrived.emit(pid, final_tile))

func get_pawn_position(pid: String) -> Vector3:
	return _pawns[pid].global_position if _pawns.has(pid) else Vector3.ZERO

func floating_text(tile: int, text: String, color: Color) -> void:
	var l := Label3D.new()
	l.text = text
	l.font_size = 40
	l.pixel_size = 0.008
	l.modulate = color
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	l.outline_size = 12
	l.position = get_tile_world_position(tile) + Vector3(0, 2.2, 0)
	add_child(l)
	if QualitySettings.reduced_motion:
		get_tree().create_timer(1.6).timeout.connect(l.queue_free)
		return
	var tw := create_tween()
	tw.tween_property(l, "position:y", l.position.y + 1.6, 1.4)
	tw.parallel().tween_property(l, "modulate:a", 0.0, 1.4)
	tw.tween_callback(l.queue_free)

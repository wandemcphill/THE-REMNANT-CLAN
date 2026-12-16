class_name LudoBoard3D
extends Node3D
## Genuine 3D Ludo board builder using beveled meshes, distinct coloured paths,
## sunken home bases, central triangular finishing mosaic, and toggleable safe-square stars.

var _table_mat: StandardMaterial3D
var _frame_mat: StandardMaterial3D
var _trim_mat: StandardMaterial3D
var _board_bed_mat: StandardMaterial3D
var _tile_light_mat: StandardMaterial3D
var _tile_alt_mat: StandardMaterial3D
var _color_mats: Dictionary = {} # PlayerColor -> StandardMaterial3D
var _color_soft_mats: Dictionary = {} # PlayerColor -> lighter tint for base courtyards
var _star_mat: StandardMaterial3D

var _safe_star_nodes: Array[Node3D] = []
var _built: bool = false


func _ready() -> void:
	if not _built:
		build_board()


func build_board() -> void:
	if _built:
		return
	_built = true

	_init_materials()
	_build_table_and_frame()
	_build_home_bases()
	_build_outer_track()
	_build_home_lanes()
	_build_center_home_mosaic()
	apply_theme(LudoThemes.get_theme(GameState.selected_theme_id))


func _init_materials() -> void:
	_table_mat = StandardMaterial3D.new()
	_table_mat.roughness = 0.78

	_frame_mat = StandardMaterial3D.new()
	_trim_mat = StandardMaterial3D.new()
	_trim_mat.metallic = 0.65
	_trim_mat.roughness = 0.28

	_board_bed_mat = StandardMaterial3D.new()
	_tile_light_mat = StandardMaterial3D.new()
	_tile_alt_mat = StandardMaterial3D.new()

	_star_mat = StandardMaterial3D.new()
	_star_mat.metallic = 0.55
	_star_mat.roughness = 0.25

	for col in [LudoTypes.PlayerColor.RED, LudoTypes.PlayerColor.GREEN, LudoTypes.PlayerColor.YELLOW, LudoTypes.PlayerColor.BLUE]:
		var m := StandardMaterial3D.new()
		m.roughness = 0.35
		m.metallic = 0.08
		_color_mats[col] = m

		var ms := StandardMaterial3D.new()
		ms.roughness = 0.42
		ms.metallic = 0.04
		_color_soft_mats[col] = ms


func _build_table_and_frame() -> void:
	var ts: float = LudoBoardCoords.TILE_SIZE
	var board_span: float = 15.0 * ts # 12.75 units

	# Tabletop slab
	var table := MeshInstance3D.new()
	var table_mesh := BoxMesh.new()
	table_mesh.size = Vector3(36.0, 0.4, 36.0)
	table.mesh = table_mesh
	table.material_override = _table_mat
	table.position = Vector3(0.0, -0.35, 0.0)
	add_child(table)

	# Solid outer frame base
	var frame := MeshInstance3D.new()
	var frame_mesh := BoxMesh.new()
	frame_mesh.size = Vector3(board_span + 1.1, 0.34, board_span + 1.1)
	frame.mesh = frame_mesh
	frame.material_override = _frame_mat
	frame.position = Vector3(0.0, 0.0, 0.0)
	add_child(frame)

	# Raised decorative border rails (4 sides)
	var rail_h: float = 0.22
	var rail_w: float = 0.42
	var half_span: float = board_span * 0.5 + rail_w * 0.5 + 0.06
	var rails: Array = [
		[Vector3(0, 0.16, -half_span), Vector3(board_span + rail_w * 2.0 + 0.12, rail_h, rail_w)],
		[Vector3(0, 0.16, half_span), Vector3(board_span + rail_w * 2.0 + 0.12, rail_h, rail_w)],
		[Vector3(-half_span, 0.16, 0), Vector3(rail_w, rail_h, board_span + 0.12)],
		[Vector3(half_span, 0.16, 0), Vector3(rail_w, rail_h, board_span + 0.12)],
	]
	for r in rails:
		var rail := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = r[1]
		rail.mesh = bm
		rail.material_override = _frame_mat
		rail.position = r[0]
		add_child(rail)

	# Thin metallic inner inlay trim around the 15x15 field
	var trim_half: float = board_span * 0.5 + 0.04
	var trim_specs: Array = [
		[Vector3(0, 0.21, -trim_half), Vector3(board_span + 0.12, 0.05, 0.06)],
		[Vector3(0, 0.21, trim_half), Vector3(board_span + 0.12, 0.05, 0.06)],
		[Vector3(-trim_half, 0.21, 0), Vector3(0.06, 0.05, board_span + 0.12)],
		[Vector3(trim_half, 0.21, 0), Vector3(0.06, 0.05, board_span + 0.12)],
	]
	for tr in trim_specs:
		var t_mesh := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = tr[1]
		t_mesh.mesh = bm
		t_mesh.material_override = _trim_mat
		t_mesh.position = tr[0]
		add_child(t_mesh)

	# Recessed board bed underneath tiles
	var bed := MeshInstance3D.new()
	var bed_mesh := BoxMesh.new()
	bed_mesh.size = Vector3(board_span, 0.18, board_span)
	bed.mesh = bed_mesh
	bed.material_override = _board_bed_mat
	bed.position = Vector3(0.0, 0.09, 0.0)
	add_child(bed)


func _build_home_bases() -> void:
	var ts: float = LudoBoardCoords.TILE_SIZE
	# Quadrant centres in grid coords (each base covers 6x6 cells: 0..5 or 9..14)
	var base_centers: Dictionary = {
		LudoTypes.PlayerColor.RED: Vector2(2.5, 2.5),
		LudoTypes.PlayerColor.GREEN: Vector2(11.5, 2.5),
		LudoTypes.PlayerColor.YELLOW: Vector2(11.5, 11.5),
		LudoTypes.PlayerColor.BLUE: Vector2(2.5, 11.5),
	}

	for col in base_centers.keys():
		var center_w: Vector3 = LudoBoardCoords.grid_to_world(base_centers[col], 0.20)

		# Coloured 6x6 yard block
		var yard := MeshInstance3D.new()
		var ym := BoxMesh.new()
		ym.size = Vector3(6.0 * ts - 0.08, 0.09, 6.0 * ts - 0.08)
		yard.mesh = ym
		yard.material_override = _color_mats[col]
		yard.position = center_w
		add_child(yard)

		# Crisp inner ivory courtyard panel
		var inner := MeshInstance3D.new()
		var im := BoxMesh.new()
		im.size = Vector3(4.1 * ts, 0.05, 4.1 * ts)
		inner.mesh = im
		inner.material_override = _tile_light_mat
		inner.position = center_w + Vector3(0.0, 0.045, 0.0)
		add_child(inner)

		# 4 circular recessed token pads
		var slots: Array = LudoBoardCoords.BASE_SLOTS_GRID[col]
		for slot_g in slots:
			var pad_w: Vector3 = LudoBoardCoords.grid_to_world(slot_g, 0.265)
			var pad := MeshInstance3D.new()
			var pm := CylinderMesh.new()
			pm.top_radius = 0.34
			pm.bottom_radius = 0.36
			pm.height = 0.03
			pm.radial_segments = 20
			pad.mesh = pm
			pad.material_override = _color_soft_mats[col]
			pad.position = pad_w
			add_child(pad)


func _build_outer_track() -> void:
	var ts: float = LudoBoardCoords.TILE_SIZE
	var start_colors: Dictionary = {
		0: LudoTypes.PlayerColor.RED,
		13: LudoTypes.PlayerColor.GREEN,
		26: LudoTypes.PlayerColor.YELLOW,
		39: LudoTypes.PlayerColor.BLUE,
	}
	var star_indices: Array[int] = [0, 8, 13, 21, 26, 34, 39, 47]

	for i in range(LudoBoardCoords.OUTER_TRACK_GRID.size()):
		var g: Vector2i = LudoBoardCoords.OUTER_TRACK_GRID[i]
		var wpos: Vector3 = LudoBoardCoords.grid_i_to_world(g, 0.195)

		var tile := MeshInstance3D.new()
		var tm := BoxMesh.new()
		tm.size = Vector3(ts - 0.07, 0.06, ts - 0.07)
		tile.mesh = tm
		if start_colors.has(i):
			tile.material_override = _color_mats[start_colors[i]]
		else:
			tile.material_override = _tile_light_mat if (i % 2 == 0) else _tile_alt_mat
		tile.position = wpos
		add_child(tile)

		# Raised star emblem on Classic safe squares (toggled by set_safe_squares_visible)
		if star_indices.has(i):
			var star_node := _create_star_emblem()
			star_node.position = wpos + Vector3(0.0, 0.035, 0.0)
			add_child(star_node)
			_safe_star_nodes.append(star_node)


func _create_star_emblem() -> Node3D:
	var holder := Node3D.new()
	# Two crossed thin diamond plates form a crisp 8-point geometric star
	for rot_deg in [0.0, 45.0]:
		var plate := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.32, 0.02, 0.32)
		plate.mesh = bm
		plate.material_override = _star_mat
		plate.rotation_degrees.y = rot_deg
		holder.add_child(plate)
	return holder


func _build_home_lanes() -> void:
	var ts: float = LudoBoardCoords.TILE_SIZE
	for col in LudoBoardCoords.HOME_LANE_GRID.keys():
		var lane: Array = LudoBoardCoords.HOME_LANE_GRID[col]
		for g in lane:
			var wpos: Vector3 = LudoBoardCoords.grid_i_to_world(g, 0.20)
			var tile := MeshInstance3D.new()
			var tm := BoxMesh.new()
			tm.size = Vector3(ts - 0.07, 0.065, ts - 0.07)
			tile.mesh = tm
			tile.material_override = _color_mats[col]
			tile.position = wpos
			add_child(tile)


func _build_center_home_mosaic() -> void:
	var ts: float = LudoBoardCoords.TILE_SIZE
	var half: float = 1.5 * ts - 0.03 # Center 3x3 spans grid 5.5..8.5 -> +/- 1.5*ts
	var y_top: float = 0.235
	var y_bot: float = 0.16

	# Four triangular wedges meeting cleanly at (0, 0):
	# RED = Left (-X), GREEN = Top (-Z), YELLOW = Right (+X), BLUE = Bottom (+Z)
	var wedges: Dictionary = {
		LudoTypes.PlayerColor.RED: [Vector2(-half, -half), Vector2(0.0, 0.0), Vector2(-half, half)],
		LudoTypes.PlayerColor.GREEN: [Vector2(-half, -half), Vector2(half, -half), Vector2(0.0, 0.0)],
		LudoTypes.PlayerColor.YELLOW: [Vector2(half, -half), Vector2(half, half), Vector2(0.0, 0.0)],
		LudoTypes.PlayerColor.BLUE: [Vector2(half, half), Vector2(-half, half), Vector2(0.0, 0.0)],
	}

	for col in wedges.keys():
		var pts: Array = wedges[col]
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var v0 := Vector3(pts[0].x, y_top, pts[0].y)
		var v1 := Vector3(pts[1].x, y_top, pts[1].y)
		var v2 := Vector3(pts[2].x, y_top, pts[2].y)
		st.set_normal(Vector3.UP)
		st.add_vertex(v0)
		st.add_vertex(v1)
		st.add_vertex(v2)
		# Slight side bevel skirts
		var b0 := Vector3(pts[0].x, y_bot, pts[0].y)
		var b1 := Vector3(pts[1].x, y_bot, pts[1].y)
		var b2 := Vector3(pts[2].x, y_bot, pts[2].y)
		for edge in [[v0, v1, b1, b0], [v1, v2, b2, b1], [v2, v0, b0, b2]]:
			st.add_vertex(edge[0])
			st.add_vertex(edge[2])
			st.add_vertex(edge[1])
			st.add_vertex(edge[0])
			st.add_vertex(edge[3])
			st.add_vertex(edge[2])
		st.generate_normals()

		var mi := MeshInstance3D.new()
		mi.mesh = st.commit()
		mi.material_override = _color_mats[col]
		add_child(mi)

	# Central subtle metallic crown medallion
	var med := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.24
	cm.bottom_radius = 0.28
	cm.height = 0.04
	cm.radial_segments = 24
	med.mesh = cm
	med.material_override = _trim_mat
	med.position = Vector3(0.0, y_top + 0.015, 0.0)
	add_child(med)


func set_safe_squares_visible(show_safe: bool) -> void:
	for s in _safe_star_nodes:
		s.visible = show_safe


func apply_theme(theme: Dictionary) -> void:
	if not _built:
		return
	_table_mat.albedo_color = theme["table_color"]
	_frame_mat.albedo_color = theme["frame_color"]
	_frame_mat.metallic = theme["frame_metallic"]
	_frame_mat.roughness = theme["frame_roughness"]
	_trim_mat.albedo_color = theme["accent_gold"]
	_star_mat.albedo_color = theme["accent_gold"]

	_board_bed_mat.albedo_color = theme["board_base_color"].darkened(0.24)
	_board_bed_mat.roughness = theme["board_roughness"]
	_tile_light_mat.albedo_color = theme["tile_color"]
	_tile_light_mat.roughness = theme["board_roughness"]
	_tile_alt_mat.albedo_color = theme["tile_alt_color"]
	_tile_alt_mat.roughness = theme["board_roughness"]

	for col in _color_mats.keys():
		var c: Color = LudoThemes.get_player_color(theme, col)
		_color_mats[col].albedo_color = c
		_color_soft_mats[col].albedo_color = c.lightened(0.28)

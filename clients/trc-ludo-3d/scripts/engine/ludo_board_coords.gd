class_name LudoBoardCoords
extends RefCounted
## Pure mathematical coordinate mapping for the traditional 15x15 Ludo board.
## Maps logical track indices, home lanes, base slots, and finishing areas to
## 2D grid coordinates (0..14, 0..14) and 3D world positions.

# 52 clockwise outer track squares in (col, row) grid coordinates (0..14)
const OUTER_TRACK_GRID: Array[Vector2i] = [
	# 0..4: Red arm top (moving right) - Red starts at 0 (1, 6)
	Vector2i(1, 6), Vector2i(2, 6), Vector2i(3, 6), Vector2i(4, 6), Vector2i(5, 6),
	# 5..10: Green arm left (moving up)
	Vector2i(6, 5), Vector2i(6, 4), Vector2i(6, 3), Vector2i(6, 2), Vector2i(6, 1), Vector2i(6, 0),
	# 11: Top centre
	Vector2i(7, 0),
	# 12..17: Green arm right (moving down) - Green starts at 13 (8, 1)
	Vector2i(8, 0), Vector2i(8, 1), Vector2i(8, 2), Vector2i(8, 3), Vector2i(8, 4), Vector2i(8, 5),
	# 18..23: Yellow arm top (moving right)
	Vector2i(9, 6), Vector2i(10, 6), Vector2i(11, 6), Vector2i(12, 6), Vector2i(13, 6), Vector2i(14, 6),
	# 24: Right centre
	Vector2i(14, 7),
	# 25..30: Yellow arm bottom (moving left) - Yellow starts at 26 (13, 8)
	Vector2i(14, 8), Vector2i(13, 8), Vector2i(12, 8), Vector2i(11, 8), Vector2i(10, 8), Vector2i(9, 8),
	# 31..36: Blue arm right (moving down)
	Vector2i(8, 9), Vector2i(8, 10), Vector2i(8, 11), Vector2i(8, 12), Vector2i(8, 13), Vector2i(8, 14),
	# 37: Bottom centre
	Vector2i(7, 14),
	# 38..43: Blue arm left (moving up) - Blue starts at 39 (6, 13)
	Vector2i(6, 14), Vector2i(6, 13), Vector2i(6, 12), Vector2i(6, 11), Vector2i(6, 10), Vector2i(6, 9),
	# 44..49: Red arm bottom (moving left)
	Vector2i(5, 8), Vector2i(4, 8), Vector2i(3, 8), Vector2i(2, 8), Vector2i(1, 8), Vector2i(0, 8),
	# 50: Left centre (Red home entry turn)
	Vector2i(0, 7),
	# 51: Top-left edge before Red start
	Vector2i(0, 6),
]

# Starting outer track index for each player colour
const START_TRACK_INDEX: Dictionary = {
	LudoTypes.PlayerColor.RED: 0,
	LudoTypes.PlayerColor.GREEN: 13,
	LudoTypes.PlayerColor.YELLOW: 26,
	LudoTypes.PlayerColor.BLUE: 39,
}

# 5 coloured home-lane squares (progress 51..55) for each player
const HOME_LANE_GRID: Dictionary = {
	LudoTypes.PlayerColor.RED: [
		Vector2i(1, 7), Vector2i(2, 7), Vector2i(3, 7), Vector2i(4, 7), Vector2i(5, 7),
	],
	LudoTypes.PlayerColor.GREEN: [
		Vector2i(7, 1), Vector2i(7, 2), Vector2i(7, 3), Vector2i(7, 4), Vector2i(7, 5),
	],
	LudoTypes.PlayerColor.YELLOW: [
		Vector2i(13, 7), Vector2i(12, 7), Vector2i(11, 7), Vector2i(10, 7), Vector2i(9, 7),
	],
	LudoTypes.PlayerColor.BLUE: [
		Vector2i(7, 13), Vector2i(7, 12), Vector2i(7, 11), Vector2i(7, 10), Vector2i(7, 9),
	],
}

# 4 base token pad positions in continuous grid space (0..14) per player
const BASE_SLOTS_GRID: Dictionary = {
	LudoTypes.PlayerColor.RED: [
		Vector2(1.75, 1.75), Vector2(3.25, 1.75), Vector2(1.75, 3.25), Vector2(3.25, 3.25),
	],
	LudoTypes.PlayerColor.GREEN: [
		Vector2(10.75, 1.75), Vector2(12.25, 1.75), Vector2(10.75, 3.25), Vector2(12.25, 3.25),
	],
	LudoTypes.PlayerColor.YELLOW: [
		Vector2(10.75, 10.75), Vector2(12.25, 10.75), Vector2(10.75, 12.25), Vector2(12.25, 12.25),
	],
	LudoTypes.PlayerColor.BLUE: [
		Vector2(1.75, 10.75), Vector2(3.25, 10.75), Vector2(1.75, 12.25), Vector2(3.25, 12.25),
	],
}

# 4 finishing slots inside each player's central home triangle (continuous grid coords)
const HOME_FINISH_SLOTS_GRID: Dictionary = {
	LudoTypes.PlayerColor.RED: [
		Vector2(6.05, 6.55), Vector2(6.05, 7.45), Vector2(6.48, 6.78), Vector2(6.48, 7.22),
	],
	LudoTypes.PlayerColor.GREEN: [
		Vector2(6.55, 6.05), Vector2(7.45, 6.05), Vector2(6.78, 6.48), Vector2(7.22, 6.48),
	],
	LudoTypes.PlayerColor.YELLOW: [
		Vector2(7.95, 6.55), Vector2(7.95, 7.45), Vector2(7.52, 6.78), Vector2(7.52, 7.22),
	],
	LudoTypes.PlayerColor.BLUE: [
		Vector2(6.55, 7.95), Vector2(7.45, 7.95), Vector2(6.78, 7.52), Vector2(7.22, 7.52),
	],
}

const TILE_SIZE: float = 0.85
const BOARD_SURFACE_Y: float = 0.22


static func get_outer_track_index(color: int, progress: int) -> int:
	if progress < 0 or progress >= LudoTypes.HOME_LANE_START_PROGRESS:
		return -1
	var start_idx: int = START_TRACK_INDEX[color]
	return (start_idx + progress) % LudoTypes.OUTER_TRACK_LENGTH


static func grid_to_world(grid_pos: Vector2, y: float = BOARD_SURFACE_Y) -> Vector3:
	# Grid 0..14 centered at (7.0, 7.0)
	var wx: float = (grid_pos.x - 7.0) * TILE_SIZE
	var wz: float = (grid_pos.y - 7.0) * TILE_SIZE
	return Vector3(wx, y, wz)


static func grid_i_to_world(grid_pos: Vector2i, y: float = BOARD_SURFACE_Y) -> Vector3:
	return grid_to_world(Vector2(float(grid_pos.x), float(grid_pos.y)), y)


static func get_token_world_pos(color: int, token_index: int, progress: int, stack_index: int = 0, stack_count: int = 1) -> Vector3:
	var base_pos: Vector3
	if progress == LudoTypes.BASE_PROGRESS:
		var slots: Array = BASE_SLOTS_GRID[color]
		var g: Vector2 = slots[token_index % slots.size()]
		base_pos = grid_to_world(g, BOARD_SURFACE_Y + 0.04)
	elif progress == LudoTypes.HOME_FINISH_PROGRESS:
		var fslots: Array = HOME_FINISH_SLOTS_GRID[color]
		var fg: Vector2 = fslots[token_index % fslots.size()]
		return grid_to_world(fg, BOARD_SURFACE_Y + 0.04)
	elif progress >= LudoTypes.HOME_LANE_START_PROGRESS:
		var lane: Array = HOME_LANE_GRID[color]
		var lane_idx: int = clampi(progress - LudoTypes.HOME_LANE_START_PROGRESS, 0, lane.size() - 1)
		base_pos = grid_i_to_world(lane[lane_idx], BOARD_SURFACE_Y)
	else:
		var outer_idx: int = get_outer_track_index(color, progress)
		base_pos = grid_i_to_world(OUTER_TRACK_GRID[outer_idx], BOARD_SURFACE_Y)

	# Fan out stacked tokens cleanly inside the square
	if stack_count > 1 and progress >= 0 and progress < LudoTypes.HOME_FINISH_PROGRESS:
		var angle: float = TAU * float(stack_index) / float(stack_count) + PI * 0.25
		var radius: float = 0.17 if stack_count == 2 else 0.21
		base_pos.x += cos(angle) * radius
		base_pos.z += sin(angle) * radius
	return base_pos


static func get_step_world_path(color: int, token_index: int, from_progress: int, to_progress: int) -> Array[Vector3]:
	var pts: Array[Vector3] = []
	if from_progress == LudoTypes.BASE_PROGRESS and to_progress == 0:
		pts.append(get_token_world_pos(color, token_index, 0))
		return pts
	if to_progress <= from_progress:
		pts.append(get_token_world_pos(color, token_index, to_progress))
		return pts
	for p in range(from_progress + 1, to_progress + 1):
		pts.append(get_token_world_pos(color, token_index, p))
	return pts

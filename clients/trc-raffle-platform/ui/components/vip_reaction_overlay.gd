class_name VIPReactionOverlay
extends Control
## Floating HUD emoji reaction burst layer for the VIP Spectator Lounge & Spectator HUD.
## Purely presentational: never modifies raffle outcomes, ticket ledgers, or wheel state.

const REACTION_CHOICES: Array[Array] = [
	["🔥", "Fire", Color("#F59E0B")],
	["👏", "Clap", Color("#F2D272")],
	["💎", "VIP Gem", Color("#38BDF8")],
	["🎉", "Celebrate", Color("#24C17E")],
]

const MAX_ACTIVE_BURSTS := 28

var _active_bursts: Array[Dictionary] = []
var _spawn_seq: int = 0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func spawn_reaction_burst(emoji: String, accent: Color = TRCTheme.COL_GOLD_LIGHT, count: int = 4) -> void:
	## Spawns floating emoji reaction badges drifting upward over the broadcast view.
	var actual_count: int = 1 if AppConfig.reduced_motion else clampi(count, 1, 6)
	var vp_sz: Vector2 = size
	if vp_sz.x < 100.0:
		vp_sz = get_viewport_rect().size

	for i in range(actual_count):
		if _active_bursts.size() >= MAX_ACTIVE_BURSTS:
			var oldest: Dictionary = _active_bursts.pop_front()
			var old_node: Variant = oldest.get("node", null)
			if old_node is Control and is_instance_valid(old_node):
				old_node.queue_free()

		_spawn_seq += 1
		var pill := PanelContainer.new()
		pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var sb := TRCTheme.make_stylebox(Color(0.03, 0.06, 0.14, 0.86), accent, 1, 14, 10, 4)
		pill.add_theme_stylebox_override("panel", sb)

		var lbl := Label.new()
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		lbl.text = emoji
		lbl.add_theme_font_override("font", TRCTheme.get_bold_font())
		lbl.add_theme_font_size_override("font_size", 24 if i == 0 else 20)
		lbl.add_theme_color_override("font_color", accent)
		pill.add_child(lbl)
		add_child(pill)

		# Spread around the right-center VIP area without blocking top-left menus
		var spread_x: float = float(((_spawn_seq * 73) % 240) - 120)
		var base_x: float = clampf(vp_sz.x * 0.68 + spread_x, 80.0, maxf(120.0, vp_sz.x - 96.0))
		var base_y: float = clampf(vp_sz.y * 0.62 + float(i * 18), 120.0, maxf(180.0, vp_sz.y - 160.0))
		pill.position = Vector2(base_x, base_y)

		_active_bursts.append({
			"node": pill,
			"age": 0.0,
			"lifetime": 1.35 if AppConfig.reduced_motion else (1.75 + float(i) * 0.18),
			"base_x": base_x,
			"base_y": base_y,
			"speed_y": 0.0 if AppConfig.reduced_motion else (86.0 + float((_spawn_seq * 19) % 45)),
			"sway_amp": 0.0 if AppConfig.reduced_motion else (14.0 + float((_spawn_seq * 11) % 16)),
			"sway_freq": 2.4 + float((_spawn_seq * 7) % 10) * 0.15,
			"phase": float(_spawn_seq) * 0.9,
		})


func _process(delta: float) -> void:
	if _active_bursts.is_empty():
		return
	var idx: int = _active_bursts.size() - 1
	while idx >= 0:
		var item: Dictionary = _active_bursts[idx]
		var node_v: Variant = item.get("node", null)
		if not (node_v is Control) or not is_instance_valid(node_v):
			_active_bursts.remove_at(idx)
			idx -= 1
			continue

		var ctrl: Control = node_v as Control
		var age: float = float(item.get("age", 0.0)) + delta
		var life: float = float(item.get("lifetime", 1.8))
		item["age"] = age
		if age >= life:
			ctrl.queue_free()
			_active_bursts.remove_at(idx)
			idx -= 1
			continue

		var t: float = clampf(age / life, 0.0, 1.0)
		var base_x: float = float(item.get("base_x", 0.0))
		var base_y: float = float(item.get("base_y", 0.0))
		var speed_y: float = float(item.get("speed_y", 90.0))
		var sway_amp: float = float(item.get("sway_amp", 16.0))
		var sway_freq: float = float(item.get("sway_freq", 2.5))
		var phase: float = float(item.get("phase", 0.0))

		ctrl.position = Vector2(
			base_x + sin(age * sway_freq + phase) * sway_amp,
			base_y - speed_y * age
		)
		var alpha: float = 1.0
		if t < 0.12:
			alpha = t / 0.12
		elif t > 0.65:
			alpha = 1.0 - ((t - 0.65) / 0.35)
		ctrl.modulate.a = clampf(alpha, 0.0, 1.0)
		idx -= 1

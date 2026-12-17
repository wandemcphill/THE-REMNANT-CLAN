class_name BroadcastController
extends Node3D
## Upgraded 3D Television Broadcast Studio Controller.
## Manages studio lighting moods, volumetric spotlight beams, animated LED floor shader,
## central 3D LED display wall, deterministic 3D wheel with winning-peg camera punch,
## 3D host avatar, multi-stage pyrotechnic spark fountains, confetti bursts, and gift shout-out sparks.

@onready var camera_controller: CameraController = $BroadcastCameras
@onready var wheel_controller: WheelController = $RaffleWheel
@onready var host_controller: CharacterController = $HostAnchor
@onready var reveal_controller: WinnerRevealController = $WinnerRevealController

@onready var key_light: DirectionalLight3D = $StudioLighting/KeyLight
@onready var spot_left: SpotLight3D = $StudioLighting/MovingSpotLeft
@onready var spot_right: SpotLight3D = $StudioLighting/MovingSpotRight
@onready var winner_spot: SpotLight3D = $StudioLighting/WinnerSpotlight
@onready var beam_left: MeshInstance3D = $StudioLighting/MovingSpotLeft/SpotBeamLeft
@onready var beam_right: MeshInstance3D = $StudioLighting/MovingSpotRight/SpotBeamRight
@onready var beam_winner: MeshInstance3D = $StudioLighting/WinnerSpotlight/SpotBeamWinner
@onready var led_floor_mesh: MeshInstance3D = $StageLEDFloorGlow

@onready var led_title_lbl: Label = $LEDViewport/LEDRoot/VBox/TitleLabel
@onready var led_main_lbl: Label = $LEDViewport/LEDRoot/VBox/MainLabel
@onready var led_sub_lbl: Label = $LEDViewport/LEDRoot/VBox/SubLabel
@onready var led_screen_mesh: MeshInstance3D = $CentralLEDDisplay

@onready var spark_fountain_outer_l: CPUParticles3D = $CelebrationFX/SparkFountainOuterL
@onready var spark_fountain_inner_l: CPUParticles3D = $CelebrationFX/SparkFountainInnerL
@onready var spark_fountain_inner_r: CPUParticles3D = $CelebrationFX/SparkFountainInnerR
@onready var spark_fountain_outer_r: CPUParticles3D = $CelebrationFX/SparkFountainOuterR
@onready var confetti_shower: CPUParticles3D = $CelebrationFX/ConfettiShower
@onready var confetti_cannon: CPUParticles3D = $CelebrationFX/ConfettiCannonCenter
@onready var gift_burst_fx: CPUParticles3D = $CelebrationFX/HostGiftBurst
@onready var vip_reaction_fx: CPUParticles3D = $CelebrationFX/VIPReactionBurst3D

var _spot_time: float = 0.0
var _mood: String = "broadcast"


func _ready() -> void:
	reveal_controller.bind_studio(self)
	_bind_led_viewport_texture()
	set_lighting_mood("broadcast")
	set_led_content(
		"THE REMNANT CLAN (TRC) STUDIO A  •  LAGOS",
		"PRIME-TIME 1,000 TRC DAILY DRAW",
		"LIVE BROADCAST  •  BACKEND-VERIFIED OUTCOMES"
	)
	if wheel_controller != null:
		wheel_controller.winning_peg_locked.connect(_on_winning_peg_locked)
	RaffleManager.reveal_sequence_requested.connect(_on_reveal_requested)
	RaffleManager.celebration_requested.connect(_on_celebration_requested)
	ApplicationState.gift_event_received.connect(_on_gift_received)
	AppConfig.graphics_quality_changed.connect(_on_graphics_quality_changed)
	_on_graphics_quality_changed(AppConfig.graphics_quality)


func _bind_led_viewport_texture() -> void:
	var vp: SubViewport = get_node_or_null("LEDViewport") as SubViewport
	if vp == null or led_screen_mesh == null:
		return
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_texture = vp.get_texture()
	mat.emission_enabled = true
	mat.emission_texture = vp.get_texture()
	mat.emission_energy_multiplier = 1.05
	led_screen_mesh.material_override = mat


func _process(delta: float) -> void:
	if AppConfig.reduced_motion:
		return
	_spot_time += delta
	if spot_left != null:
		spot_left.rotation.y = deg_to_rad(-24.0 + sin(_spot_time * 0.72) * 15.0)
	if spot_right != null:
		spot_right.rotation.y = deg_to_rad(24.0 + cos(_spot_time * 0.66) * 15.0)


func switch_camera(preset_id: String, instant: bool = false) -> void:
	if camera_controller != null:
		camera_controller.switch_to_preset(preset_id, instant)


func set_host_state(state_name: String) -> void:
	if host_controller != null:
		host_controller.set_host_state_by_name(state_name)


func spin_wheel_deterministic(backend_result: Dictionary) -> bool:
	if wheel_controller == null:
		return false
	var started: bool = wheel_controller.spin_to_backend_result(backend_result)
	if started:
		AudioController.play_voice("wheel_spinning")
	return started


func set_led_content(kicker: String, headline: String, subline: String) -> void:
	if led_title_lbl != null:
		led_title_lbl.text = kicker
	if led_main_lbl != null:
		led_main_lbl.text = headline
	if led_sub_lbl != null:
		led_sub_lbl.text = subline


func set_lighting_mood(mood: String) -> void:
	_mood = mood
	var left_col := Color(0.95, 0.80, 0.42)
	var right_col := Color(0.32, 0.72, 1.0)
	var floor_ring := Color(0.84, 0.69, 0.24)
	var floor_acc := Color(0.22, 0.74, 0.97)
	var floor_speed: float = 1.6
	var beam_int: float = 0.14

	match mood:
		"suspense":
			if key_light != null:
				key_light.light_energy = 0.30
			left_col = Color(0.24, 0.52, 0.98)
			right_col = Color(0.24, 0.52, 0.98)
			floor_ring = Color(0.22, 0.52, 0.96)
			floor_acc = Color(0.84, 0.69, 0.24)
			floor_speed = 2.8
			beam_int = 0.18
			if winner_spot != null:
				winner_spot.light_energy = 1.65
		"reveal":
			if key_light != null:
				key_light.light_energy = 0.58
			left_col = Color(0.98, 0.82, 0.36)
			right_col = Color(0.98, 0.82, 0.36)
			floor_ring = Color(0.98, 0.84, 0.42)
			floor_acc = Color(1.0, 0.96, 0.82)
			floor_speed = 3.4
			beam_int = 0.22
			if winner_spot != null:
				winner_spot.light_energy = 2.3
		"celebration":
			if key_light != null:
				key_light.light_energy = 0.95
			left_col = Color(1.0, 0.85, 0.42)
			right_col = Color(0.32, 0.82, 1.0)
			floor_ring = Color(0.98, 0.82, 0.35)
			floor_acc = Color(0.24, 0.85, 0.65)
			floor_speed = 4.2
			beam_int = 0.24
			if winner_spot != null:
				winner_spot.light_energy = 2.4
		_:
			if key_light != null:
				key_light.light_energy = 0.88
			if winner_spot != null:
				winner_spot.light_energy = 1.15

	if spot_left != null:
		spot_left.light_color = left_col
	if spot_right != null:
		spot_right.light_color = right_col
	_update_beam_shader(beam_left, left_col, beam_int)
	_update_beam_shader(beam_right, right_col, beam_int)
	_update_beam_shader(beam_winner, Color(1.0, 0.90, 0.60), beam_int * 1.15)

	if led_floor_mesh != null and led_floor_mesh.material_override is ShaderMaterial:
		var sm: ShaderMaterial = led_floor_mesh.material_override as ShaderMaterial
		sm.set_shader_parameter("ring_color", floor_ring)
		sm.set_shader_parameter("accent_color", floor_acc)
		sm.set_shader_parameter("pulse_speed", 0.0 if AppConfig.reduced_motion else floor_speed)


func _update_beam_shader(mesh: MeshInstance3D, col: Color, intensity: float) -> void:
	if mesh != null and mesh.material_override is ShaderMaterial:
		var sm: ShaderMaterial = mesh.material_override as ShaderMaterial
		sm.set_shader_parameter("beam_color", col)
		sm.set_shader_parameter("intensity", intensity)


func trigger_celebration_fx() -> void:
	# Multi-stage theatrical pyrotechnic wave: inner fountains -> outer fountains + dual confetti burst
	_fire_particle(spark_fountain_inner_l)
	_fire_particle(spark_fountain_inner_r)
	_fire_particle(confetti_cannon)
	if camera_controller != null:
		camera_controller.trigger_impact_shake(0.10, -2.5)
	_fire_delayed_outer_pyro()


func _fire_delayed_outer_pyro() -> void:
	await get_tree().create_timer(0.32).timeout
	if not is_inside_tree():
		return
	_fire_particle(spark_fountain_outer_l)
	_fire_particle(spark_fountain_outer_r)
	_fire_particle(confetti_shower)


func _fire_particle(p: CPUParticles3D) -> void:
	if p != null:
		p.emitting = false
		p.emitting = true


func trigger_vip_reaction_fx(_emoji: String = "") -> void:
	## Purely presentational 3D golden shimmer burst in the VIP Spectator Lounge.
	## Never alters raffle outcomes, ticket ledgers, or wheel state.
	_fire_particle(vip_reaction_fx)
	AudioController.play_sfx("gift_burst", 1.15)


func trigger_gift_shoutout_fx(gift: Dictionary) -> void:
	_fire_particle(gift_burst_fx)
	AudioController.play_sfx("gift_burst")
	set_host_state("GREETING")
	set_led_content(
		"SPECTATOR GIFT SHOUT-OUT (MOCK)",
		"%s  ->  %s" % [str(gift.get("gift_name", "Gold Crown")), str(gift.get("recipient_name", "Host"))],
		"Recipient ID: %s  •  Validated via TRC Event Bus" % str(gift.get("recipient_player_id", ""))
	)


func _on_winning_peg_locked(_winner_index: int) -> void:
	if camera_controller != null:
		camera_controller.trigger_impact_shake(0.14, -4.5)


func _on_reveal_requested(draw_id: String, winner_position_index: int) -> void:
	reveal_controller.start_reveal_sequence(draw_id, winner_position_index)


func _on_celebration_requested(_draw_id: String, winner_data: Dictionary) -> void:
	switch_camera("celebration")
	set_lighting_mood("celebration")
	set_host_state("CELEBRATION")
	trigger_celebration_fx()
	AudioController.play_sfx("fanfare")
	AudioController.play_sfx("cheer")
	AudioController.play_voice("winner_celebration")
	set_led_content(
		"CONGRATULATIONS  •  TRC WINNER",
		"%s  (%s)" % [str(winner_data.get("public_display_name", "Verified Winner")), str(winner_data.get("winning_ticket_id", ""))],
		"%s  •  Settlement: %s" % [
			TRCApiContracts.format_trc(int(winner_data.get("prize_amount", 0))),
			str(winner_data.get("settlement_status", "SETTLEMENT_PENDING")),
		]
	)


func _on_gift_received(gift: Dictionary) -> void:
	trigger_gift_shoutout_fx(gift)


func _on_graphics_quality_changed(level: String) -> void:
	var low_mode: bool = (level == "Low")
	if key_light != null:
		key_light.shadow_enabled = not low_mode
	if beam_left != null:
		beam_left.visible = not low_mode
	if beam_right != null:
		beam_right.visible = not low_mode
	if beam_winner != null:
		beam_winner.visible = not low_mode
	if confetti_shower != null:
		confetti_shower.amount = 36 if low_mode else (72 if level == "Medium" else 130)
	if confetti_cannon != null:
		confetti_cannon.amount = 24 if low_mode else 64
	if vip_reaction_fx != null:
		vip_reaction_fx.amount = 14 if low_mode else 32
	for f in [spark_fountain_outer_l, spark_fountain_inner_l, spark_fountain_inner_r, spark_fountain_outer_r]:
		if f != null:
			f.amount = 20 if low_mode else 48

class_name WinnerRevealController
extends Node
## Orchestrates the multi-step Cinematic Winner Reveal & Celebration sequence.
##
## Strictly separates:
## - WINNER_SELECTED
## - VERIFICATION_PENDING
## - WINNER_VERIFIED
## - SETTLEMENT_PENDING
## - PRIZE_CREDITED
## Never claims a prize has been paid merely because the 3D wheel animation finished.

signal reveal_step_changed(step_number: int, step_title: String, detail: Dictionary)
signal reveal_completed(winner_data: Dictionary)

var is_revealing: bool = false
var current_outcome: Dictionary = {}
var current_winner: Dictionary = {}

var _studio: BroadcastController = null


func bind_studio(studio: BroadcastController) -> void:
	_studio = studio


func start_reveal_sequence(draw_id: String, winner_position_index: int = 0) -> void:
	if is_revealing or _studio == null:
		return
	is_revealing = true

	# Fetch deterministic backend-supplied outcome
	current_outcome = RaffleManager.request_backend_outcome(draw_id)
	var settled_list: Variant = current_outcome.get("settled_winners", [])
	if settled_list is Array and settled_list.size() > 0:
		var clamped_pos: int = clampi(winner_position_index, 0, settled_list.size() - 1)
		var entry: Variant = settled_list[clamped_pos]
		if entry is Dictionary:
			current_winner = entry.duplicate(true)
	if current_winner.is_empty():
		current_winner = {
			"position": 1,
			"position_label": "1st Prize",
			"winner_index": int(current_outcome.get("winner_index", 0)),
			"winning_ticket_id": str(current_outcome.get("winning_ticket_id", "PENDING")),
			"public_display_name": "Awaiting Backend Verification",
			"prize_amount": 0,
			"verification_status": str(current_outcome.get("verification_status", "VERIFICATION_PENDING")),
			"settlement_status": str(current_outcome.get("settlement_status", "SETTLEMENT_PENDING")),
		}

	var draw: Dictionary = ApplicationState.get_draw_by_id(draw_id)
	var draw_title: String = str(draw.get("title", draw_id))

	# Step 1-2: Broadcast transition & dim studio lights
	reveal_step_changed.emit(1, "Entering Cinematic Reveal", {"draw_title": draw_title})
	_studio.set_lighting_mood("suspense")
	_studio.set_host_state("ANNOUNCEMENT")
	_studio.set_led_content("WINNER REVEAL", draw_title, "Backend Snapshot Verified — Preparing Wheel")
	AudioController.play_sfx("suspense")
	AudioController.play_voice("draw_opening")
	await _wait_step(0.9)
	if not is_inside_tree():
		is_revealing = false
		return

	# Step 3-4: LED activates & camera moves toward wheel
	reveal_step_changed.emit(3, "Locking Camera onto 3D Wheel", {"draw_title": draw_title})
	_studio.switch_camera("wheel_closeup")
	await _wait_step(0.7)
	if not is_inside_tree():
		is_revealing = false
		return

	# Step 5-7: Deterministic wheel spin to backend-supplied winner_index
	reveal_step_changed.emit(5, "Presenting Backend Outcome", {"winner_index": current_winner.get("winner_index", 0)})
	_studio.set_host_state("EXCITEMENT")
	var spin_payload: Dictionary = {
		"draw_id": draw_id,
		"winner_index": int(current_winner.get("winner_index", 0)),
		"winning_ticket_id": str(current_winner.get("winning_ticket_id", "")),
	}
	_studio.spin_wheel_deterministic(spin_payload)
	await _studio.wheel_controller.spin_completed
	if not is_inside_tree():
		is_revealing = false
		return

	# Step 8-12: Dramatic close-up & reveal ticket, public display name, prize position & amount
	_studio.switch_camera("winner_reveal")
	_studio.set_lighting_mood("reveal")
	AudioController.play_sfx("fanfare")
	AudioController.play_voice("suspense_buildup")
	var ticket_str: String = str(current_winner.get("winning_ticket_id", ""))
	var name_str: String = str(current_winner.get("public_display_name", ""))
	var pos_str: String = str(current_winner.get("position_label", "1st Prize"))
	var prize_str: String = TRCApiContracts.format_trc(int(current_winner.get("prize_amount", 0)))
	_studio.set_led_content(
		"%s — %s" % [pos_str.to_upper(), prize_str],
		"TICKET %s" % ticket_str,
		"Winner: %s  |  Status: %s" % [name_str, str(current_winner.get("verification_status", "VERIFIED"))]
	)
	reveal_step_changed.emit(9, "Winner Announced", current_winner)
	await _wait_step(1.1)
	if not is_inside_tree():
		is_revealing = false
		return

	# Step 13-16: Audience reactions, pyrotechnic fountains, confetti, host celebration
	_studio.switch_camera("celebration")
	_studio.set_lighting_mood("celebration")
	_studio.set_host_state("CELEBRATION")
	_studio.trigger_celebration_fx()
	AudioController.play_sfx("cheer")
	AudioController.play_voice("winner_celebration")
	reveal_step_changed.emit(15, "Celebration Active", current_winner)
	is_revealing = false
	reveal_completed.emit(current_winner)


func _wait_step(seconds: float) -> void:
	var dur: float = seconds * (0.4 if AppConfig.reduced_motion else 1.0)
	await get_tree().create_timer(dur).timeout

class_name RoomSetupController
extends Control
## Presents Public, Private, and Invite-Only room setup for Friendly, Equal Capital, and Capitalist modes.

signal room_create_requested(room_payload: Dictionary)

func submit_room_configuration(room_name: String, economy_mode: String, objective: String, player_count: int) -> void:
	room_create_requested.emit({
		"roomName": room_name,
		"economyMode": economy_mode,
		"objective": objective,
		"playerCount": clampi(player_count, 2, 6)
	})

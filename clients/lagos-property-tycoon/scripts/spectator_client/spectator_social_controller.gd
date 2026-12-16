class_name SpectatorSocialController
extends Control
## Manages Spectator Mode isolation, separated Player vs Spectator chat channels,
## and TRC Gift Animation Engine hooks (gifts never alter game economy or rankings).

signal camera_preset_selected(preset_name: String)
signal chat_submitted(channel: String, text: String)
signal gift_presentation_requested(recipient_id: String, gift_name: String)

var is_spectator_mode: bool = false

func set_spectator_mode(enabled: bool) -> void:
	is_spectator_mode = enabled

func send_chat_message(channel: String, text: String) -> void:
	if channel == "PLAYER" and is_spectator_mode:
		push_warning("Blocked spectator message attempt to private PLAYER chat channel.")
		return
	chat_submitted.emit(channel, text)

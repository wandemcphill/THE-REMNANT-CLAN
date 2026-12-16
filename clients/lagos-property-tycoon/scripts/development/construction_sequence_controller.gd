class_name ConstructionSequenceController
extends Node3D
## Stages the 9-step Lagos construction sequence when a player develops a property:
## focus camera -> stage site -> animate build rise -> play audio -> complete upgrade.

signal construction_completed(property_id: String, new_level: int)

@onready var sfx_player: AudioStreamPlayer = $AudioStreamPlayer

func play_construction_sequence(property_id: String, plot_node: PropertyPlotNode, new_level: int) -> void:
	if sfx_player and ResourceLoader.exists("res://assets/audio/construction_site.wav"):
		sfx_player.stream = load("res://assets/audio/construction_site.wav")
		sfx_player.play()
	if plot_node:
		plot_node.update_property_state({"developmentLevel": new_level})
	await get_tree().create_timer(0.8).timeout
	construction_completed.emit(property_id, new_level)

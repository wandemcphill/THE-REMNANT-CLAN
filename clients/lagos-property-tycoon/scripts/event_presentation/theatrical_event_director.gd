class_name TheatricalEventDirector
extends Node3D
## Dynamically loads theatrical Lagos event scenes (Omo Onile, Agbero, Lagos Babe Tax,
## Ileya Ram, Christmas Cow/Chicken, Owambe Party, NEPA/Water) on demand and frees them after resolution.

signal event_stage_opened(event_id: String)
signal event_stage_closed(event_id: String)

var _active_event_instance: Node = null
var _active_event_id: String = ""

func present_theatrical_event(event_data: Dictionary) -> void:
	clear_active_event()
	_active_event_id = str(event_data.get("eventId", event_data.get("id", "")))
	var scene_ref := str(event_data.get("sceneRef", event_data.get("scene_ref", "")))
	if scene_ref != "" and ResourceLoader.exists(scene_ref):
		var packed := load(scene_ref) as PackedScene
		if packed:
			_active_event_instance = packed.instantiate()
			add_child(_active_event_instance)
	event_stage_opened.emit(_active_event_id)

func clear_active_event() -> void:
	if _active_event_instance and is_instance_valid(_active_event_instance):
		_active_event_instance.queue_free()
		_active_event_instance = null
		event_stage_closed.emit(_active_event_id)
		_active_event_id = ""

class_name SeasonalEventScheduler
extends Node
## Data-driven seasonal family & festive Owambe scheduler reading res://data/events/seasonal_event_schedule.json.
## Strictly ignores client local OS clock; relies on authoritative round & TRC server schedule.

var _schedule_entries: Array = []

func _ready() -> void:
	if FileAccess.file_exists("res://data/events/seasonal_event_schedule.json"):
		var parsed = JSON.parse_string(FileAccess.get_file_as_string("res://data/events/seasonal_event_schedule.json"))
		if typeof(parsed) == TYPE_DICTIONARY:
			_schedule_entries = parsed.get("rotation_order", [])

func get_scheduled_event_for_round(round_number: int) -> Dictionary:
	for entry in _schedule_entries:
		if int(entry.get("trigger_round", -1)) == round_number:
			return entry
	return {}

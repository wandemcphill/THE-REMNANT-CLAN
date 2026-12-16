class_name SeasonalEventScheduler
extends Node
## Display-only mirror of the server's seasonal clock (Ileya ram / Christmas cow & chicken / Owambe windows).
## The server opens seasonal windows and charges obligations; this node never schedules anything itself.

signal season_changed(label: String, event_id: String)

var current_label: String = ""
var next_window_ms: int = 0
var obligation_due: bool = false

func apply_season(season: Dictionary) -> void:
	var cur: Variant = season.get("current", null)
	var label := ""
	var event_id := ""
	if typeof(cur) == TYPE_DICTIONARY:
		label = str((cur as Dictionary).get("label", ""))
		event_id = str((cur as Dictionary).get("eventId", ""))
	next_window_ms = int(season.get("nextWindowInMs", 0))
	obligation_due = bool(season.get("myObligationDue", false))
	if label != current_label:
		current_label = label
		season_changed.emit(label, event_id)

func summary() -> String:
	if current_label != "":
		return "%s window open%s" % [current_label, " - your levy is due" if obligation_due else ""]
	if next_window_ms > 0:
		return "Next seasonal window in %s" % SnapshotModel.fmt_clock(next_window_ms)
	return ""

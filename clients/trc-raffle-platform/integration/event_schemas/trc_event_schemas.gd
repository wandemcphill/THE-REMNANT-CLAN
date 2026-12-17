class_name TRCEventSchemas
extends RefCounted
## Event schema definitions and deduplication / ordering guard for backend broadcast events.

const SUPPORTED_EVENTS: Array[String] = [
	"draw.opened",
	"draw.closing",
	"draw.closed",
	"ticket.purchased",
	"ticket.purchase_failed",
	"ticket.snapshot_frozen",
	"draw.verification_pending",
	"draw.verified",
	"winner.selected",
	"winner.verified",
	"settlement.pending",
	"settlement.completed",
	"broadcast.started",
	"broadcast.ended",
	"sponsor.round_created",
	"spectator.joined",
	"gift.received",
]

var _processed_event_ids: Dictionary = {}
var _last_sequence_by_stream: Dictionary = {}


func validate_and_accept(envelope: Dictionary) -> Dictionary:
	var event_id: String = str(envelope.get("eventId", ""))
	var event_type: String = str(envelope.get("eventType", ""))
	var stream_key: String = str(envelope.get("streamKey", "global"))
	var seq: int = int(envelope.get("sequence", 0))

	if event_id.is_empty() or not SUPPORTED_EVENTS.has(event_type):
		return {"accepted": false, "reason": "UNSUPPORTED_OR_MALFORMED"}

	if _processed_event_ids.has(event_id):
		return {"accepted": false, "reason": "DUPLICATE_EVENT"}

	var last_seq: int = int(_last_sequence_by_stream.get(stream_key, -1))
	if seq > 0 and seq < last_seq:
		return {"accepted": false, "reason": "OUT_OF_ORDER_STALE"}

	_processed_event_ids[event_id] = true
	if seq > last_seq:
		_last_sequence_by_stream[stream_key] = seq

	return {
		"accepted": true,
		"reason": "OK",
		"event_id": event_id,
		"event_type": event_type,
		"payload": envelope.get("payload", {}),
		"timestamp_wat": str(envelope.get("timestampWat", "")),
	}


func reset() -> void:
	_processed_event_ids.clear()
	_last_sequence_by_stream.clear()

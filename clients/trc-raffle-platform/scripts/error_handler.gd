extends Node
## Structured Logging & Error Classification Autoload (ErrorHandler).
## Automatically redacts sensitive tokens, passwords, and personal data from logs.

signal error_logged(entry: Dictionary)

const MAX_LOG_ENTRIES := 120
const REDACTED_KEYS := ["password", "token", "secret", "email", "phone", "nin", "bvn", "card", "authorization"]

var log_entries: Array[Dictionary] = []


func _ready() -> void:
	log_info("SYSTEM", "TRC Raffle Platform v%s (%s) started." % [AppConfig.APP_VERSION, AppConfig.BUILD_IDENTIFIER])


func log_info(category: String, message: String, metadata: Dictionary = {}) -> void:
	_append_log("INFO", category, message, metadata)


func log_warning(category: String, message: String, metadata: Dictionary = {}) -> void:
	_append_log("WARN", category, message, metadata)


func log_error(category: String, user_message: String, technical_detail: String = "", metadata: Dictionary = {}) -> void:
	var entry: Dictionary = _append_log("ERROR", category, user_message, metadata, technical_detail)
	error_logged.emit(entry)


func classify_network_error(code: String) -> String:
	match code:
		"OFFLINE":
			return "You appear to be offline. Please check your connection and tap Retry."
		"TIMEOUT":
			return "The TRC backend took too long to respond. Any pending purchase must be reconciled before retrying."
		"AUTH_EXPIRED":
			return "Your session has expired. Please refresh your session to continue."
		"INSUFFICIENT_BALANCE":
			return "Your non-withdrawable Entry Balance is insufficient for this ticket quantity."
		_:
			return "A temporary service interruption occurred. Please try again shortly."


func get_recent_logs(limit: int = 25) -> Array[Dictionary]:
	var start_idx: int = maxi(0, log_entries.size() - limit)
	var slice: Array[Dictionary] = []
	for i in range(start_idx, log_entries.size()):
		slice.append(log_entries[i])
	return slice


func _append_log(level: String, category: String, message: String, metadata: Dictionary = {}, detail: String = "") -> Dictionary:
	var safe_meta: Dictionary = _sanitise_dict(metadata)
	var entry: Dictionary = {
		"timestamp": AppConfig.format_current_clock(),
		"level": level,
		"category": category,
		"message": message,
		"detail": detail,
		"metadata": safe_meta,
	}
	log_entries.append(entry)
	if log_entries.size() > MAX_LOG_ENTRIES:
		log_entries.pop_front()
	return entry


func _sanitise_dict(input: Dictionary) -> Dictionary:
	var clean: Dictionary = {}
	for k in input.keys():
		var key_lower: String = str(k).to_lower()
		var redact: bool = false
		for rk in REDACTED_KEYS:
			if key_lower.contains(rk):
				redact = true
				break
		clean[k] = "[REDACTED]" if redact else input[k]
	return clean

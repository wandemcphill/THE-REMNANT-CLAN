extends Node
## Configuration & Environment Management Autoload (AppConfig).
## Separates public client configuration from private server credentials (zero secrets stored here).

signal config_changed()
signal graphics_quality_changed(quality_level: String)

const APP_VERSION := "1.0.0"
const BUILD_IDENTIFIER := "trc-2026.12.13-rc1"
const MIN_BACKEND_API_VERSION := "1.0.0"

enum EnvironmentId {
	LOCAL_DEV,
	TESTING,
	STAGING,
	PRODUCTION,
}

const ENVIRONMENT_PROFILES := {
	EnvironmentId.LOCAL_DEV: {
		"name": "Local Development (Mock)",
		"api_base_url": "http://localhost:3000/api",
		"use_mock_backend": true,
		"timeout_seconds": 10.0,
		"reconnect_backoff_seconds": 2.0,
	},
	EnvironmentId.TESTING: {
		"name": "Testing Sandbox (Live Local TRC)",
		"api_base_url": "http://localhost:3000/api",
		"use_mock_backend": false,
		"timeout_seconds": 12.0,
		"reconnect_backoff_seconds": 3.0,
	},
	EnvironmentId.STAGING: {
		"name": "Staging Broadcast",
		"api_base_url": "https://theremnantclan.com/api",
		"use_mock_backend": false,
		"timeout_seconds": 15.0,
		"reconnect_backoff_seconds": 4.0,
	},
	EnvironmentId.PRODUCTION: {
		"name": "Production TRC Platform",
		"api_base_url": "https://theremnantclan.com/api",
		"use_mock_backend": false,
		"timeout_seconds": 15.0,
		"reconnect_backoff_seconds": 5.0,
	},
}

var current_environment: EnvironmentId = EnvironmentId.LOCAL_DEV
var timezone_mode: String = "WAT" # "WAT" (UTC+1) or "UTC"
var graphics_quality: String = "High" # "Low", "Medium", "High", "Ultra"
var reduced_motion: bool = false
var text_scale_multiplier: float = 1.0
var locale_strings: Dictionary = {}


func _ready() -> void:
	_load_locale("res://data/localisation/en_gb.json")
	apply_graphics_quality(graphics_quality)


func _load_locale(path: String) -> void:
	if not FileAccess.file_exists(path):
		return
	var text: String = FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary:
		locale_strings = parsed


func tr_key(key: String, fallback: String = "") -> String:
	return str(locale_strings.get(key, fallback if not fallback.is_empty() else key))


func get_environment_profile() -> Dictionary:
	var profile: Variant = ENVIRONMENT_PROFILES.get(current_environment, ENVIRONMENT_PROFILES[EnvironmentId.LOCAL_DEV])
	if profile is Dictionary:
		return profile
	return {}


func is_mock_mode() -> bool:
	return bool(get_environment_profile().get("use_mock_backend", true))


func set_environment(env_id: EnvironmentId) -> void:
	current_environment = env_id
	config_changed.emit()


func set_timezone_mode(mode: String) -> void:
	timezone_mode = "UTC" if mode == "UTC" else "WAT"
	config_changed.emit()


func format_current_clock() -> String:
	var dt: Dictionary = Time.get_datetime_dict_from_system(true)
	var offset: int = 1 if timezone_mode == "WAT" else 0
	var hour_val: int = (int(dt.get("hour", 12)) + offset) % 24
	return "%02d:%02d:%02d %s" % [hour_val, int(dt.get("minute", 0)), int(dt.get("second", 0)), timezone_mode]


func apply_graphics_quality(level: String) -> void:
	graphics_quality = level
	var vp: Viewport = get_viewport()
	if vp != null:
		match level:
			"Low":
				vp.msaa_3d = Viewport.MSAA_DISABLED
				vp.scaling_3d_scale = 0.75
			"Medium":
				vp.msaa_3d = Viewport.MSAA_DISABLED
				vp.scaling_3d_scale = 0.9
			"High":
				vp.msaa_3d = Viewport.MSAA_2X
				vp.scaling_3d_scale = 1.0
			"Ultra":
				vp.msaa_3d = Viewport.MSAA_2X
				vp.scaling_3d_scale = 1.0
	graphics_quality_changed.emit(graphics_quality)
	config_changed.emit()


func set_reduced_motion(enabled: bool) -> void:
	reduced_motion = enabled
	config_changed.emit()


func set_text_scale(scale_val: float) -> void:
	text_scale_multiplier = clampf(scale_val, 0.9, 1.25)
	config_changed.emit()

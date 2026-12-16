extends Node
## Quality, mobile-browser, low-data, reduced-motion and mute manager (Autoload: QualitySettings).
## Pure presentation: nothing here can influence game rules.

signal quality_changed(profile: Dictionary)

const TIERS := ["LOW_MOBILE", "MEDIUM", "HIGH"]

const PROFILES := {
	"LOW_MOBILE": {"msaa": 0, "scale": 0.7, "shadows": false, "max_vehicles": 4, "particles": 0, "tile_labels": false, "police_range": 5.0, "max_fps": 30, "ambience": false},
	"MEDIUM": {"msaa": 1, "scale": 0.85, "shadows": false, "max_vehicles": 8, "particles": 24, "tile_labels": true, "police_range": 7.0, "max_fps": 45, "ambience": true},
	"HIGH": {"msaa": 2, "scale": 1.0, "shadows": true, "max_vehicles": 14, "particles": 64, "tile_labels": true, "police_range": 9.0, "max_fps": 60, "ambience": true},
}

var low_data_mode: bool = false
var reduced_motion: bool = false
var audio_muted: bool = false
var quality_tier: String = "HIGH"

func _ready() -> void:
	quality_tier = detect_default_tier()
	apply_quality_tier(quality_tier)

## Conservative default: small screens and mobile user agents start on lower tiers.
func detect_default_tier() -> String:
	var is_mobile := false
	if OS.has_feature("web"):
		is_mobile = bool(JavaScriptBridge.eval("/Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent)", true))
	elif OS.has_feature("mobile"):
		is_mobile = true
	var size := DisplayServer.window_get_size()
	var short_side := mini(size.x, size.y)
	if is_mobile:
		return "LOW_MOBILE" if short_side < 900 else "MEDIUM"
	if short_side < 600:
		return "MEDIUM"
	return "HIGH"

func profile() -> Dictionary:
	var p: Dictionary = (PROFILES.get(quality_tier, PROFILES["MEDIUM"]) as Dictionary).duplicate()
	if low_data_mode:
		p["ambience"] = false
		p["particles"] = mini(int(p["particles"]), 8)
	if reduced_motion:
		p["particles"] = 0
	return p

func apply_quality_tier(tier: String) -> void:
	if not TIERS.has(tier):
		tier = "MEDIUM"
	quality_tier = tier
	var p := profile()
	var vp := get_viewport()
	if vp:
		vp.msaa_3d = int(p["msaa"]) as Viewport.MSAA
		vp.scaling_3d_scale = float(p["scale"])
	Engine.max_fps = int(p["max_fps"])
	_emit_profile()

func set_low_data_mode(enabled: bool) -> void:
	low_data_mode = enabled
	_emit_profile()

func set_reduced_motion(enabled: bool) -> void:
	reduced_motion = enabled
	_emit_profile()

func set_muted(muted: bool) -> void:
	audio_muted = muted
	var master_idx := AudioServer.get_bus_index("Master")
	if master_idx >= 0:
		AudioServer.set_bus_mute(master_idx, muted)
	_emit_profile()

func cycle_tier() -> String:
	var i := TIERS.find(quality_tier)
	apply_quality_tier(TIERS[(i + 1) % TIERS.size()])
	return quality_tier

func apply_settings(settings: Dictionary) -> void:
	if settings.has("muted"):
		set_muted(bool(settings["muted"]))
	if settings.has("lowData"):
		set_low_data_mode(bool(settings["lowData"]))
	if settings.has("reducedMotion"):
		set_reduced_motion(bool(settings["reducedMotion"]))
	if settings.has("qualityTier") and TIERS.has(str(settings["qualityTier"])):
		apply_quality_tier(str(settings["qualityTier"]))

func _emit_profile() -> void:
	var p := profile()
	p["qualityTier"] = quality_tier
	p["lowData"] = low_data_mode
	p["reducedMotion"] = reduced_motion
	p["muted"] = audio_muted
	quality_changed.emit(p)

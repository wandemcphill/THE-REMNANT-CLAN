extends Node
## Quality, Mobile Browser, Low-Data, Reduced Motion, and Audio Mute Manager (Autoload: QualitySettings)

signal quality_changed(profile: Dictionary)

var low_data_mode: bool = false
var reduced_motion: bool = false
var audio_muted: bool = false
var quality_tier: String = "HIGH" # HIGH | MEDIUM | LOW_MOBILE

func apply_quality_tier(tier: String) -> void:
	quality_tier = tier
	var viewport := get_viewport()
	if viewport:
		match tier:
			"LOW_MOBILE":
				viewport.msaa_3d = Viewport.MSAA_DISABLED
				viewport.scaling_3d_scale = 0.75
			"MEDIUM":
				viewport.msaa_3d = Viewport.MSAA_2X
				viewport.scaling_3d_scale = 0.9
			_:
				viewport.msaa_3d = Viewport.MSAA_4X
				viewport.scaling_3d_scale = 1.0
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

func _emit_profile() -> void:
	quality_changed.emit({
		"qualityTier": quality_tier,
		"lowData": low_data_mode,
		"reducedMotion": reduced_motion,
		"muted": audio_muted
	})

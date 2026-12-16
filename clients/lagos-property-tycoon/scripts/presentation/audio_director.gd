class_name AudioDirector
extends Node
## One-shot SFX + ambience. Respects mute (via the Master bus) and low-data mode (no ambience loop).

const SFX := {
	"confirm": "res://assets/audio/ui_confirm.wav",
	"purchase": "res://assets/audio/property_purchase.wav",
	"danfo": "res://assets/audio/danfo_horn.wav",
	"korope": "res://assets/audio/korope_engine.wav",
	"prison": "res://assets/audio/prison_arrival.wav",
	"siren": "res://assets/audio/police_checkpoint_siren.wav",
	"gridlock": "res://assets/audio/traffic_gridlock.wav",
	"construction": "res://assets/audio/construction_site.wav",
	"owambe": "res://assets/audio/owambe_celebration.wav",
}
const AMBIENCE_PATH := "res://assets/audio/lagos_street_ambience.wav"

var _ambience: AudioStreamPlayer
var _pool: Array[AudioStreamPlayer] = []

func _ready() -> void:
	for i in range(4):
		var p := AudioStreamPlayer.new()
		p.bus = "Master"
		add_child(p)
		_pool.append(p)
	_ambience = AudioStreamPlayer.new()
	_ambience.volume_db = -14.0
	add_child(_ambience)
	QualitySettings.quality_changed.connect(_on_quality_changed)

func play_sfx(key: String, volume_db: float = -4.0) -> void:
	if not SFX.has(key):
		return
	var stream := AssetStreamer.get_resource(SFX[key]) as AudioStream
	if stream == null:
		return
	for p in _pool:
		if not p.playing:
			p.stream = stream
			p.volume_db = volume_db
			p.play()
			return

func start_ambience() -> void:
	if QualitySettings.profile().get("ambience", false) != true:
		return
	if _ambience.playing:
		return
	var stream := AssetStreamer.get_resource(AMBIENCE_PATH) as AudioStreamWAV
	if stream == null:
		return
	stream = stream.duplicate() as AudioStreamWAV
	stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
	stream.loop_end = maxi(1, stream.data.size() / maxi(1, (2 if stream.stereo else 1) * (2 if stream.format == AudioStreamWAV.FORMAT_16_BITS else 1)))
	_ambience.stream = stream
	_ambience.play()

func _on_quality_changed(profile: Dictionary) -> void:
	if profile.get("ambience", false) != true:
		_ambience.stop()
	else:
		start_ambience()

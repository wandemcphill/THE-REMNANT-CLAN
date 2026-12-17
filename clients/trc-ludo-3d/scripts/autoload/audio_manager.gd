extends Node
## Audio manager autoload for TRC Ludo 3D.
## Handles web-safe first-input BGM unlock, deferred playback, and crisp SFX.

var _bgm_player: AudioStreamPlayer
var _sfx_players: Array[AudioStreamPlayer] = []
var _sfx_cache: Dictionary = {}
var _muted: bool = false
var _bgm_started: bool = false

const SFX_PATHS: Dictionary = {
	"dice_roll": "res://assets/audio/dice_roll.wav",
	"token_hop": "res://assets/audio/token_hop.wav",
	"token_release": "res://assets/audio/token_release.wav",
	"token_capture": "res://assets/audio/token_capture.wav",
	"token_home": "res://assets/audio/token_home.wav",
	"victory": "res://assets/audio/victory.wav",
	"ui_click": "res://assets/audio/ui_click.wav",
	"turn_skip": "res://assets/audio/turn_skip.wav",
}


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_bgm_player = AudioStreamPlayer.new()
	_bgm_player.volume_db = -14.0
	_bgm_player.autoplay = false
	add_child(_bgm_player)

	for _i in range(6):
		var sp := AudioStreamPlayer.new()
		sp.volume_db = -3.0
		add_child(sp)
		_sfx_players.append(sp)

	if ResourceLoader.exists("res://assets/audio/bgm_lounge.ogg"):
		var stream: AudioStream = load("res://assets/audio/bgm_lounge.ogg")
		if stream is AudioStreamOggVorbis:
			stream.loop = true
		_bgm_player.stream = stream

	for key in SFX_PATHS.keys():
		var path: String = SFX_PATHS[key]
		if ResourceLoader.exists(path):
			_sfx_cache[key] = load(path)

	# Deferred start after two process frames to avoid scene-entry audio hitch
	_deferred_start_bgm()


func _deferred_start_bgm() -> void:
	await get_tree().process_frame
	if not is_inside_tree():
		return
	await get_tree().process_frame
	if not is_inside_tree():
		return
	_try_play_bgm()


func _input(event: InputEvent) -> void:
	if _muted:
		return
	if event is InputEventMouseButton or event is InputEventScreenTouch or event is InputEventKey:
		if event.is_pressed() and not _bgm_player.playing:
			_try_play_bgm()


func _try_play_bgm() -> void:
	if _muted or _bgm_player.stream == null:
		return
	if not _bgm_player.playing:
		_bgm_player.play()
		_bgm_started = true


func set_muted(muted: bool) -> void:
	_muted = muted
	if _muted:
		_bgm_player.stop()
	else:
		_try_play_bgm()


func play_sfx(sfx_name: String, pitch_jitter: float = 0.04) -> void:
	if _muted or not _sfx_cache.has(sfx_name):
		return
	var stream: AudioStream = _sfx_cache[sfx_name]
	for sp in _sfx_players:
		if not sp.playing:
			sp.stream = stream
			sp.pitch_scale = randf_range(1.0 - pitch_jitter, 1.0 + pitch_jitter)
			sp.play()
			return
	# Reuse oldest player if all busy
	_sfx_players[0].stream = stream
	_sfx_players[0].pitch_scale = 1.0
	_sfx_players[0].play()

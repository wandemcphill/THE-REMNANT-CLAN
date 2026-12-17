extends Node
## Complete Audio Management Autoload (AudioController).
## Manages Master, Music, Effects, and Voice volumes + Mute controls, browser audio unlock,
## and broadcast-style automatic music ducking during fanfare, suspense, and studio cheers.

signal volumes_changed()
signal host_voice_started(cue_id: String, caption_text: String, duration_sec: float)
signal host_voice_finished(cue_id: String)

const VOICE_CLIPS := {
	"studio_welcome": {
		"path": "res://assets/audio/vo_studio_welcome.ogg",
		"caption": "Good evening Nigeria and welcome live to The Remnant Clan Studio A in Lagos! Seven daily draws, backend-verified outcomes — let's make tonight unforgettable!",
		"duration": 13.8,
	},
	"draw_opening": {
		"path": "res://assets/audio/vo_draw_opening.ogg",
		"caption": "The ticket snapshot is officially frozen and verified by the TRC backend. Stand by everyone, it is draw time!",
		"duration": 8.6,
	},
	"wheel_spinning": {
		"path": "res://assets/audio/vo_wheel_spinning.ogg",
		"caption": "And the TRC raffle wheel is spinning! Keep your eyes on the golden pointer as our verified outcome locks in!",
		"duration": 7.0,
	},
	"suspense_buildup": {
		"path": "res://assets/audio/vo_suspense_buildup.ogg",
		"caption": "Hold your breath across Lagos, Abuja, and the diaspora! Who holds tonight's verified winning ticket?",
		"duration": 8.6,
	},
	"winner_celebration": {
		"path": "res://assets/audio/vo_winner_celebration.ogg",
		"caption": "Congratulations to our verified TRC winner! Fire the studio pyrotechnics — what a phenomenal moment live in Studio A!",
		"duration": 11.2,
	},
}

var master_volume: float = 0.85
var music_volume: float = 0.50
var effects_volume: float = 0.85
var voice_volume: float = 0.90
var is_muted: bool = false

var _music_player: AudioStreamPlayer
var _ambience_player: AudioStreamPlayer
var _voice_player: AudioStreamPlayer
var _sfx_players: Dictionary = {}
var _voice_streams: Dictionary = {}
var _current_voice_cue: String = ""
var _audio_unlocked: bool = false
var _duck_factor: float = 1.0
var _duck_timer: float = 0.0


func _ready() -> void:
	_setup_players()
	_apply_volumes()
	_deferred_start_bgm()


func _process(delta: float) -> void:
	var voice_active: bool = _voice_player != null and _voice_player.playing
	if _duck_timer > 0.0 or voice_active:
		_duck_timer = maxf(0.0, _duck_timer - delta)
		_duck_factor = lerpf(_duck_factor, 0.24 if voice_active else 0.28, minf(1.0, delta * 8.0))
		_apply_volumes()
	elif _duck_factor < 0.995:
		_duck_factor = lerpf(_duck_factor, 1.0, minf(1.0, delta * 2.5))
		_apply_volumes()


func _input(event: InputEvent) -> void:
	if _audio_unlocked:
		return
	if event is InputEventMouseButton or event is InputEventScreenTouch or event is InputEventKey:
		if event.is_pressed():
			_audio_unlocked = true
			if not is_muted and _music_player != null and not _music_player.playing:
				_music_player.play()
			if not is_muted and _ambience_player != null and not _ambience_player.playing:
				_ambience_player.play()


func _deferred_start_bgm() -> void:
	await get_tree().process_frame
	if not is_inside_tree():
		return
	await get_tree().process_frame
	if not is_inside_tree():
		return
	if not is_muted and _music_player != null and _music_player.stream != null:
		_music_player.play()
	if not is_muted and _ambience_player != null and _ambience_player.stream != null:
		_ambience_player.play()


func _setup_players() -> void:
	_music_player = AudioStreamPlayer.new()
	_music_player.name = "BroadcastMusicPlayer"
	_music_player.autoplay = false
	var theme_stream: Variant = _safe_load_audio("res://assets/audio/trc_broadcast_theme.mp3")
	if theme_stream is AudioStream:
		_music_player.stream = theme_stream
	_music_player.finished.connect(func() -> void:
		if not is_muted and _music_player.stream != null:
			_music_player.play()
	)
	add_child(_music_player)

	_ambience_player = AudioStreamPlayer.new()
	_ambience_player.name = "StudioAmbiencePlayer"
	_ambience_player.autoplay = false
	var amb_stream: Variant = _safe_load_audio("res://assets/audio/studio_ambience.mp3")
	if amb_stream is AudioStream:
		_ambience_player.stream = amb_stream
	_ambience_player.finished.connect(func() -> void:
		if not is_muted and _ambience_player.stream != null:
			_ambience_player.play()
	)
	add_child(_ambience_player)

	_voice_player = AudioStreamPlayer.new()
	_voice_player.name = "HostVoicePlayer"
	_voice_player.autoplay = false
	_voice_player.finished.connect(func() -> void:
		var finished_cue: String = _current_voice_cue
		_current_voice_cue = ""
		if not finished_cue.is_empty():
			host_voice_finished.emit(finished_cue)
	)
	add_child(_voice_player)

	for cue_id in VOICE_CLIPS.keys():
		var info: Dictionary = VOICE_CLIPS[cue_id]
		var vst: Variant = _safe_load_audio(str(info.get("path", "")))
		if vst is AudioStream:
			_voice_streams[cue_id] = vst

	var sfx_map: Dictionary = {
		"wheel_tick": "res://assets/audio/sfx_wheel_tick.wav",
		"suspense": "res://assets/audio/sfx_suspense_riser.wav",
		"fanfare": "res://assets/audio/sfx_winner_fanfare.wav",
		"cheer": "res://assets/audio/sfx_celebration_cheer.wav",
		"ui_click": "res://assets/audio/sfx_ui_click.wav",
		"ui_confirm": "res://assets/audio/sfx_ui_confirm.wav",
		"ui_error": "res://assets/audio/sfx_ui_error.wav",
		"gift_burst": "res://assets/audio/sfx_gift_burst.wav",
	}
	for key in sfx_map.keys():
		var p := AudioStreamPlayer.new()
		p.name = "SFX_" + str(key)
		p.autoplay = false
		var st: Variant = _safe_load_audio(str(sfx_map[key]))
		if st is AudioStream:
			p.stream = st
		add_child(p)
		_sfx_players[key] = p


func _safe_load_audio(path: String) -> Variant:
	if ResourceLoader.exists(path):
		return load(path)
	return null


func play_voice(cue_id: String, custom_caption: String = "") -> bool:
	## Plays a Nigerian TV host voice callout with automatic music ducking and emits caption signals.
	var info_v: Variant = VOICE_CLIPS.get(cue_id, null)
	if not (info_v is Dictionary):
		return false
	var info: Dictionary = info_v
	var caption: String = custom_caption if not custom_caption.is_empty() else str(info.get("caption", ""))
	var dur: float = float(info.get("duration", 6.0))
	_current_voice_cue = cue_id
	host_voice_started.emit(cue_id, caption, dur)

	if is_muted or master_volume <= 0.001 or voice_volume <= 0.001:
		return true

	var st: Variant = _voice_streams.get(cue_id, null)
	if st == null:
		st = _safe_load_audio(str(info.get("path", "")))
		if st is AudioStream:
			_voice_streams[cue_id] = st

	if _voice_player != null and st is AudioStream:
		_duck_timer = maxf(_duck_timer, dur + 0.5)
		_voice_player.stream = st
		_voice_player.volume_db = linear_to_db(clampf(master_volume * voice_volume, 0.001, 1.0))
		_voice_player.play()
		return true
	return false


func stop_voice() -> void:
	if _voice_player != null and _voice_player.playing:
		_voice_player.stop()
	if not _current_voice_cue.is_empty():
		var finished_cue: String = _current_voice_cue
		_current_voice_cue = ""
		host_voice_finished.emit(finished_cue)


func get_voice_cue_ids() -> Array[String]:
	var ids: Array[String] = []
	for k in VOICE_CLIPS.keys():
		ids.append(str(k))
	return ids


func play_sfx(key: String, pitch_scale: float = 1.0) -> void:
	if is_muted or master_volume <= 0.001 or effects_volume <= 0.001:
		return
	if key == "fanfare" or key == "suspense" or key == "cheer":
		_duck_timer = maxf(_duck_timer, 2.6)
	var p: Variant = _sfx_players.get(key, null)
	if p is AudioStreamPlayer and p.stream != null:
		p.pitch_scale = pitch_scale
		p.volume_db = linear_to_db(clampf(master_volume * effects_volume, 0.001, 1.0))
		p.play()


func play_wheel_peg_click(speed_norm: float, is_final_lock: bool = false) -> void:
	## Tactile mechanical peg-pass click scaled naturally with wheel speed.
	if is_muted or master_volume <= 0.001 or effects_volume <= 0.001:
		return
	var clamped_speed: float = clampf(speed_norm, 0.0, 1.0)
	var p: Variant = _sfx_players.get("wheel_peg_click", null)
	if p == null:
		p = _create_mechanical_peg_player()
		_sfx_players["wheel_peg_click"] = p
	if p is AudioStreamPlayer and p.stream != null:
		var pitch: float = 0.78 if is_final_lock else lerpf(0.84, 1.32, clamped_speed)
		var gain: float = 1.0 if is_final_lock else lerpf(0.68, 1.0, clamped_speed)
		p.pitch_scale = pitch
		p.volume_db = linear_to_db(clampf(master_volume * effects_volume * gain, 0.001, 1.0))
		p.play()
	else:
		play_sfx("wheel_tick", lerpf(0.84, 1.28, clamped_speed))


func _create_mechanical_peg_player() -> AudioStreamPlayer:
	## Generates a crisp wooden/brass studio peg-clack AudioStreamWAV (22050 Hz, 16-bit mono, 48 ms).
	var sample_rate: int = 22050
	var num_samples: int = int(sample_rate * 0.048)
	var data := PackedByteArray()
	data.resize(num_samples * 2)
	for i in range(num_samples):
		var t: float = float(i) / float(sample_rate)
		var env_transient: float = exp(-t * 165.0)
		var env_body: float = exp(-t * 58.0)
		var click_hi: float = sin(TAU * 2350.0 * t) * 0.45 + sin(TAU * 3620.0 * t) * 0.25
		var wood_body: float = sin(TAU * 520.0 * t) * 0.55 + sin(TAU * 910.0 * t) * 0.30
		var sample: float = clampf((click_hi * env_transient + wood_body * env_body) * 0.85, -1.0, 1.0)
		data.encode_s16(i * 2, int(round(sample * 32767.0)))
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = sample_rate
	wav.stereo = false
	wav.data = data
	var player := AudioStreamPlayer.new()
	player.name = "SFX_wheel_peg_click"
	player.autoplay = false
	player.stream = wav
	add_child(player)
	return player


func set_master_volume(v: float) -> void:
	master_volume = clampf(v, 0.0, 1.0)
	_apply_volumes()


func set_music_volume(v: float) -> void:
	music_volume = clampf(v, 0.0, 1.0)
	_apply_volumes()


func set_effects_volume(v: float) -> void:
	effects_volume = clampf(v, 0.0, 1.0)
	_apply_volumes()


func set_voice_volume(v: float) -> void:
	voice_volume = clampf(v, 0.0, 1.0)
	_apply_volumes()


func toggle_mute() -> void:
	is_muted = not is_muted
	if is_muted and _voice_player != null and _voice_player.playing:
		_voice_player.stop()
	_apply_volumes()


func _apply_volumes() -> void:
	var eff_music: float = 0.0 if is_muted else clampf(master_volume * music_volume * _duck_factor, 0.0, 1.0)
	var eff_amb: float = 0.0 if is_muted else clampf(master_volume * music_volume * 0.48 * _duck_factor, 0.0, 1.0)
	var eff_voice: float = 0.0 if is_muted else clampf(master_volume * voice_volume, 0.0, 1.0)
	if _music_player != null:
		_music_player.volume_db = -80.0 if eff_music <= 0.001 else linear_to_db(eff_music)
		if is_muted and _music_player.playing:
			_music_player.stop()
		elif not is_muted and _audio_unlocked and not _music_player.playing and _music_player.stream != null:
			_music_player.play()
	if _ambience_player != null:
		_ambience_player.volume_db = -80.0 if eff_amb <= 0.001 else linear_to_db(eff_amb)
	if _voice_player != null:
		_voice_player.volume_db = -80.0 if eff_voice <= 0.001 else linear_to_db(eff_voice)
	volumes_changed.emit()

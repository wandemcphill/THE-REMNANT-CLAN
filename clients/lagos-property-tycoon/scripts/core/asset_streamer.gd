extends Node
## Progressive asset streaming (Autoload: AssetStreamer).
## Uses ResourceLoader.load_threaded_request so the first frame never blocks on GLB/audio decoding.
## Low-data mode only streams the "core" group up front; "extras" load lazily on first use.

signal progress_changed(done: int, total: int)
signal group_ready(group: String)

const GROUPS := {
	"core": [
		"res://assets/buildings/lagos_bungalow.glb",
		"res://assets/buildings/lekki_duplex.glb",
		"res://assets/buildings/vi_office_tower.glb",
		"res://assets/buildings/eko_atlantic_skyscraper.glb",
		"res://assets/vehicles/yellow_danfo.glb",
		"res://assets/vehicles/white_korope.glb",
		"res://assets/audio/ui_confirm.wav",
		"res://assets/audio/property_purchase.wav",
	],
	"extras": [
		"res://assets/vehicles/lagos_sedan.glb",
		"res://assets/utilities/solar_array.glb",
		"res://assets/utilities/backup_generator.glb",
		"res://assets/utilities/water_borehole_tank.glb",
		"res://assets/utilities/waste_unit.glb",
		"res://assets/city_models/festive_ram.glb",
		"res://assets/city_models/festive_cow.glb",
		"res://assets/city_models/festive_chicken.glb",
		"res://assets/city_models/owambe_stage.glb",
		"res://assets/audio/danfo_horn.wav",
		"res://assets/audio/korope_engine.wav",
		"res://assets/audio/prison_arrival.wav",
		"res://assets/audio/police_checkpoint_siren.wav",
		"res://assets/audio/traffic_gridlock.wav",
		"res://assets/audio/construction_site.wav",
		"res://assets/audio/owambe_celebration.wav",
		"res://assets/audio/lagos_street_ambience.wav",
	],
}

var _cache: Dictionary = {}
var _requested: Dictionary = {}
var _pending_groups: Dictionary = {}
var _done: int = 0
var _total: int = 0

func _ready() -> void:
	set_process(false)

func start_default() -> void:
	request_group("core")
	if not QualitySettings.low_data_mode:
		request_group("extras")

func request_group(group: String) -> void:
	if not GROUPS.has(group):
		return
	var paths: Array = GROUPS[group]
	_pending_groups[group] = paths.duplicate()
	for path in paths:
		_request(str(path))
	set_process(true)

func _request(path: String) -> void:
	if _cache.has(path) or _requested.has(path) or not ResourceLoader.exists(path):
		return
	var err := ResourceLoader.load_threaded_request(path)
	if err == OK:
		_requested[path] = true
		_total += 1
		progress_changed.emit(_done, _total)

func _process(_delta: float) -> void:
	for path in _requested.keys():
		var status := ResourceLoader.load_threaded_get_status(path)
		if status == ResourceLoader.THREAD_LOAD_LOADED:
			_cache[path] = ResourceLoader.load_threaded_get(path)
			_requested.erase(path)
			_done += 1
			progress_changed.emit(_done, _total)
		elif status == ResourceLoader.THREAD_LOAD_FAILED or status == ResourceLoader.THREAD_LOAD_INVALID_RESOURCE:
			_requested.erase(path)
			_done += 1
			push_warning("Asset failed to stream: %s" % path)
	for group in _pending_groups.keys():
		var all_ready := true
		for path in _pending_groups[group]:
			if _requested.has(str(path)):
				all_ready = false
				break
		if all_ready:
			_pending_groups.erase(group)
			group_ready.emit(group)
	if _requested.is_empty() and _pending_groups.is_empty():
		set_process(false)

func is_idle() -> bool:
	return _requested.is_empty()

func get_resource(path: String) -> Resource:
	if _cache.has(path):
		return _cache[path]
	if not ResourceLoader.exists(path):
		return null
	var res: Resource
	if _requested.has(path):
		res = ResourceLoader.load_threaded_get(path)
		_requested.erase(path)
		_done += 1
	else:
		res = load(path)
	if res:
		_cache[path] = res
	return res

func get_scene(path: String) -> PackedScene:
	return get_resource(path) as PackedScene

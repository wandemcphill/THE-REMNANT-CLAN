class_name LocalSimulationAdapter
extends GameServiceAdapter
## Deterministic Local Demonstration Adapter for TRC Lagos Property Tycoon.
## Loads all board, property, event, prison, traffic, and room rules from res://data/*.json.
## Strictly isolated from production TRC Coin balances.

var _rng := RandomNumberGenerator.new()
var _board_config: Dictionary = {}
var _property_catalogue: Dictionary = {}
var _prison_config: Dictionary = {}
var _event_catalogue: Dictionary = {}
var _seasonal_schedule: Dictionary = {}
var _traffic_config: Dictionary = {}

func _init(seed_value: int = 20261215) -> void:
	is_authoritative_production = false
	_rng.seed = seed_value
	_load_json_configs()
	_initialize_demo_snapshot()

func _load_json_file(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		push_warning("Missing Lagos config JSON: %s" % path)
		return {}
	var text := FileAccess.get_file_as_string(path)
	var parsed = JSON.parse_string(text)
	return parsed if typeof(parsed) == TYPE_DICTIONARY else {}

func _load_json_configs() -> void:
	_board_config = _load_json_file("res://data/board/board_config.json")
	_property_catalogue = _load_json_file("res://data/properties/property_catalogue.json")
	_prison_config = _load_json_file("res://data/prisons/prison_config.json")
	_event_catalogue = _load_json_file("res://data/events/event_catalogue.json")
	_seasonal_schedule = _load_json_file("res://data/events/seasonal_event_schedule.json")
	_traffic_config = _load_json_file("res://data/traffic/traffic_event_config.json")

func _initialize_demo_snapshot() -> void:
	var sample_players_data := _load_json_file("res://data/demo/sample_players.json")
	var raw_players: Array = sample_players_data.get("players", []).slice(0, 4)
	var players: Array = []
	for p in raw_players:
		players.append({
			"id": p.get("id", "plr_1"),
			"seat": int(p.get("seat", 1)),
			"name": p.get("name", "Lagos Tycoon"),
			"colorHex": p.get("color_hex", "#F5C542"),
			"tileIndex": 0,
			"balance": 1500000,
			"debt": 0,
			"propertyIds": [],
			"prisonId": null,
			"prisonTurnsRemaining": 0,
			"prisonVisitCount": 0,
			"trafficDelayTurns": 0,
			"isBankrupt": false
		})

	var props := {}
	for tile in _board_config.get("tiles", []):
		if tile.get("type", "") == "PROPERTY":
			var pid := str(tile.get("property_id", ""))
			props[pid] = {
				"propertyId": pid,
				"tileIndex": int(tile.get("index", 0)),
				"ownerId": null,
				"developmentLevel": 0,
				"utilities": [],
				"currentRent": 25000
			}

	latest_snapshot = {
		"snapshotVersion": 1,
		"stateHash": "trc_godot_demo_0001",
		"isLocalDemo": true,
		"round": 1,
		"turnPhase": "AWAITING_ROLL",
		"currentPlayerId": players[0]["id"] if players.size() > 0 else "plr_tunde",
		"players": players,
		"properties": props,
		"activeEvent": null,
		"activePrisonAssignment": null,
		"traffic": {"active": false, "districtId": null, "affectedTileIndices": []},
		"pauseState": {"status": "ACTIVE", "bannerLabel": "LIVE MATCH", "pauseApprovals": {}, "resumeApprovals": {}}
	}

func dispatch_action(action_type: String, actor_id: String, payload: Dictionary = {}) -> Dictionary:
	var next := latest_snapshot.duplicate(true)
	if next["pauseState"]["status"] == "PAUSED" and action_type in ["ROLL_DICE_REQUEST", "BUY_PROPERTY_REQUEST", "DEVELOP_PROPERTY_REQUEST"]:
		return {"accepted": false, "rejectionReason": "Match frozen under Unanimous Pause.", "snapshot": latest_snapshot}

	match action_type:
		"ROLL_DICE_REQUEST":
			var d1 := _rng.randi_range(1, 6)
			var d2 := _rng.randi_range(1, 6)
			var tiles: Array = _board_config.get("tiles", [])
			var tile_count := maxi(1, tiles.size())
			for p in next["players"]:
				if p["id"] == next["currentPlayerId"]:
					p["tileIndex"] = (int(p["tileIndex"]) + d1 + d2) % tile_count
					next["lastDice"] = [d1, d2]
					next["turnPhase"] = "AWAITING_ACTION"
					_handle_tile_landing(next, p, int(p["tileIndex"]))
					break
		"BUY_PROPERTY_REQUEST":
			var pid := str(payload.get("propertyId", ""))
			if next["properties"].has(pid) and next["properties"][pid]["ownerId"] == null:
				next["properties"][pid]["ownerId"] = actor_id
				for p in next["players"]:
					if p["id"] == actor_id:
						p["balance"] = max(0, int(p["balance"]) - 200000)
						p["propertyIds"].append(pid)
		"DEVELOP_PROPERTY_REQUEST":
			var pid := str(payload.get("propertyId", ""))
			if next["properties"].has(pid) and next["properties"][pid]["ownerId"] == actor_id:
				next["properties"][pid]["developmentLevel"] = mini(4, int(next["properties"][pid]["developmentLevel"]) + 1)
		"TRIGGER_PRISON_DEMO":
			var prison_id := str(payload.get("prisonId", "kirikiri_prison"))
			var vehicle_id := "veh_yellow_danfo" if prison_id == "kirikiri_prison" else "veh_white_korope"
			var banner := "YOU HAVE BEEN SENT TO KIRIKIRI!" if prison_id == "kirikiri_prison" else "YOU HAVE BEEN SENT TO IKOYI PRISON!"
			next["activePrisonAssignment"] = {
				"prisonId": prison_id,
				"transportVehicleId": vehicle_id,
				"bannerText": banner,
				"destinationTileIndex": 8 if prison_id == "kirikiri_prison" else 24,
				"turnsRemaining": 2
			}
			next["turnPhase"] = "PRISON_CINEMATIC"
		"PAUSE_REQUEST":
			next["pauseState"]["status"] = "PAUSE_REQUESTED"
			next["pauseState"]["bannerLabel"] = "PAUSE REQUESTED"
		"PAUSE_APPROVAL_REQUEST":
			next["pauseState"]["status"] = "PAUSED"
			next["pauseState"]["bannerLabel"] = "UNANIMOUS PAUSE CONFIRMED"
		"RESUME_APPROVAL_REQUEST":
			next["pauseState"]["status"] = "ACTIVE"
			next["pauseState"]["bannerLabel"] = "GAME RESUMED"

	next["snapshotVersion"] = int(next["snapshotVersion"]) + 1
	next["stateHash"] = "trc_v%d_%x" % [int(next["snapshotVersion"]), hash(JSON.stringify(next))]
	latest_snapshot = next
	return {"accepted": true, "snapshot": latest_snapshot.duplicate(true)}

func _handle_tile_landing(next: Dictionary, player: Dictionary, tile_idx: int) -> void:
	var tiles: Array = _board_config.get("tiles", [])
	if tile_idx >= tiles.size():
		return
	var tile: Dictionary = tiles[tile_idx]
	match str(tile.get("type", "")):
		"PRISON_KIRIKIRI":
			next["activePrisonAssignment"] = {
				"prisonId": "kirikiri_prison",
				"transportVehicleId": "veh_yellow_danfo",
				"bannerText": "YOU HAVE BEEN SENT TO KIRIKIRI!",
				"destinationTileIndex": 8,
				"turnsRemaining": 2
			}
			next["turnPhase"] = "PRISON_CINEMATIC"
		"PRISON_IKOYI":
			next["activePrisonAssignment"] = {
				"prisonId": "ikoyi_prison",
				"transportVehicleId": "veh_white_korope",
				"bannerText": "YOU HAVE BEEN SENT TO IKOYI PRISON!",
				"destinationTileIndex": 24,
				"turnsRemaining": 2
			}
			next["turnPhase"] = "PRISON_CINEMATIC"
		"TRAFFIC_GRIDLOCK":
			next["traffic"] = {
				"active": true,
				"districtId": tile.get("district_id", "lekki"),
				"affectedTileIndices": [21, 22, 23]
			}
		"THEATRICAL_EVENT", "SEASONAL_EVENT":
			var events: Array = _event_catalogue.get("events", [])
			if events.size() > 0:
				next["activeEvent"] = events[0]
				next["turnPhase"] = "AWAITING_EVENT"

class_name DemoStory
extends RefCounted
## Scripted PREVIEW snapshots in the production snapshot contract (trc.property-tycoon.snapshot/1).
## It contains no game rules: no dice, rent or balances are computed here. It exists so designers and the
## browser smoke test can see every cinematic without a server. It is only reachable with ?demo=1 / --demo
## and the HUD labels it clearly. It can never produce a wallet or ledger interaction.

const SCENES := [
	"Lobby start", "Rolled and landed", "Developed (tier 2)", "Landmark + utilities",
	"Kirikiri prison (yellow Danfo)", "Ikoyi prison (white Korope)",
	"Omo Onile", "Police checkpoint", "Agbero toll gate", "Lekki gridlock",
	"Ileya ram", "Christmas cow and chicken", "Owambe", "Lagos Babe Tax", "NEPA wahala",
	"Unanimous pause", "Match result",
]

var _players: Array = []
var _spectator: bool = false
var _transit_counter: int = 0

func _init() -> void:
	var raw: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/demo/sample_players.json"))
	if typeof(raw) == TYPE_DICTIONARY:
		_players = (raw as Dictionary).get("players", []).slice(0, 4)

func set_spectator(enabled: bool) -> void:
	_spectator = enabled

func is_spectator() -> bool:
	return _spectator

func scene_count() -> int:
	return SCENES.size()

func scene_name(step: int) -> String:
	return str(SCENES[posmod(step, SCENES.size())])

func _player(i: int, tile: int, cash: int, prison: Variant = null) -> Dictionary:
	var src: Dictionary = _players[i % _players.size()]
	return {
		"id": str(src.get("id", "p%d" % i)), "seat": int(src.get("seat", i + 1)), "name": str(src.get("name", "Player")),
		"archetype": str(src.get("role_archetype", "")), "colorHex": str(src.get("color_hex", "#FFFFFF")),
		"cash": cash, "debt": 0, "tileIndex": tile, "prison": prison, "skipTurns": 0, "isBankrupt": false,
		"connected": true, "propertyIds": [], "netWorth": cash, "hasPendingMove": false,
	}

func _base(step: int) -> Dictionary:
	var props: Dictionary = {}
	for t in TileCatalog.tiles():
		var pid := str((t as Dictionary).get("property_id", ""))
		if pid != "":
			props[pid] = {"ownerId": null, "level": 0, "utilities": [], "mortgaged": false, "rent": 18000}
	var players: Array = [_player(0, 0, 1500000), _player(1, 5, 1420000), _player(2, 12, 1610000), _player(3, 20, 1380000)]
	var me := "" if _spectator else str((players[0] as Dictionary)["id"])
	var actions: Array = [] if _spectator else ["ROLL_DICE", "REQUEST_PAUSE"]
	var standings: Array = []
	var rank := 1
	for p in players:
		standings.append({"rank": rank, "playerId": p["id"], "name": p["name"], "cash": p["cash"], "propertyValue": 0, "buildingValue": 0, "debt": 0, "netWorth": p["netWorth"], "isBankrupt": false})
		rank += 1
	return {
		"schema": SnapshotModel.SCHEMA, "matchId": "demo-match", "snapshotVersion": step + 1, "stateHash": "demo%d" % step,
		"serverTimeMs": 0, "status": "ACTIVE", "turnPhase": "AWAITING_ROLL", "round": 1 + step / 4,
		"room": {"mode": "FRIENDLY", "objective": "TIMED_CHAMPIONSHIP", "prizeStructure": "WINNER_TAKES_ALL", "durationSec": 1800, "realValue": false, "platformFeePct": 0},
		"clock": {"playClockMs": 120000 + step * 1000, "remainingMs": 1680000, "turnDeadlineInMs": 45000},
		"viewer": {"role": "spectator" if _spectator else "player", "playerId": null if _spectator else me, "availableActions": actions},
		"currentPlayerId": (players[0] as Dictionary)["id"], "turnOrder": players.map(func(p): return p["id"]),
		"lastDice": null, "lastPath": [], "players": players, "properties": props, "activeEvent": null, "prisonTransit": null,
		"traffic": {"zones": []}, "trades": [],
		"pause": {"status": "ACTIVE", "requestedBy": null, "approvals": {}, "ready": {}},
		"season": {"current": null, "nextWindowInMs": 240000, "myObligationDue": false},
		"standings": standings, "banner": "Preview: %s" % scene_name(step), "recentEvents": [], "result": null,
		"capabilities": {"topUpAllowed": false, "topUpPacks": []},
	}

func _own(s: Dictionary, pid: String, owner_index: int, level: int, utilities: Array = []) -> void:
	var owner_id := str((s["players"][owner_index] as Dictionary)["id"])
	s["properties"][pid] = {"ownerId": owner_id, "level": level, "utilities": utilities, "mortgaged": false, "rent": 24000 * (level + 1)}
	(s["players"][owner_index] as Dictionary)["propertyIds"].append(pid)

func _event(s: Dictionary, category: String, title: String, subtitle: String, dialogue: String, scene_ref: String, tile: int, choices: Array, extra: Dictionary = {}) -> void:
	var target := str((s["players"][0] as Dictionary)["id"])
	var ev := {
		"instanceId": "demo-ev-%d" % int(s["snapshotVersion"]), "eventId": "evt_demo", "category": category, "title": title, "subtitle": subtitle,
		"dialogue": dialogue, "sceneRef": scene_ref, "targetPlayerId": target, "tileIndex": tile, "districtId": null, "isSeasonal": false,
		"checkpoint": null, "traffic": null, "choices": choices if not _spectator else null,
	}
	ev.merge(extra, true)
	s["activeEvent"] = ev
	s["turnPhase"] = "AWAITING_EVENT"
	s["viewer"]["availableActions"] = [] if _spectator else ["RESOLVE_EVENT_CHOICE"]
	(s["players"][0] as Dictionary)["tileIndex"] = tile

func get_snapshot(step: int) -> Dictionary:
	step = posmod(step, SCENES.size())
	var s := _base(step)
	var p0: Dictionary = s["players"][0]
	match step:
		1:
			p0["tileIndex"] = 4
			s["lastDice"] = [2, 2]
			s["lastPath"] = [1, 2, 3, 4]
			s["turnPhase"] = "AWAITING_ACTION"
			s["viewer"]["availableActions"] = [] if _spectator else ["BUY_PROPERTY", "DECLINE_PROPERTY", "REQUEST_PAUSE"]
		2:
			p0["tileIndex"] = 4
			_own(s, "prop_apapa_logistics", 0, 2)
			_own(s, "prop_epe_resort_land", 1, 1)
			s["turnPhase"] = "AWAITING_ACTION"
			s["viewer"]["availableActions"] = [] if _spectator else ["UPGRADE_PROPERTY", "TOGGLE_MORTGAGE", "INSTALL_UTILITY", "END_TURN"]
		3:
			p0["tileIndex"] = 4
			_own(s, "prop_apapa_logistics", 0, 4, ["util_solar_inverter", "util_backup_generator", "util_borehole_tank"])
			_own(s, "prop_lekki_phase1", 1, 3, ["util_waste_drainage"])
			_own(s, "prop_ikoyi_waterfront", 2, 2)
			_own(s, "prop_surulere_plaza", 3, 1)
			s["viewer"]["availableActions"] = [] if _spectator else ["UPGRADE_PROPERTY", "END_TURN"]
		4:
			_transit_counter += 1
			p0["tileIndex"] = 8
			p0["prison"] = {"prisonId": "kirikiri_prison", "vehicleId": "veh_yellow_danfo", "turnsRemaining": 2, "bailAmount": 150000}
			s["prisonTransit"] = {"assignmentId": "demo-transit-%d" % _transit_counter, "playerId": p0["id"], "prisonId": "kirikiri_prison", "vehicleId": "veh_yellow_danfo", "fromTile": 4, "toTile": 8, "startedPlayMs": s["clock"]["playClockMs"], "durationMs": 3500}
			s["viewer"]["availableActions"] = []
		5:
			_transit_counter += 1
			var p1: Dictionary = s["players"][1]
			p1["tileIndex"] = 24
			p1["prison"] = {"prisonId": "ikoyi_prison", "vehicleId": "veh_white_korope", "turnsRemaining": 2, "bailAmount": 300000}
			s["currentPlayerId"] = p1["id"]
			s["prisonTransit"] = {"assignmentId": "demo-transit-%d" % _transit_counter, "playerId": p1["id"], "prisonId": "ikoyi_prison", "vehicleId": "veh_white_korope", "fromTile": 21, "toTile": 24, "startedPlayMs": s["clock"]["playClockMs"], "durationMs": 3000}
			s["viewer"]["availableActions"] = []
		6:
			_event(s, "OMO_ONILE", "OMO ONILE ON SITE!", "Foundation levy", "Chairman, this land has a history. Settle us small and the work continues.", "res://scenes/events/OmoOnileEvent.tscn", 4,
				[{"id": "pay", "label": "Pay the levy (N120,000)", "cashDelta": -120000, "turnDelay": 0, "outcomeText": "Work resumes."}, {"id": "negotiate", "label": "Negotiate (N60,000, 1 turn delay)", "cashDelta": -60000, "turnDelay": 1, "outcomeText": "A tense peace."}])
		7:
			_event(s, "POLICE_CHECKPOINT", "POLICE CHECKPOINT!", "Apapa corridor", "Oga, park there. Particulars!", "res://scenes/events/AgberoEvent.tscn", 6,
				[{"id": "comply", "label": "Show your particulars", "cashDelta": 0, "turnDelay": 1, "outcomeText": "Cleared after a delay."}],
				{"checkpoint": {"type": "POLICE", "checkpointId": "police_apapa_corridor"}})
		8:
			_event(s, "AGBERO", "AGBERO UNION CHECKPOINT!", "Oshodi gate", "Boss, this route has its own collection.", "res://scenes/events/AgberoEvent.tscn", 2,
				[{"id": "pay_levy", "label": "Pay Union Levy (N35,000)", "cashDelta": -35000, "turnDelay": 0, "outcomeText": "Correct Chairman!"}, {"id": "negotiate", "label": "Negotiate (N18,000)", "cashDelta": -18000, "turnDelay": 0, "outcomeText": "Half-price ticket."}],
				{"checkpoint": {"type": "AGBERO", "checkpointId": "agbero_oshodi_gate"}})
		9:
			p0["tileIndex"] = 22
			s["traffic"] = {"zones": [{"zoneId": "gridlock_lekki_expressway", "title": "LEKKI GRIDLOCK", "message": "Traffic is not moving.", "districtId": "lekki", "affectedTileIndices": [21, 22, 23], "intensity": "HIGH", "vehicleQueueCount": 10, "untilRound": 6, "trappedPlayerIds": [p0["id"]], "alternativeRouteCost": 25000}]}
			p0["hasPendingMove"] = true
		10:
			_event(s, "FAMILY_ILEYA", "ILEYA FAMILY CONTRIBUTION", "The ram must be bought", "Your relatives have arrived for the festival.", "res://scenes/events/IleyaFamilyEvent.tscn", 16,
				[{"id": "buy_ram", "label": "Buy the ram (N90,000)", "cashDelta": -90000, "turnDelay": 0, "outcomeText": "Family is happy."}])
		11:
			_event(s, "FAMILY_CHRISTMAS", "CHRISTMAS AT HOME", "Cow and chicken", "The village expects you with a cow and chickens.", "res://scenes/events/ChristmasFamilyEvent.tscn", 16,
				[{"id": "host", "label": "Host the family (N140,000)", "cashDelta": -140000, "turnDelay": 0, "outcomeText": "A merry Christmas."}])
		12:
			_event(s, "OWAMBE", "OWAMBE SEASON", "Aso-ebi due", "The December parties are calling.", "res://scenes/events/OwambePartyEvent.tscn", 16,
				[{"id": "attend", "label": "Attend in style (N80,000)", "cashDelta": -80000, "turnDelay": 0, "outcomeText": "You danced all night."}])
		13:
			_event(s, "LAGOS_BABE_TAX", "LAGOS BABE TAX", "Soft-life lounge", "Dinner, shopping, repeat.", "res://scenes/events/LagosBabeTaxEvent.tscn", 26,
				[{"id": "pay", "label": "Treat her (N70,000)", "cashDelta": -70000, "turnDelay": 0, "outcomeText": "Worth it."}])
		14:
			_event(s, "UTILITY_WAHALA", "NEPA TAKE LIGHT", "Power cut", "No light in the whole district.", "res://scenes/events/UtilityWahalaEvent.tscn", 15,
				[{"id": "gen", "label": "Fuel the generator (N40,000)", "cashDelta": -40000, "turnDelay": 0, "outcomeText": "Lights are back."}])
		15:
			s["status"] = "PAUSED"
			s["pause"] = {"status": "PAUSED", "requestedBy": p0["id"], "approvals": {p0["id"]: true, (s["players"][1] as Dictionary)["id"]: true}, "ready": {p0["id"]: true}}
			s["viewer"]["availableActions"] = [] if _spectator else ["MARK_READY_TO_RESUME"]
		16:
			s["status"] = "COMPLETED"
			s["viewer"]["availableActions"] = []
			s["result"] = {
				"reason": "TIMER_EXPIRED", "winnerId": p0["id"], "completedAtPlayMs": 1800000,
				"standings": s["standings"],
				"prizeShares": [{"playerId": p0["id"], "rank": 1, "sharePct": 100}],
			}
	return s

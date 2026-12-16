class_name LudoTournament
extends RefCounted
## Knockout tournament manager for 8, 16, and 32 participants.
## Enforces max 4 players per Ludo match, unique match IDs, and verified winner advancement.

const SAMPLE_PLAYERS: Array[String] = [
	"Tunde_TRC", "Amaka_Lagos", "Chidi_99", "Zainab_K", "EmekaPro", "Sade_Vibe",
	"Kola_King", "NgoziStar", "Bola_Dice", "FemiAce", "Ifeoma_X", "DapoRunner",
	"YemiGold", "Chuka_NG", "Adaobi_Win", "SegunFast", "Halima_Q", "Obinna_7",
	"Tolu_Clans", "UcheMaster", "Rukayat_B", "Gideon_TRC", "Ejiro_3D", "Mide_Crown",
	"Kemi_Spark", "Nnamdi_Go", "Sola_Roll", "Aisha_Play", "Tobi_Champ", "Ebele_Ace",
	"Jide_Ludo", "Wunmi_Pro"
]

var tournament_id: String = ""
var size: int = 8 # 8, 16, or 32
var ruleset_id: int = LudoTypes.RulesetId.NAIJA
var rounds: Array = [] # Array of Array of MatchDict
var current_round: int = 0
var champion: String = ""
var human_name: String = "You"


func create_tournament(p_size: int, p_ruleset_id: int, p_human_name: String = "You") -> void:
	size = p_size if p_size in [8, 16, 32] else 8
	ruleset_id = p_ruleset_id
	human_name = p_human_name
	tournament_id = "TRC-TOUR-" + str(size) + "-" + str(randi_range(1000, 9999))
	champion = ""
	current_round = 0
	rounds.clear()

	# Build participant list with human in seat 0
	var entrants: Array[String] = [human_name]
	var pool: Array[String] = SAMPLE_PLAYERS.duplicate()
	pool.shuffle()
	for i in range(size - 1):
		entrants.append(pool[i % pool.size()])

	# Round 1: Opening matches of 4 players each
	var r1: Array = []
	var opening_matches: int = size / 4
	for m in range(opening_matches):
		var m_players: Array[String] = []
		for k in range(4):
			m_players.append(entrants[m * 4 + k])
		r1.append(_make_match("R1-M" + str(m + 1), 0, m_players))
	rounds.append(r1)

	if size == 8:
		# 2 opening matches of 4 -> 2-player Final
		rounds.append([_make_match("FINAL", 1, ["Winner R1-M1", "Winner R1-M2"])])
	elif size == 16:
		# 4 opening matches of 4 -> 4-player Final
		rounds.append([_make_match("FINAL", 1, ["Winner R1-M1", "Winner R1-M2", "Winner R1-M3", "Winner R1-M4"])])
	elif size == 32:
		# 8 opening matches of 4 -> 2 Semifinals of 4 -> 2-player Final
		var semis: Array = [
			_make_match("SF-1", 1, ["Winner R1-M1", "Winner R1-M2", "Winner R1-M3", "Winner R1-M4"]),
			_make_match("SF-2", 1, ["Winner R1-M5", "Winner R1-M6", "Winner R1-M7", "Winner R1-M8"]),
		]
		rounds.append(semis)
		rounds.append([_make_match("FINAL", 2, ["Winner SF-1", "Winner SF-2"])])


func _make_match(label: String, round_idx: int, p_names: Array[String]) -> Dictionary:
	return {
		"match_id": tournament_id + "-" + label,
		"label": label,
		"round": round_idx,
		"players": p_names,
		"status": "READY" if round_idx == 0 else "SCHEDULED",
		"winner": "",
		"ruleset_id": ruleset_id,
		"has_human": p_names.has(human_name),
	}


func get_human_active_match() -> Dictionary:
	if current_round >= rounds.size():
		return {}
	for m in rounds[current_round]:
		if m["has_human"] and m["status"] == "READY":
			return m
	return {}


func record_match_winner(match_id_str: String, winner_name: String) -> bool:
	for r_idx in range(rounds.size()):
		for m in rounds[r_idx]:
			if m["match_id"] == match_id_str:
				if not m["players"].has(winner_name):
					return false
				m["winner"] = winner_name
				m["status"] = "COMPLETED"
				_check_round_progression(r_idx)
				return true
	return false


func simulate_remaining_in_current_round(skip_human_match: bool = true) -> void:
	if current_round >= rounds.size():
		return
	for m in rounds[current_round]:
		if m["status"] == "COMPLETED":
			continue
		if skip_human_match and m["has_human"]:
			continue
		var p_list: Array = m["players"]
		var chosen: String = p_list[randi() % p_list.size()]
		m["winner"] = chosen
		m["status"] = "COMPLETED"
	_check_round_progression(current_round)


func _check_round_progression(r_idx: int) -> void:
	var r_matches: Array = rounds[r_idx]
	for m in r_matches:
		if m["status"] != "COMPLETED":
			return

	# All matches in r_idx are complete
	if r_idx == rounds.size() - 1:
		champion = r_matches[0]["winner"]
		current_round = rounds.size()
		return

	# Populate next round from verified winners
	var next_r: Array = rounds[r_idx + 1]
	var winners: Array[String] = []
	for m in r_matches:
		winners.append(str(m["winner"]))

	var per_match: int = winners.size() / next_r.size()
	for i in range(next_r.size()):
		var nm: Dictionary = next_r[i]
		var slice: Array[String] = []
		for k in range(per_match):
			slice.append(winners[i * per_match + k])
		nm["players"] = slice
		nm["status"] = "READY"
		nm["has_human"] = slice.has(human_name)

	current_round = r_idx + 1

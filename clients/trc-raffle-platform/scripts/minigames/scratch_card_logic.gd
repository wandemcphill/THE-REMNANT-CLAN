class_name ScratchCardLogic
extends RefCounted
## Pure logic for the Instant-Win Digital Scratch-Card Mini-Game (Gold, Silver, Bronze tiers).
## 3x3 interactive foil grid. Match 3 tier symbols to win tiered bonus raffle entries (+5 to +25 TRC).

const GRID_SIZE: int = 9
const TIER_GOLD: String = "GOLD"
const TIER_SILVER: String = "SILVER"
const TIER_BRONZE: String = "BRONZE"
const TIER_CONSOLATION: String = "CONSOLATION"

const REWARD_BY_TIER: Dictionary = {
	"GOLD": 25,
	"SILVER": 15,
	"BRONZE": 8,
	"CONSOLATION": 5,
}

const SYMBOL_BY_TIER: Dictionary = {
	"GOLD": {"code": "GOLD", "glyph": "★", "title": "GOLD CROWN", "colour_hex": "#F2D272"},
	"SILVER": {"code": "SILVER", "glyph": "◆", "title": "SILVER STAR", "colour_hex": "#CBD5E1"},
	"BRONZE": {"code": "BRONZE", "glyph": "●", "title": "BRONZE SEAL", "colour_hex": "#D98A4E"},
	"STUDIO": {"code": "STUDIO", "glyph": "▲", "title": "STUDIO MIC", "colour_hex": "#38BDF8"},
	"FIBRE": {"code": "FIBRE", "glyph": "✦", "title": "FIBRE WAVE", "colour_hex": "#24C17E"},
}

var card_id: String = ""
var affiliate_id: String = "lagos_meridian"
var affiliate_name: String = "Lagos Meridian Fibre Affiliates"
var issued_tier: String = TIER_BRONZE
var cells: Array[String] = []
var revealed: Array[bool] = []
var scratch_progress: Array[float] = []
var winning_indices: Array[int] = []
var is_completed: bool = false
var reward_claimed: bool = false


func load_card(card_payload: Dictionary) -> bool:
	var raw_cells: Variant = card_payload.get("cells", [])
	if not (raw_cells is Array) or raw_cells.size() != GRID_SIZE:
		return false
	card_id = str(card_payload.get("card_id", ""))
	affiliate_id = str(card_payload.get("affiliate_id", "lagos_meridian"))
	affiliate_name = str(card_payload.get("affiliate_name", "Lagos Meridian Fibre Affiliates"))
	issued_tier = str(card_payload.get("tier", TIER_BRONZE))
	cells.clear()
	revealed.clear()
	scratch_progress.clear()
	for c in raw_cells:
		cells.append(str(c))
		revealed.append(false)
		scratch_progress.append(0.0)
	winning_indices = _compute_winning_indices()
	is_completed = false
	reward_claimed = false
	return true


func scratch_cell(index: int, amount: float = 1.0) -> bool:
	## Applies scratch progress to a cell. Returns true on the call that finishes revealing the cell.
	if index < 0 or index >= GRID_SIZE:
		return false
	if revealed[index]:
		return false
	scratch_progress[index] = clampf(scratch_progress[index] + maxf(0.0, amount), 0.0, 1.0)
	if scratch_progress[index] >= 0.99:
		revealed[index] = true
		scratch_progress[index] = 1.0
		_check_completion()
		return true
	return false


func reveal_all() -> int:
	## Reveals all remaining unrevealed cells. Returns the number of newly revealed cells.
	var newly_revealed: int = 0
	for i in range(GRID_SIZE):
		if not revealed[i]:
			revealed[i] = true
			scratch_progress[i] = 1.0
			newly_revealed += 1
	_check_completion()
	return newly_revealed


func get_revealed_count() -> int:
	var count: int = 0
	for r in revealed:
		if r:
			count += 1
	return count


func get_resolved_tier() -> String:
	var counts: Dictionary = {}
	for code in cells:
		counts[code] = int(counts.get(code, 0)) + 1
	if int(counts.get("GOLD", 0)) >= 3:
		return TIER_GOLD
	if int(counts.get("SILVER", 0)) >= 3:
		return TIER_SILVER
	if int(counts.get("BRONZE", 0)) >= 3:
		return TIER_BRONZE
	return TIER_CONSOLATION


func calculate_bonus_entries_trc() -> int:
	var tier: String = get_resolved_tier()
	return int(REWARD_BY_TIER.get(tier, 5))


func get_tier_display_name() -> String:
	match get_resolved_tier():
		TIER_GOLD:
			return "GOLD TIER JACKPOT"
		TIER_SILVER:
			return "SILVER TIER PRIZE"
		TIER_BRONZE:
			return "BRONZE TIER PRIZE"
		_:
			return "STUDIO BONUS PRIZE"


func _check_completion() -> void:
	if get_revealed_count() >= GRID_SIZE:
		is_completed = true


func _compute_winning_indices() -> Array[int]:
	var tier: String = get_resolved_tier()
	var indices: Array[int] = []
	if tier == TIER_CONSOLATION:
		return indices
	for i in range(cells.size()):
		if cells[i] == tier:
			indices.append(i)
	return indices


static func build_card_cells_for_tier(tier: String, seed_value: int) -> Array[String]:
	## Deterministically constructs a 3x3 symbol layout for the backend-supplied tier.
	var decoys: Array[String] = ["STUDIO", "FIBRE", "BRONZE", "SILVER", "GOLD"]
	decoys.erase(tier)
	var result: Array[String] = []
	if tier == TIER_GOLD or tier == TIER_SILVER or tier == TIER_BRONZE:
		# Place exactly 3 matching tier symbols and 6 non-triplicating decoys
		for _i in range(3):
			result.append(tier)
		for i in range(6):
			var d_idx: int = (i / 2) % decoys.size()
			result.append(decoys[d_idx])
	else:
		# Consolation: no symbol appears 3 times (max 2 each)
		var pool: Array[String] = ["GOLD", "GOLD", "SILVER", "SILVER", "BRONZE", "BRONZE", "STUDIO", "STUDIO", "FIBRE"]
		result = pool

	# Deterministic Fisher-Yates shuffle using seed_value
	var rng := RandomNumberGenerator.new()
	rng.seed = int(seed_value)
	for i in range(result.size() - 1, 0, -1):
		var j: int = rng.randi_range(0, i)
		var tmp: String = result[i]
		result[i] = result[j]
		result[j] = tmp
	return result

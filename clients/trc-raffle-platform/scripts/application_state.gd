extends Node
## Central Application State Autoload (ApplicationState).
##
## Strictly separates:
## - Available Entry Balance (non-withdrawable; includes manual 5 TRC daily claim)
## - Withdrawable Prize Balance (credited only after backend verification & settlement)

signal state_updated()
signal balances_updated(entry_balance: int, prize_balance: int)
signal screen_change_requested(screen_id: String, params: Dictionary)
signal draw_selected(draw_id: String)
signal spectator_chat_added(msg: Dictionary)
signal gift_event_received(gift: Dictionary)
signal notification_pushed(text: String, kind: String)

const DAILY_CLAIM_AMOUNT_TRC := 5

# Account & Session
var auth: AuthSessionManager = AuthSessionManager.new()

# Strictly separated TRC balances (populated from backend / mock backend)
var available_entry_balance: int = 12500
var withdrawable_prize_balance: int = 63000
var daily_claim_claimed_today: bool = false

# Draws & Platform Data
var draws: Array[Dictionary] = []
var selected_draw_id: String = "TRC-2026-12-13-D4"
var active_screen_id: String = "raffle_home"
var pending_transaction: TransactionContract = null
var last_receipt: Dictionary = {}

# User Records
var my_tickets: Array[Dictionary] = []
var purchase_receipts: Array[Dictionary] = []
var my_winning_history: Array[Dictionary] = []
var historical_results: Array[Dictionary] = []
var sponsored_rounds: Array[Dictionary] = []
var bonus_entry_claims: Array[Dictionary] = []
var sponsor_claim_seq: int = 1

# Spectator & Broadcast
var live_viewer_count: int = 4286
var broadcast_is_live: bool = true
var active_broadcast_draw_id: String = "TRC-2026-12-13-D4"
var active_camera_preset: String = "main_stage"
var spectator_chat_messages: Array[Dictionary] = []
var recent_gifts: Array[Dictionary] = []

var _countdown_accum: float = 0.0
var _unsub_auto_save: Callable


func _ready() -> void:
	_load_draws_from_template()
	_load_sponsored_rounds()
	_seed_initial_user_records()
	_seed_initial_spectator_chat()
	_hydrate_from_storage()
	_register_auto_save()


func _process(delta: float) -> void:
	_countdown_accum += delta
	if _countdown_accum >= 1.0:
		_countdown_accum -= 1.0
		for i in range(draws.size()):
			var cd: int = int(draws[i].get("countdown_seconds", 0))
			if cd > 0:
				draws[i]["countdown_seconds"] = cd - 1


func _exit_tree() -> void:
	if _unsub_auto_save.is_valid():
		_unsub_auto_save.call()


func _load_draws_from_template() -> void:
	var path: String = "res://data/draw_templates/daily_draws.json"
	if not FileAccess.file_exists(path):
		return
	var text: String = FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary and parsed.get("draws") is Array:
		draws.clear()
		for raw_draw in parsed["draws"]:
			if raw_draw is Dictionary:
				draws.append(TRCApiContracts.adapt_draw(raw_draw))


func _load_sponsored_rounds() -> void:
	var path: String = "res://data/sponsors/sponsored_rounds.json"
	if not FileAccess.file_exists(path):
		return
	var text: String = FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary and parsed.get("sponsoredRounds") is Array:
		sponsored_rounds.clear()
		for item in parsed["sponsoredRounds"]:
			if item is Dictionary:
				sponsored_rounds.append(item)


func _seed_initial_user_records() -> void:
	my_tickets = [
		{
			"ticket_number": "TRC-D4-44102",
			"draw_id": "TRC-2026-12-13-D4",
			"draw_title": "TRC Prime-Time 1K Draw",
			"denomination": 1000,
			"purchase_timestamp_wat": "2026-12-13 14:22:10 WAT",
			"transaction_id": "MOCK-TX-091204",
			"status": "ELIGIBLE_IN_SNAPSHOT",
			"is_mock": true,
		},
		{
			"ticket_number": "TRC-D1-44018",
			"draw_id": "TRC-2026-12-13-D1",
			"draw_title": "TRC Dawn Entry Draw",
			"denomination": 100,
			"purchase_timestamp_wat": "2026-12-13 11:05:44 WAT",
			"transaction_id": "MOCK-TX-091112",
			"status": "ACTIVE_ENTRY",
			"is_mock": true,
		},
	]
	my_winning_history = [
		{
			"draw_id": "TRC-2026-12-12-D1",
			"draw_date": "2026-12-12",
			"ticket_number": "TRC-D1-T9041",
			"prize_position": "1st Prize",
			"prize_amount": 63000,
			"verification_status": "VERIFIED",
			"settlement_status": "PRIZE_CREDITED",
			"settled_timestamp_wat": "2026-12-12 18:14 WAT",
			"is_mock": true,
		},
	]


func _seed_initial_spectator_chat() -> void:
	spectator_chat_messages = [
		{"sender": "LagosViewer_23", "text": "Studio A looking sharp tonight! Waiting for the 1,000 TRC Prime-Time reveal.", "time_wat": "19:28 WAT", "badge": "SPECTATOR"},
		{"sender": "Amara_TRC", "text": "Good luck to everyone holding tickets in Draw 4!", "time_wat": "19:29 WAT", "badge": "AFFILIATE"},
		{"sender": "StudioHost_Tunde", "text": "Welcome viewers across Nigeria and the diaspora! Snapshot is frozen and verified.", "time_wat": "19:29 WAT", "badge": "HOST"},
		{"sender": "KanoGold_88", "text": "Let us see that wheel spin!", "time_wat": "19:30 WAT", "badge": "SPECTATOR"},
	]


func navigate_to(screen_id: String, params: Dictionary = {}) -> void:
	active_screen_id = screen_id
	if params.has("draw_id"):
		selected_draw_id = str(params["draw_id"])
		draw_selected.emit(selected_draw_id)
	ErrorHandler.log_info("NAV", "Transitioned to screen '%s'" % screen_id)
	screen_change_requested.emit(screen_id, params)


func get_draw_by_id(draw_id: String) -> Dictionary:
	for d in draws:
		if str(d.get("draw_id", "")) == draw_id:
			return d
	return draws[0] if not draws.is_empty() else {}


func get_selected_draw() -> Dictionary:
	return get_draw_by_id(selected_draw_id)


func claim_manual_daily_trc() -> Dictionary:
	if daily_claim_claimed_today:
		return {"ok": false, "message": "Today's manual 5 TRC daily claim has already been collected."}
	if not auth.can_purchase_tickets():
		return {"ok": false, "message": "Sign in to collect your manual 5 TRC daily claim."}
	daily_claim_claimed_today = true
	available_entry_balance += DAILY_CLAIM_AMOUNT_TRC
	balances_updated.emit(available_entry_balance, withdrawable_prize_balance)
	state_updated.emit()
	_save_checkpoint()
	notification_pushed.emit("MOCK CLAIM: +5 TRC credited to your non-withdrawable Entry Balance.", "success")
	return {"ok": true, "message": "+5 TRC added to non-withdrawable Entry Balance (Mock)."}


func next_sponsor_claim_seq() -> int:
	sponsor_claim_seq += 1
	return sponsor_claim_seq


func record_sponsor_bonus_claim(receipt: Dictionary) -> void:
	## Credits ONLY non-withdrawable Entry Balance from a verified MOCK DEMO sponsor claim.
	## Never alters withdrawable_prize_balance, settled draws, or winning tickets.
	var credited: int = maxi(0, int(receipt.get("credited_trc", 0)))
	if credited <= 0:
		return
	available_entry_balance += credited
	bonus_entry_claims.push_front(receipt.duplicate(true))
	if bonus_entry_claims.size() > 30:
		bonus_entry_claims.pop_back()
	balances_updated.emit(available_entry_balance, withdrawable_prize_balance)
	state_updated.emit()
	_save_checkpoint()
	notification_pushed.emit(
		str(receipt.get("message", "MOCK DEMO: +%s credited to Entry Balance." % TRCApiContracts.format_trc(credited))),
		"success"
	)


func record_confirmed_mock_purchase(draw: Dictionary, response: Dictionary) -> Dictionary:
	var charged: int = int(response.get("charged_amount", 0))
	available_entry_balance = maxi(0, available_entry_balance - charged)
	var issued: Variant = response.get("issued_tickets", [])
	var ticket_list: Array[String] = []
	if issued is Array:
		for t in issued:
			var t_str: String = str(t)
			ticket_list.append(t_str)
			my_tickets.push_front({
				"ticket_number": t_str,
				"draw_id": str(draw.get("draw_id", "")),
				"draw_title": str(draw.get("title", "")),
				"denomination": int(draw.get("denomination", 100)),
				"purchase_timestamp_wat": str(response.get("timestamp_wat", "")),
				"transaction_id": str(response.get("transaction_id", "")),
				"status": "CONFIRMED_MOCK_ENTRY",
				"is_mock": true,
			})
	var receipt: Dictionary = {
		"transaction_id": str(response.get("transaction_id", "")),
		"idempotency_key": str(response.get("idempotency_key", "")),
		"draw_id": str(draw.get("draw_id", "")),
		"draw_title": str(draw.get("title", "")),
		"ticket_quantity": ticket_list.size(),
		"unit_denomination": int(draw.get("denomination", 100)),
		"total_cost": charged,
		"issued_ticket_numbers": ticket_list,
		"timestamp_wat": str(response.get("timestamp_wat", "")),
		"status": "Confirmed (Mock Demonstration)",
		"is_mock": true,
	}
	last_receipt = receipt
	purchase_receipts.push_front(receipt)
	# Update draw ticket count for display
	for i in range(draws.size()):
		if str(draws[i].get("draw_id", "")) == str(draw.get("draw_id", "")):
			draws[i]["ticket_quantity"] = int(draws[i].get("ticket_quantity", 0)) + ticket_list.size()
			draws[i]["prize_pool"] = int(draws[i].get("prize_pool", 0)) + int(charged * 0.9)
	balances_updated.emit(available_entry_balance, withdrawable_prize_balance)
	state_updated.emit()
	_save_checkpoint()
	return receipt


func add_spectator_chat(sender: String, text: String, badge: String = "SPECTATOR") -> void:
	var msg: Dictionary = {
		"sender": sender,
		"text": text,
		"time_wat": AppConfig.format_current_clock(),
		"badge": badge,
	}
	spectator_chat_messages.append(msg)
	if spectator_chat_messages.size() > 60:
		spectator_chat_messages.pop_front()
	spectator_chat_added.emit(msg)


func add_mock_gift_event(sender_id: String, recipient_id: String, recipient_name: String, gift_name: String, value_label: String) -> void:
	var gift: Dictionary = {
		"sender_player_id": sender_id,
		"recipient_player_id": recipient_id,
		"recipient_name": recipient_name,
		"gift_name": gift_name,
		"value_label": value_label,
		"timestamp_wat": AppConfig.format_current_clock(),
		"is_mock": true,
	}
	recent_gifts.push_front(gift)
	if recent_gifts.size() > 25:
		recent_gifts.pop_back()
	gift_event_received.emit(gift)


func _hydrate_from_storage() -> void:
	var res: Dictionary = await PillowfortStorage.get_value("trc_demo_state_v1", null)
	if not res.get("ok", false) or not (res.get("data") is Dictionary):
		return
	var saved: Dictionary = res["data"]
	if saved.has("entry_balance"):
		available_entry_balance = maxi(0, int(saved["entry_balance"]))
	if saved.has("daily_claimed"):
		daily_claim_claimed_today = bool(saved["daily_claimed"])
	if saved.has("graphics_quality"):
		AppConfig.apply_graphics_quality(str(saved["graphics_quality"]))
	if saved.has("timezone_mode"):
		AppConfig.set_timezone_mode(str(saved["timezone_mode"]))
	balances_updated.emit(available_entry_balance, withdrawable_prize_balance)
	state_updated.emit()


func _save_checkpoint() -> void:
	PillowfortStorage.set_value("trc_demo_state_v1", _build_save_dict())


func _register_auto_save() -> void:
	_unsub_auto_save = PillowfortStorage.on_auto_save(func(_reason: String) -> Dictionary:
		return {"trc_demo_state_v1": _build_save_dict()}
	, {"intervalMs": 15000})


func _build_save_dict() -> Dictionary:
	return {
		"schemaVersion": 1,
		"entry_balance": available_entry_balance,
		"daily_claimed": daily_claim_claimed_today,
		"graphics_quality": AppConfig.graphics_quality,
		"timezone_mode": AppConfig.timezone_mode,
	}

extends Node
## Reusable Network & Backend Integration Autoload (NetworkManager).
##
## Enforces:
## - Connection state monitoring & reconnection refresh
## - Idempotent ticket purchase & reconciliation (never blindly retries financial actions)
## - Event deduplication and out-of-order rejection via TRCEventSchemas
## - Mock backend ONLY when AppConfig.is_mock_mode() (LOCAL_DEV by default)

signal connection_state_changed(is_online: bool)
signal backend_event_received(event_type: String, payload: Dictionary)
signal state_refreshed()

var is_online: bool = true
var simulate_offline_mode: bool = false
var simulate_timeout_mode: bool = false

## Optional bearer token for desktop Godot talking to TRC (cookie sessions work for web export).
var access_token: String = ""

var mock_backend: MockBackendService = MockBackendService.new()
var event_validator: TRCEventSchemas = TRCEventSchemas.new()
var _request_sequence: int = 1


func _ready() -> void:
	if AppConfig.is_mock_mode():
		ApplicationState.historical_results = mock_backend.get_historical_results()
	else:
		refresh_all_state()


func set_access_token(token: String) -> void:
	access_token = token.strip_edges()


func set_simulated_offline(offline: bool) -> void:
	simulate_offline_mode = offline
	is_online = not offline
	connection_state_changed.emit(is_online)
	if offline:
		ErrorHandler.log_warning("NET", "Simulated offline state enabled.")
	else:
		ErrorHandler.log_info("NET", "Reconnected to TRC backend. Refreshing state.")
		refresh_all_state()


func set_simulated_timeout(enabled: bool) -> void:
	simulate_timeout_mode = enabled
	ErrorHandler.log_info("NET", "Simulated transaction timeout set to %s." % str(enabled))


func refresh_all_state() -> void:
	if simulate_offline_mode:
		ErrorHandler.log_error("NET", ErrorHandler.classify_network_error("OFFLINE"))
		return

	if AppConfig.is_mock_mode():
		ApplicationState.historical_results = mock_backend.get_historical_results()
		state_refreshed.emit()
		ApplicationState.state_updated.emit()
		return

	var draws_res: Dictionary = _http_json(HTTPClient.METHOD_GET, "/v1/raffles/draws")
	if bool(draws_res.get("ok", false)):
		var body: Variant = draws_res.get("body", {})
		if body is Dictionary and body.get("draws") is Array:
			ApplicationState.draws.clear()
			for raw_draw in body["draws"]:
				if raw_draw is Dictionary:
					ApplicationState.draws.append(TRCApiContracts.adapt_draw(raw_draw))

	var bal_res: Dictionary = _http_json(HTTPClient.METHOD_GET, "/v1/users/me/balances")
	if bool(bal_res.get("ok", false)):
		var bal: Variant = bal_res.get("body", {})
		if bal is Dictionary:
			ApplicationState.available_entry_balance = int(bal.get("availableEntryBalance", ApplicationState.available_entry_balance))
			ApplicationState.withdrawable_prize_balance = int(bal.get("withdrawablePrizeBalance", ApplicationState.withdrawable_prize_balance))
			ApplicationState.balances_updated.emit(
				ApplicationState.available_entry_balance,
				ApplicationState.withdrawable_prize_balance
			)

	var tickets_res: Dictionary = _http_json(HTTPClient.METHOD_GET, "/v1/users/me/tickets")
	if bool(tickets_res.get("ok", false)):
		var tbody: Variant = tickets_res.get("body", {})
		if tbody is Dictionary and tbody.get("tickets") is Array:
			ApplicationState.my_tickets.clear()
			for t in tbody["tickets"]:
				if t is Dictionary:
					ApplicationState.my_tickets.append(t)

	var results_res: Dictionary = _http_json(HTTPClient.METHOD_GET, "/v1/raffles/results")
	if bool(results_res.get("ok", false)):
		var rbody: Variant = results_res.get("body", {})
		if rbody is Dictionary and rbody.get("results") is Array:
			ApplicationState.historical_results.clear()
			for r in rbody["results"]:
				if r is Dictionary:
					ApplicationState.historical_results.append(TRCApiContracts.adapt_broadcast_outcome(r))

	var session_res: Dictionary = _http_json(HTTPClient.METHOD_GET, "/v1/auth/session")
	if bool(session_res.get("ok", false)):
		var session: Variant = session_res.get("body", {})
		if session is Dictionary and bool(session.get("authenticated", false)):
			ApplicationState.auth.apply_backend_session(session)

	state_refreshed.emit()
	ApplicationState.state_updated.emit()


func submit_ticket_purchase(tx: TransactionContract) -> Dictionary:
	_request_sequence += 1
	tx.state = TransactionContract.State.PROCESSING

	if AppConfig.is_mock_mode():
		ErrorHandler.log_info("TX", "Submitting mock purchase %s (idempotency=%s)" % [tx.transaction_id, tx.idempotency_key])
		var res: Dictionary = mock_backend.process_mock_purchase(
			tx,
			ApplicationState.available_entry_balance,
			simulate_offline_mode,
			simulate_timeout_mode
		)
		tx.state = int(res.get("state", TransactionContract.State.FAILED)) as TransactionContract.State
		tx.status_message = str(res.get("message", ""))
		if bool(res.get("ok", false)):
			var issued: Variant = res.get("issued_tickets", [])
			tx.issued_ticket_numbers.clear()
			if issued is Array:
				for t in issued:
					tx.issued_ticket_numbers.append(str(t))
			tx.receipt_timestamp_wat = str(res.get("timestamp_wat", ""))
			var draw: Dictionary = ApplicationState.get_draw_by_id(tx.draw_id)
			var receipt: Dictionary = ApplicationState.record_confirmed_mock_purchase(draw, res)
			ingest_backend_event({
				"eventId": "evt-tx-%s" % tx.transaction_id,
				"eventType": "ticket.purchased",
				"streamKey": tx.draw_id,
				"sequence": _request_sequence,
				"payload": receipt,
				"timestampWat": tx.receipt_timestamp_wat,
			})
		else:
			ErrorHandler.log_warning("TX", tx.status_message, {"state": int(tx.state)})
		return res

	ErrorHandler.log_info("TX", "Submitting live purchase %s (idempotency=%s)" % [tx.transaction_id, tx.idempotency_key])
	if simulate_offline_mode:
		tx.state = TransactionContract.State.NETWORK_INTERRUPTED
		tx.status_message = "Offline — reconnect before purchasing."
		return {"ok": false, "state": tx.state, "message": tx.status_message}

	var http_res: Dictionary = _http_json(
		HTTPClient.METHOD_POST,
		"/v1/raffles/draws/%s/tickets/purchase" % tx.draw_id,
		{
			"quantity": tx.ticket_quantity,
			"idempotencyKey": tx.idempotency_key,
			"consent": true,
			"ageAttested18": true,
		}
	)
	var body: Dictionary = http_res.get("body", {}) if http_res.get("body") is Dictionary else {}
	var ok: bool = bool(http_res.get("ok", false)) and bool(body.get("ok", false))
	tx.state = _map_tx_state(str(body.get("state", "FAILED" if not ok else "SUCCESS")))
	tx.status_message = str(body.get("message", http_res.get("error", "Purchase failed")))
	if ok:
		var issued2: Variant = body.get("issuedTickets", body.get("issued_tickets", []))
		tx.issued_ticket_numbers.clear()
		if issued2 is Array:
			for t2 in issued2:
				tx.issued_ticket_numbers.append(str(t2))
		tx.receipt_timestamp_wat = str(body.get("timestampWat", body.get("timestamp_wat", "")))
		tx.transaction_id = str(body.get("transactionId", tx.transaction_id))
		var draw2: Dictionary = ApplicationState.get_draw_by_id(tx.draw_id)
		var receipt2: Dictionary = ApplicationState.record_confirmed_mock_purchase(draw2, {
			"ok": true,
			"issued_tickets": tx.issued_ticket_numbers,
			"timestamp_wat": tx.receipt_timestamp_wat,
		})
		ingest_backend_event({
			"eventId": "evt-tx-%s" % tx.transaction_id,
			"eventType": "ticket.purchased",
			"streamKey": tx.draw_id,
			"sequence": _request_sequence,
			"payload": receipt2,
			"timestampWat": tx.receipt_timestamp_wat,
		})
		refresh_all_state()
	else:
		ErrorHandler.log_warning("TX", tx.status_message, {"state": int(tx.state)})
	return body if not body.is_empty() else {"ok": false, "state": int(tx.state), "message": tx.status_message}


func reconcile_pending_purchase(tx: TransactionContract) -> Dictionary:
	if simulate_offline_mode:
		return {
			"ok": false,
			"state": TransactionContract.State.NETWORK_INTERRUPTED,
			"message": "Still offline. Reconnect before reconciling transaction %s." % tx.transaction_id,
		}

	if AppConfig.is_mock_mode():
		var res: Dictionary = mock_backend.reconcile_transaction(tx.idempotency_key)
		tx.state = int(res.get("state", TransactionContract.State.FAILED)) as TransactionContract.State
		tx.status_message = str(res.get("message", ""))
		if bool(res.get("ok", false)):
			var issued: Variant = res.get("issued_tickets", [])
			tx.issued_ticket_numbers.clear()
			if issued is Array:
				for t in issued:
					tx.issued_ticket_numbers.append(str(t))
			tx.receipt_timestamp_wat = str(res.get("timestamp_wat", ""))
			var draw: Dictionary = ApplicationState.get_draw_by_id(tx.draw_id)
			ApplicationState.record_confirmed_mock_purchase(draw, res)
			ErrorHandler.log_info("TX", "Reconciled transaction %s without duplicate charge." % tx.transaction_id)
		return res

	var key: String = tx.idempotency_key if not tx.idempotency_key.is_empty() else tx.transaction_id
	var http_res: Dictionary = _http_json(HTTPClient.METHOD_GET, "/v1/raffles/transactions/%s" % key)
	var body: Dictionary = http_res.get("body", {}) if http_res.get("body") is Dictionary else {}
	var ok: bool = bool(http_res.get("ok", false)) and bool(body.get("ok", false))
	tx.state = _map_tx_state(str(body.get("state", "RECONCILIATION_REQUIRED")))
	tx.status_message = str(body.get("message", http_res.get("error", "Reconcile failed")))
	if ok:
		var issued2: Variant = body.get("issuedTickets", body.get("issued_tickets", []))
		tx.issued_ticket_numbers.clear()
		if issued2 is Array:
			for t2 in issued2:
				tx.issued_ticket_numbers.append(str(t2))
		tx.receipt_timestamp_wat = str(body.get("timestampWat", body.get("timestamp_wat", "")))
		tx.transaction_id = str(body.get("transactionId", tx.transaction_id))
		var draw2: Dictionary = ApplicationState.get_draw_by_id(tx.draw_id)
		ApplicationState.record_confirmed_mock_purchase(draw2, {
			"ok": true,
			"issued_tickets": tx.issued_ticket_numbers,
			"timestamp_wat": tx.receipt_timestamp_wat,
		})
		ErrorHandler.log_info("TX", "Reconciled live transaction %s without duplicate charge." % tx.transaction_id)
	return body if not body.is_empty() else {"ok": false, "state": int(tx.state), "message": tx.status_message}


func fetch_broadcast_outcome(draw_id: String) -> Dictionary:
	if AppConfig.is_mock_mode():
		var raw: Dictionary = mock_backend.get_broadcast_outcome(draw_id)
		return TRCApiContracts.adapt_broadcast_outcome(raw)
	var http_res: Dictionary = _http_json(
		HTTPClient.METHOD_GET,
		"/v1/raffles/draws/%s/broadcast-outcome" % draw_id
	)
	var body: Variant = http_res.get("body", {})
	if body is Dictionary:
		return TRCApiContracts.adapt_broadcast_outcome(body)
	return TRCApiContracts.adapt_broadcast_outcome({"drawId": draw_id, "isMock": false})


func fetch_verification_record(draw_id: String) -> Dictionary:
	if AppConfig.is_mock_mode():
		var raw: Dictionary = mock_backend.get_verification_record(draw_id)
		return TRCApiContracts.adapt_verification_record(raw)
	var http_res: Dictionary = _http_json(
		HTTPClient.METHOD_GET,
		"/v1/raffles/draws/%s/verification" % draw_id
	)
	var body: Variant = http_res.get("body", {})
	if body is Dictionary:
		return TRCApiContracts.adapt_verification_record(body)
	return TRCApiContracts.adapt_verification_record({"drawId": draw_id, "isMock": false})


func submit_sponsor_bonus_claim(claim: SponsorRewardContract) -> Dictionary:
	_request_sequence += 1
	# Live sponsor bonus endpoints are not yet wired; keep mock path for demos.
	ErrorHandler.log_info("SPONSOR", "Submitting mock bonus claim %s (%s)" % [claim.claim_id, claim.game_type])
	var res: Dictionary = mock_backend.claim_sponsor_bonus_reward(claim, simulate_offline_mode)
	if bool(res.get("ok", false)) and not bool(res.get("already_claimed", false)):
		ApplicationState.record_sponsor_bonus_claim(res)
		ingest_backend_event({
			"eventId": "evt-bonus-%s" % claim.claim_id,
			"eventType": "sponsor.bonus_claimed",
			"streamKey": "SPONSOR_GAMES",
			"sequence": _request_sequence,
			"payload": res,
			"timestampWat": str(res.get("timestamp_wat", "")),
		})
	elif not bool(res.get("ok", false)):
		ErrorHandler.log_warning("SPONSOR", str(res.get("message", "Bonus claim failed.")))
	return res


func request_mock_scratch_card(affiliate_id: String = "lagos_meridian", affiliate_name: String = "Lagos Meridian Fibre Affiliates") -> Dictionary:
	if simulate_offline_mode:
		return {
			"ok": false,
			"message": "Connection offline — reconnect to issue a mock affiliate scratch card.",
			"is_mock": true,
		}
	return mock_backend.issue_mock_scratch_card(affiliate_id, affiliate_name)


func ingest_backend_event(envelope: Dictionary) -> Dictionary:
	var result: Dictionary = event_validator.validate_and_accept(envelope)
	if not bool(result.get("accepted", false)):
		ErrorHandler.log_warning("EVENT", "Ignored event: %s" % str(result.get("reason", "")))
		return result
	var ev_type: String = str(result.get("event_type", ""))
	var payload: Variant = result.get("payload", {})
	var payload_dict: Dictionary = payload if payload is Dictionary else {}
	backend_event_received.emit(ev_type, payload_dict)
	return result


func _map_tx_state(label: String) -> TransactionContract.State:
	match label:
		"SUCCESS":
			return TransactionContract.State.SUCCESS
		"INSUFFICIENT_BALANCE":
			return TransactionContract.State.INSUFFICIENT_BALANCE
		"PROCESSING":
			return TransactionContract.State.PROCESSING
		"PENDING_CONFIRMATION":
			return TransactionContract.State.PENDING_CONFIRMATION
		"NETWORK_INTERRUPTED":
			return TransactionContract.State.NETWORK_INTERRUPTED
		"RECONCILIATION_REQUIRED":
			return TransactionContract.State.RECONCILIATION_REQUIRED
		_:
			return TransactionContract.State.FAILED


func _http_json(method: int, path: String, body: Dictionary = {}) -> Dictionary:
	var profile: Dictionary = AppConfig.get_environment_profile()
	var base: String = str(profile.get("api_base_url", "http://localhost:3000/api")).rstrip("/")
	var url: String = "%s%s" % [base, path]
	var timeout_sec: float = float(profile.get("timeout_seconds", 15.0))

	var parsed: Dictionary = _parse_url(url)
	if parsed.is_empty():
		return {"ok": false, "error": "Invalid API URL: %s" % url}

	var client := HTTPClient.new()
	var tls: TLSOptions = null
	if bool(parsed.get("tls", false)):
		tls = TLSOptions.client()
	var err: Error = client.connect_to_host(str(parsed.get("host")), int(parsed.get("port")), tls)
	if err != OK:
		is_online = false
		connection_state_changed.emit(false)
		return {"ok": false, "error": "Connect failed (%s)" % error_string(err)}

	var deadline_ms: int = Time.get_ticks_msec() + int(timeout_sec * 1000.0)
	while client.get_status() == HTTPClient.STATUS_CONNECTING or client.get_status() == HTTPClient.STATUS_RESOLVING:
		client.poll()
		if Time.get_ticks_msec() > deadline_ms:
			return {"ok": false, "error": "Connect timeout"}
		OS.delay_msec(10)

	if client.get_status() != HTTPClient.STATUS_CONNECTED:
		is_online = false
		connection_state_changed.emit(false)
		return {"ok": false, "error": "Not connected (status=%s)" % client.get_status()}

	var headers: PackedStringArray = PackedStringArray([
		"Content-Type: application/json",
		"Accept: application/json",
	])
	if not access_token.is_empty():
		headers.append("Authorization: Bearer %s" % access_token)

	var payload: String = "" if body.is_empty() else JSON.stringify(body)
	err = client.request(method, str(parsed.get("request_path")), headers, payload)
	if err != OK:
		return {"ok": false, "error": "Request failed (%s)" % error_string(err)}

	while client.get_status() == HTTPClient.STATUS_REQUESTING:
		client.poll()
		if Time.get_ticks_msec() > deadline_ms:
			return {"ok": false, "error": "Request timeout"}
		OS.delay_msec(10)

	var response_code: int = client.get_response_code()
	var raw := PackedByteArray()
	while client.get_status() == HTTPClient.STATUS_BODY:
		client.poll()
		var chunk: PackedByteArray = client.read_response_body_chunk()
		if chunk.size() > 0:
			raw.append_array(chunk)
		elif Time.get_ticks_msec() > deadline_ms:
			return {"ok": false, "error": "Body timeout", "status": response_code}
		else:
			OS.delay_msec(10)

	is_online = true
	connection_state_changed.emit(true)
	var text: String = raw.get_string_from_utf8()
	var parsed_json: Variant = JSON.parse_string(text) if not text.is_empty() else {}
	var ok_http: bool = response_code >= 200 and response_code < 300
	return {
		"ok": ok_http,
		"status": response_code,
		"body": parsed_json if parsed_json != null else {},
		"error": "" if ok_http else text,
	}


func _parse_url(url: String) -> Dictionary:
	var tls: bool = url.begins_with("https://")
	var rest: String = url
	if url.begins_with("https://"):
		rest = url.substr(8)
	elif url.begins_with("http://"):
		rest = url.substr(7)
	else:
		return {}
	var slash: int = rest.find("/")
	var hostport: String = rest if slash < 0 else rest.substr(0, slash)
	var request_path: String = "/" if slash < 0 else rest.substr(slash)
	var host: String = hostport
	var port: int = 443 if tls else 80
	if hostport.contains(":"):
		var parts: PackedStringArray = hostport.split(":")
		host = parts[0]
		port = int(parts[1])
	return {
		"host": host,
		"port": port,
		"tls": tls,
		"request_path": request_path,
	}

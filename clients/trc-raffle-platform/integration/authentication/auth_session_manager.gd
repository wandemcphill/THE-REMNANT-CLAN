class_name AuthSessionManager
extends RefCounted
## Client-side authentication session contract and permission helper.
## Never stores passwords, service keys, or privileged credentials in local files.

enum Role {
	GUEST,
	PLAYER,
	SPONSOR,
	CHIEF_MODERATOR,
	ADMIN,
}

var is_authenticated: bool = true
var session_expired: bool = false
var public_display_name: String = "Chinedu_A***"
var player_id: String = "TRC-PLY-84920"
var role: Role = Role.PLAYER
var token_expires_in_seconds: int = 3600


func role_name() -> String:
	match role:
		Role.GUEST:
			return "Guest Spectator"
		Role.PLAYER:
			return "Verified Player"
		Role.SPONSOR:
			return "Authorised Sponsor"
		Role.CHIEF_MODERATOR:
			return "Chief Moderator"
		Role.ADMIN:
			return "Broadcast Administrator"
		_:
			return "Player"


func can_access_admin() -> bool:
	return is_authenticated and not session_expired and (role == Role.ADMIN or role == Role.CHIEF_MODERATOR)


func can_control_broadcast() -> bool:
	return is_authenticated and not session_expired and (role == Role.ADMIN or role == Role.CHIEF_MODERATOR)


func can_purchase_tickets() -> bool:
	return is_authenticated and not session_expired and role != Role.GUEST


func can_publish_sponsored_round(is_own_brand: bool, has_explicit_sponsor_mandate: bool) -> bool:
	if not is_authenticated or session_expired:
		return false
	if role == Role.SPONSOR and is_own_brand:
		return true
	if role == Role.CHIEF_MODERATOR and has_explicit_sponsor_mandate:
		return true
	return false


func simulate_logout() -> void:
	is_authenticated = false
	session_expired = false
	role = Role.GUEST


func simulate_session_expiry() -> void:
	session_expired = true


func simulate_refresh_session(new_role: Role = Role.PLAYER) -> void:
	is_authenticated = true
	session_expired = false
	role = new_role
	token_expires_in_seconds = 3600


## Apply live TRC `/api/v1/auth/session` payload from NetworkManager.
func apply_backend_session(session: Dictionary) -> void:
	is_authenticated = bool(session.get("authenticated", false))
	session_expired = not is_authenticated
	public_display_name = str(session.get("displayName", public_display_name))
	player_id = str(session.get("userId", player_id))
	var role_label: String = str(session.get("role", "PLAYER")).to_upper()
	match role_label:
		"ADMIN":
			role = Role.ADMIN
		"CHIEF_MODERATOR":
			role = Role.CHIEF_MODERATOR
		"SPONSOR":
			role = Role.SPONSOR
		"GUEST":
			role = Role.GUEST
		_:
			role = Role.PLAYER
	token_expires_in_seconds = 3600

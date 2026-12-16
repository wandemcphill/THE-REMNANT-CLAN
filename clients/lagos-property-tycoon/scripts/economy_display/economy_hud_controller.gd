class_name EconomyHUDController
extends Control
## Renders Friendly, Equal Capital (TRC Coin), and Capitalist mode financial summaries
## strictly from authoritative snapshots. Never mints or locally deducts TRC Coin.

signal action_triggered(action_type: String, payload: Dictionary)

@onready var status_label: Label = $TopBar/StatusLabel
@onready var balance_label: Label = $TopBar/BalanceLabel
@onready var roll_button: Button = $BottomDock/RollButton
@onready var pause_button: Button = $BottomDock/PauseButton

func _ready() -> void:
	if roll_button:
		roll_button.pressed.connect(func(): action_triggered.emit("ROLL_DICE_REQUEST", {}))
	if pause_button:
		pause_button.pressed.connect(func(): action_triggered.emit("PAUSE_REQUEST", {}))

func render_snapshot(snapshot: Dictionary) -> void:
	if status_label:
		status_label.text = "TRC Lagos Property Tycoon · v%d · %s" % [
			int(snapshot.get("snapshotVersion", 1)),
			str(snapshot.get("stateHash", ""))
		]
	var current_id := str(snapshot.get("currentPlayerId", ""))
	for p in snapshot.get("players", []):
		if str(p.get("id", "")) == current_id and balance_label:
			balance_label.text = "%s · Balance: %d" % [str(p.get("name", "")), int(p.get("balance", 0))]
			break

extends Node
## Headless test entry point:
##   godot --headless --path clients/trc-ludo-3d res://tests/run_all.tscn
## Exit code 0 only when every suite passes.


func _ready() -> void:
	call_deferred("_run")


func _run() -> void:
	var failed: int = 0

	var engine_tests: Node = load("res://tests/test_ludo_engine.gd").new()
	add_child(engine_tests)
	failed += int(engine_tests.run_all())

	var parity: Node = load("res://tests/test_golden_parity.gd").new()
	add_child(parity)
	failed += int(parity.run_all())

	var protocol: Node = load("res://tests/test_bridge_protocol.gd").new()
	add_child(protocol)
	failed += int(protocol.run_all())

	var scene_smoke: Node = load("res://tests/test_match_scene.gd").new()
	add_child(scene_smoke)
	failed += int(await scene_smoke.run_all())

	print("=== ALL SUITES: %s ===" % ("PASS" if failed == 0 else "%d FAILED" % failed))
	get_tree().quit(0 if failed == 0 else 1)

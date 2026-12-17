class_name TestWheelPresentation
extends RefCounted
## Presentation tests proving the 3D Wheel strictly obeys backend-supplied winnerIndex and reproduces identical replays.


static func run() -> Array[String]:
	var failures: Array[String] = []
	var wheel := WheelController.new()

	# 1. Wheel must reject spin if backend result lacks winnerIndex
	var rejected: bool = wheel.spin_to_backend_result({"draw_id": "TRC-2026-12-13-D4"})
	if rejected:
		failures.append("Wheel spun without a backend-supplied winnerIndex!")

	# 2. Deterministic stop & replay test across multiple backend indices
	for idx in [0, 3, 7, 11]:
		var payload: Dictionary = {"draw_id": "TRC-TEST", "winner_index": idx}
		var landed_1: int = wheel.snap_to_backend_result(payload)
		var angle_1: float = wheel.current_angle
		var landed_2: int = wheel.snap_to_backend_result(payload)
		var angle_2: float = wheel.current_angle
		if landed_1 != idx or landed_2 != idx:
			failures.append("Wheel failed to stop at backend winnerIndex %d." % idx)
		if absf(angle_1 - angle_2) > 0.0001:
			failures.append("Replay produced different stop angle for winnerIndex %d." % idx)

	wheel.free()
	return failures

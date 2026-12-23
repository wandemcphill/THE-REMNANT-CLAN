import { describe, expect, it } from "vitest";
import { mapPunchGesture } from "./TouchGestureMapper";

describe("hybrid boxing punch gestures", () => {
  it("alternates quick taps between jab and cross", () => {
    expect(mapPunchGesture({ dx: 2, dy: -3, durationMs: 90 }, "lead")?.action).toBe("jab");
    expect(mapPunchGesture({ dx: 2, dy: -3, durationMs: 90 }, "rear")?.action).toBe("cross");
  });

  it("maps horizontal swipes to lead and rear hooks", () => {
    expect(mapPunchGesture({ dx: -64, dy: 5, durationMs: 180 }, "lead")?.action).toBe("hook_left");
    expect(mapPunchGesture({ dx: 65, dy: 3, durationMs: 180 }, "rear")?.action).toBe("hook_right");
  });

  it("maps upward swipes to uppercuts and downward swipes to body hooks", () => {
    expect(mapPunchGesture({ dx: 4, dy: -62, durationMs: 190 }, "lead")?.action).toBe("uppercut_left");
    expect(mapPunchGesture({ dx: 4, dy: -62, durationMs: 190 }, "rear")?.action).toBe("uppercut_right");
    expect(mapPunchGesture({ dx: 3, dy: 60, durationMs: 190 }, "lead")?.action).toBe("body_hook_left");
    expect(mapPunchGesture({ dx: 3, dy: 60, durationMs: 190 }, "rear")?.action).toBe("body_hook_right");
  });

  it("charges a power punch when the player holds without swiping", () => {
    expect(mapPunchGesture({ dx: 8, dy: 4, durationMs: 520 }, "lead")?.action).toBe("power_punch");
  });

  it("does not charge a power punch if a directional swipe was made", () => {
    expect(mapPunchGesture({ dx: 40, dy: 2, durationMs: 650 }, "lead")?.action).toBe("hook_right");
  });
});

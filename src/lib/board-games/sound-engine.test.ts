import { describe, expect, it } from "vitest";
import { buildSoundCuePlan, clampVolume, soundEngine } from "./sound-engine";

describe("tabletop sound engine", () => {
  it("generates layered synthesis for tile placement and premium glint", () => {
    const standard = buildSoundCuePlan("tile_place");
    expect(standard.cue).toBe("tile_place");
    expect(standard.tones.length).toBeGreaterThanOrEqual(2);
    expect(standard.noises.length).toBeGreaterThanOrEqual(1);

    const premium = buildSoundCuePlan("tile_place", { isPremium: true });
    expect(premium.tones.length).toBeGreaterThan(standard.tones.length);
  });

  it("scales capture cascades across multi-jumps", () => {
    const single = buildSoundCuePlan("capture", { captureCount: 1 });
    const triple = buildSoundCuePlan("capture", { captureCount: 3 });

    expect(single.noises).toHaveLength(1);
    expect(triple.noises).toHaveLength(3);
    expect(triple.tones.length).toBe(single.tones.length * 3);
    expect(triple.noises[2].delay).toBeGreaterThan(triple.noises[0].delay);
  });

  it("builds king promotion fanfare and turn chimes", () => {
    const crown = buildSoundCuePlan("king_crown");
    expect(crown.tones.length).toBeGreaterThanOrEqual(8);
    expect(crown.noises.length).toBeGreaterThanOrEqual(1);

    const turn = buildSoundCuePlan("turn_notify", { urgency: "normal" });
    expect(turn.tones.length).toBeGreaterThanOrEqual(4);

    const lowClock = buildSoundCuePlan("turn_notify", { urgency: "low_clock" });
    expect(lowClock.tones).toHaveLength(1);
    expect(lowClock.noises).toHaveLength(1);
  });

  it("manages settings safely in headless Node", () => {
    expect(clampVolume(1.5)).toBe(1);
    expect(clampVolume(-0.2)).toBe(0);
    expect(clampVolume(0.65)).toBe(0.65);

    soundEngine.setVolume(0.5);
    expect(soundEngine.getSettings().volume).toBe(0.5);
    expect(soundEngine.isMuted()).toBe(false);

    soundEngine.setTurnAlertsEnabled(false);
    expect(soundEngine.getSettings().turnAlertsEnabled).toBe(false);

    soundEngine.playTilePlace({ isPremium: true });
    expect(soundEngine.getLastPlayedCue()?.cue).toBe("tile_place");

    soundEngine.playTurnNotify("normal");
    expect(soundEngine.getLastPlayedCue()?.cue).toBe("tile_place");

    soundEngine.setTurnAlertsEnabled(true);
    soundEngine.playTurnNotify("normal");
    expect(soundEngine.getLastPlayedCue()?.cue).toBe("turn_notify");

    soundEngine.setVolume(0.78);
    soundEngine.setMuted(false);
  });
});

import { describe, expect, it } from "vitest";
import { shouldSoundNotification } from "@/lib/notifications/sound";

describe("notification sound policy", () => {
  it("plays for member-facing messages, gifts, wins and verification updates", () => {
    expect(shouldSoundNotification("message")).toBe(true);
    expect(shouldSoundNotification("gift")).toBe(true);
    expect(shouldSoundNotification("raffle_winner")).toBe(true);
    expect(shouldSoundNotification("connections")).toBe(true);
  });

  it("keeps sponsor and digest notifications silent", () => {
    expect(shouldSoundNotification("sponsor_marketing")).toBe(false);
    expect(shouldSoundNotification("sponsor_offer")).toBe(false);
    expect(shouldSoundNotification("system_digest")).toBe(false);
  });
});

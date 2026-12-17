import { describe, expect, it } from "vitest";
import {
  derivePresentationWinnerIndex,
  toV1BroadcastOutcomeDto,
  toV1DrawDto,
  toV1VerificationDto,
} from "@/lib/finance/raffle-v1-api";

const sampleDraw = {
  id: "draw-abc",
  weekday: 3,
  ticket_price: 500,
  winner_count: 2,
  draw_time_local: "20:00",
  status: "open",
  sales_close_at: "2099-01-01T18:00:00.000Z",
  draw_at: "2099-01-01T19:00:00.000Z",
  seed_commit: "commit-hex",
  seed_reveal: null,
  snapshot_hash: "snap-1",
  gross_pool: 10000,
  prize_pool: 8500,
  sponsorship_pool: 0,
  config_frozen: true,
};

describe("raffle-v1-api", () => {
  it("maps TRC weekly draws into Godot camelCase draw DTOs", () => {
    const dto = toV1DrawDto(sampleDraw, {
      nowMs: Date.parse("2098-12-31T00:00:00.000Z"),
      ticketQuantity: 3,
    });
    expect(dto.drawId).toBe("draw-abc");
    expect(dto.denomination).toBe(500);
    expect(dto.drawStatus).toBe("OPEN");
    expect(dto.isMock).toBe(false);
    expect(dto.ticketQuantity).toBe(3);
    expect(dto.winnerQuantity).toBe(2);
    expect(Array.isArray(dto.prizeDistribution)).toBe(true);
    expect((dto.prizeDistribution as unknown[]).length).toBe(2);
  });

  it("exposes commit/reveal on verification DTO", () => {
    const dto = toV1VerificationDto({
      ...sampleDraw,
      status: "settled",
      seed_reveal: "reveal-hex",
    });
    expect(dto.seedCommitment).toBe("commit-hex");
    expect(dto.seedReveal).toBe("reveal-hex");
    expect(dto.winnerVerification).toBe("VERIFIED");
  });

  it("derives stable presentation winnerIndex without RNG", () => {
    const a = derivePresentationWinnerIndex("draw-abc:user-1:1");
    const b = derivePresentationWinnerIndex("draw-abc:user-1:1");
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(12);

    const outcome = toV1BroadcastOutcomeDto(sampleDraw, [
      {
        draw_id: "draw-abc",
        rank: 1,
        payout_amount: 5000,
        winner_user_id: "user-1",
        winner_label: "Ada",
      },
    ]);
    expect(outcome.winnerIndex).toBe(a);
    expect(outcome.isMock).toBe(false);
  });
});

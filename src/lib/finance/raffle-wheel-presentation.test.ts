import { describe, expect, it } from "vitest";
import {
  buildOfficialWheelSpin,
  officialWheelSliceIndex,
  BROADCAST_WHEEL_SLICE_COUNT,
} from "@/lib/finance/raffle-wheel-presentation";
import { toV1BroadcastOutcomeDto, type TrcRaffleDrawRow } from "@/lib/finance/raffle-v1-api";

const winners = [
  { draw_id: "draw-1", rank: 2, winner_user_id: "u-b", winner_label: "Bola", payout_amount: 30 },
  { draw_id: "draw-1", rank: 1, winner_user_id: "u-a", winner_label: "Adewale", payout_amount: 90 },
];

describe("raffle wheel presentation", () => {
  it("is deterministic and always inside the 24-slice wheel", () => {
    for (let i = 0; i < 200; i += 1) {
      const idx = officialWheelSliceIndex({
        draw_id: `d${i}`,
        rank: 1,
        winner_user_id: `u${i}`,
        payout_amount: 1,
      });
      expect(Number.isInteger(idx)).toBe(true);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(BROADCAST_WHEEL_SLICE_COUNT);
      expect(idx).toBe(
        officialWheelSliceIndex({ draw_id: `d${i}`, rank: 1, winner_user_id: `u${i}`, payout_amount: 1 }),
      );
    }
  });

  it("agrees with the v1 broadcast-outcome DTO (12 slots) modulo 12", () => {
    const draw = {
      id: "draw-1",
      status: "settled",
      seed_commit: "commit-111",
      seed_reveal: "reveal-999",
    } as unknown as TrcRaffleDrawRow;
    const dto = toV1BroadcastOutcomeDto(
      draw,
      winners.map((w) => ({ ...w })) as never,
    ) as { settledWinners: Array<{ position: number; winnerIndex: number }> };

    for (const w of winners) {
      const dtoIndex = dto.settledWinners.find((s) => s.position === w.rank)?.winnerIndex;
      expect(officialWheelSliceIndex(w) % 12).toBe(dtoIndex);
    }
  });

  it("presents the rank-1 winner as an OFFICIAL spin with server-supplied metadata", () => {
    const spin = buildOfficialWheelSpin({ id: "draw-1", seed_commit: "commit-111", seed_reveal: "reveal-999" }, winners);
    expect(spin?.options.mode).toBe("official");
    expect(spin?.options.winner?.name).toBe("Adewale");
    expect(spin?.options.winner?.details?.find((d) => d.label === "Prize")?.value).toBe("90 TRC");
    expect(spin?.index).toBe(officialWheelSliceIndex(winners[1]));
    expect(buildOfficialWheelSpin({ id: "x" }, [])).toBeNull();
  });
});

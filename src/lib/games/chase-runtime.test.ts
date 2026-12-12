import { describe, expect, it } from "vitest";
import { loadChaseRuntimeConfigAndBank } from "@/lib/games/chase-runtime";
import { DEFAULT_CHASE_RULES } from "@/lib/games/chase";
import { CHASE_QUESTION_SEED_PACK } from "@/lib/games/chase-question-seed";

describe("loadChaseRuntimeConfigAndBank", () => {
  it("falls back cleanly to seed pack & defaults without a DB client", async () => {
    const res = await loadChaseRuntimeConfigAndBank(null);
    expect(res.enabled).toBe(true);
    expect(res.rules.questionsPerPlayerPerStage).toBe(
      DEFAULT_CHASE_RULES.questionsPerPlayerPerStage,
    );
    expect(res.bank.length).toBeGreaterThanOrEqual(CHASE_QUESTION_SEED_PACK.length);
  });

  it("applies trc_chase_config rules, pause toggle, and approved DB questions", async () => {
    const mockDb = {
      from(table: string) {
        if (table === "trc_chase_config") {
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle: async () => ({
                      data: {
                        is_game_enabled: false,
                        normal_correct_points: 4,
                        chase_match_multiplier: 4,
                        hot_seat_capture_penalty: -5,
                        hot_seat_misdirection_bonus: 2,
                        questions_per_player_per_stage: 5,
                        hot_seat_timer_ms: 15000,
                        chaser_timer_ms: 18000,
                        reveal_hold_ms: 4000,
                        stage_scoring_policy: "cumulative",
                      },
                      error: null,
                    }),
                  };
                },
              };
            },
          };
        }
        return {
          select() {
            return {
              eq() {
                return {
                  not() {
                    return {
                      limit: async () => ({
                        data: [
                          {
                            id: "db-q-1",
                            prompt: "Which Nigerian river meets the Niger at Lokoja?",
                            category: "Geography",
                            difficulty: "easy",
                            options_canonical: [
                              { id: "opt_a", label: "Benue" },
                              { id: "opt_b", label: "Osun" },
                              { id: "opt_c", label: "Ogun" },
                              { id: "opt_d", label: "Cross" },
                            ],
                            correct_option_id: "opt_a",
                            review_status: "approved",
                          },
                        ],
                        error: null,
                      }),
                    };
                  },
                };
              },
            };
          },
        };
      },
    };

    const res = await loadChaseRuntimeConfigAndBank(mockDb);
    expect(res.enabled).toBe(false);
    expect(res.rules.questionsPerPlayerPerStage).toBe(5);
    expect(res.rules.stageScoringPolicy).toBe("cumulative");
    expect(res.rules.scoring?.normalCorrectPoints).toBe(4);
    expect(res.rules.scoring?.chaseSuccessPoints).toBe(16);
    expect(res.rules.scoring?.hotSeatCapturePenalty).toBe(-5);
    expect(res.rules.scoring?.hotSeatMisdirectionBonus).toBe(2);
    expect(res.bank[0].id).toBe("db-q-1");
    expect(res.bank.length).toBeGreaterThanOrEqual(45);
  });
});

/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LiveArenaSpectatorShell } from "@/components/arena/LiveArenaSpectatorShell";
import type { ProjectedMatchState } from "@/lib/arena/projection";

vi.mock("@/lib/arena/use-arena-realtime", () => ({
  useArenaRealtime: () => "SUBSCRIBED",
}));

function baseProjection(
  overrides: Partial<ProjectedMatchState> = {}
): ProjectedMatchState {
  return {
    matchId: "m1",
    gameType: "quiz_arena",
    status: "completed",
    seq: 12,
    round: 3,
    mode: "full_broadcast",
    scores: { alice: 3, bob: 1 },
    eliminatedUserIds: [],
    winnerId: "alice",
    activeQuestion: null,
    submissions: {},
    penaltyRound: null,
    upcomingQuestionCount: 0,
    broadcastPending: false,
    ...overrides,
  };
}

describe("LiveArenaSpectatorShell", () => {
  it("presents completed match result and winner on the scoreboard", () => {
    render(
      <LiveArenaSpectatorShell
        title="TRC Arena · quiz arena"
        matchId="m1"
        stage={{ gameType: "quiz_arena", projection: baseProjection() }}
        events={[]}
        lastAckSeq={12}
        playerNames={{ alice: "Alice", bob: "Bob" }}
      />
    );

    expect(screen.getByText(/winner · alice/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Scoreboard")).toBeInTheDocument();
    expect(screen.getByText(/★ alice/i)).toBeInTheDocument();
  });
});

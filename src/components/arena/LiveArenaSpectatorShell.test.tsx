/** @vitest-environment jsdom */
import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LiveArenaSpectatorShell } from "@/components/arena/LiveArenaSpectatorShell";
import type { ProjectedMatchState } from "@/lib/arena/projection";
import { createCoinPusherMatch } from "@/lib/games/coin-pusher/match";
import { DROP_ZONE_COMPUTER_ID } from "@/lib/games/coin-pusher/rules";

const { stageHold, lastStageProps } = vi.hoisted(() => ({
  stageHold: {
    current: null as {
      playerId: string;
      points: number;
      simulationId: string;
      dropId: string;
    } | null,
  },
  lastStageProps: {
    muted: undefined as boolean | undefined,
    onToggleMute: undefined as (() => void) | undefined,
  },
}));

vi.mock("@/lib/arena/use-arena-realtime", () => ({
  useArenaRealtime: () => "SUBSCRIBED",
}));

vi.mock("@/components/games/coin-pusher/CoinPusherStage", () => ({
  CoinPusherStage: ({
    muted,
    onToggleMute,
    onOutcomeHold,
  }: {
    muted?: boolean;
    onToggleMute?: () => void;
    onOutcomeHold?: (
      hold: { playerId: string; points: number; simulationId: string; dropId: string } | null,
    ) => void;
  }) => {
    lastStageProps.muted = muted;
    lastStageProps.onToggleMute = onToggleMute;
    useEffect(() => {
      onOutcomeHold?.(stageHold.current);
    }, [onOutcomeHold]);
    return null;
  },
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

  it("shows a player's avatar and keeps the computer off the profile drawer", () => {
    const state = createCoinPusherMatch({
      matchId: "dz-board",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      seats: [
        {
          playerId: "p-ada",
          displayName: "Ada",
          initials: "AD",
          accentColor: "#D4AF37",
          isComputer: false,
        },
        {
          playerId: DROP_ZONE_COMPUTER_ID,
          displayName: "NEXUS-9",
          initials: "N9",
          accentColor: "#10B981",
          isComputer: true,
          difficulty: "normal",
        },
      ],
    });
    const onOpenProfile = vi.fn();
    render(
      <LiveArenaSpectatorShell
        title="TRC Arena · drop zone"
        matchId="dz-board"
        stage={{
          gameType: "drop_zone",
          projection: baseProjection({
            gameType: "drop_zone",
            status: "live",
            scores: { "p-ada": 2, [DROP_ZONE_COMPUTER_ID]: 0 },
            winnerId: null,
          }),
          state,
        }}
        events={[]}
        playerNames={{ "p-ada": "Ada", [DROP_ZONE_COMPUTER_ID]: "NEXUS-9" }}
        profilesById={{
          "p-ada": {
            id: "p-ada",
            username: "ada",
            display_name: "Ada",
            avatar_url: "https://cdn.example/ada.png",
          },
        }}
        onOpenProfile={onOpenProfile}
      />,
    );

    expect(screen.getByRole("button", { name: "Ada" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nexus/i })).not.toBeInTheDocument();
    expect(screen.getByText("NEXUS-9")).toBeInTheDocument();
    expect(document.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/ada.png");
    expect(screen.getByLabelText("Scoreboard").textContent).toContain("2");
  });

  it("keeps the scoreboard on the pre-drop total while the fall is in the air", () => {
    stageHold.current = {
      playerId: "p-ada",
      points: 5,
      simulationId: "sim-hold",
      dropId: "drop-hold",
    };
    const state = createCoinPusherMatch({
      matchId: "dz-hold",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      seats: [
        {
          playerId: "p-ada",
          displayName: "Ada",
          initials: "AD",
          accentColor: "#D4AF37",
          isComputer: false,
        },
      ],
    });
    render(
      <LiveArenaSpectatorShell
        title="TRC Arena · drop zone"
        matchId="dz-hold"
        stage={{
          gameType: "drop_zone",
          projection: baseProjection({
            gameType: "drop_zone",
            status: "live",
            scores: { "p-ada": 7 },
            winnerId: null,
          }),
          state,
        }}
        events={[
          {
            eventId: "start",
            matchId: "dz-hold",
            gameType: "drop_zone",
            type: "match.started",
            seq: 1,
            occurredAtMs: 1_000,
            visibleAtMs: 1_000,
            visibility: "public",
            idempotencyKey: "start",
            payload: {},
          },
          {
            eventId: "earlier-land",
            matchId: "dz-hold",
            gameType: "drop_zone",
            type: "drop.token_landed",
            seq: 2,
            occurredAtMs: 1_400,
            visibleAtMs: 1_400,
            visibility: "public",
            idempotencyKey: "dz-hold:drop-earlier",
            payload: {
              simulationId: "sim-earlier",
              pointsEarned: 6,
              collectedCoins: [{ pointValue: 1 }, { pointValue: 5 }],
            },
          },
          {
            eventId: "landed",
            matchId: "dz-hold",
            gameType: "drop_zone",
            type: "drop.token_landed",
            seq: 5,
            occurredAtMs: 2_000,
            visibleAtMs: 2_000,
            visibility: "public",
            idempotencyKey: "dz-hold:drop-hold",
            payload: {
              simulationId: "sim-hold",
              pointsEarned: 25,
              collectedCoins: [{ pointValue: 25 }],
            },
          },
          {
            eventId: "earlier-score",
            matchId: "dz-hold",
            gameType: "drop_zone",
            type: "score.updated",
            seq: 3,
            occurredAtMs: 1_500,
            visibleAtMs: 1_500,
            visibility: "public",
            idempotencyKey: "dz-hold:drop-earlier:score",
            payload: { turnId: "dz-hold:turn:1", pointsEarned: 5 },
          },
          {
            eventId: "score",
            matchId: "dz-hold",
            gameType: "drop_zone",
            type: "score.updated",
            seq: 4,
            occurredAtMs: 2_000,
            visibleAtMs: 2_000,
            visibility: "public",
            idempotencyKey: "dz-hold:drop-hold:score",
            payload: { turnId: "dz-hold:turn:1", pointsEarned: 5 },
          },
        ]}
        playerNames={{ "p-ada": "Ada" }}
      />,
    );
    expect(screen.getByLabelText("Scoreboard").textContent).toContain("Ada");
    expect(screen.getByLabelText("Scoreboard").textContent).toContain("2");
    expect(screen.getByLabelText("Scoreboard").textContent).not.toContain("7");
    expect(screen.getByText(/match\.started/i)).toBeInTheDocument();
    expect(screen.getAllByText(/score\.updated/i)).toHaveLength(1);
    expect(screen.getByText(/1 \+ 5 = 6/)).toBeInTheDocument();
    expect(screen.queryByText(/00:00:02/)).not.toBeInTheDocument();
    expect(screen.queryByText(/= 25/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/token_landed/i)).toHaveLength(1);
    stageHold.current = null;
  });

  it("synchronizes shell Effects toggle and CoinPusherStage mute callback", () => {
    const state = createCoinPusherMatch({
      matchId: "dz-mute",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      seats: [
        {
          playerId: "p-ada",
          displayName: "Ada",
          initials: "AD",
          accentColor: "#D4AF37",
          isComputer: false,
        },
      ],
    });
    render(
      <LiveArenaSpectatorShell
        title="TRC Arena · drop zone"
        matchId="dz-mute"
        stage={{
          gameType: "drop_zone",
          projection: baseProjection({ gameType: "drop_zone", status: "live", scores: { "p-ada": 0 }, winnerId: null }),
          state,
        }}
        events={[]}
        playerNames={{ "p-ada": "Ada" }}
      />,
    );
    expect(lastStageProps.muted).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /effects on/i }));
    expect(lastStageProps.muted).toBe(true);
    act(() => {
      lastStageProps.onToggleMute?.();
    });
    expect(screen.getByRole("button", { name: /effects on/i })).toBeInTheDocument();
  });
});

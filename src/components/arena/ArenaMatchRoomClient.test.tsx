/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArenaMatchRoomClient } from "@/components/arena/ArenaMatchRoomClient";
import type { ProjectedMatchState } from "@/lib/arena/projection";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/arena/use-arena-realtime", () => ({
  useArenaPresence: () => 0,
  useArenaRealtime: () => "idle",
}));

vi.mock("@/components/arena/LiveArenaSpectatorShell", () => ({
  LiveArenaSpectatorShell: () => <div data-testid="spectator-shell" />,
}));

function liveSnapshot(participantId: string): ProjectedMatchState {
  return {
    matchId: "m-live-1",
    gameType: "quiz_arena",
    status: "live",
    seq: 3,
    round: 1,
    mode: "full_broadcast",
    scores: { [participantId]: 0, "other-user": 0 },
    eliminatedUserIds: [],
    activeQuestion: null,
    submissions: {},
    penaltyRound: null,
    winnerId: null,
    upcomingQuestionCount: 2,
  };
}

describe("ArenaMatchRoomClient", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/snapshot")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              snapshot: liveSnapshot("player-1"),
              deltaEvents: [],
              highestSeq: 3,
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("defaults signed-in players to Contestant and exposes abandon", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.mocked(fetch);
    render(
      <ArenaMatchRoomClient
        matchId="m-live-1"
        viewerUserId="player-1"
        isStaff={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId("spectator-shell")).toBeInTheDocument();
    });
    expect(screen.getByText(/Contestant actions/i)).toBeInTheDocument();

    const abandon = await screen.findByRole("button", { name: /abandon match/i });
    await user.click(abandon);

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            String(input).includes("/cancel") &&
            (init as RequestInit | undefined)?.method === "POST"
        )
      ).toBe(true);
    });
  });

  it("shows queue-again after a completed match", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/snapshot")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              snapshot: {
                ...liveSnapshot("player-1"),
                status: "completed",
                winnerId: "player-1",
              },
              deltaEvents: [],
              highestSeq: 9,
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    render(
      <ArenaMatchRoomClient
        matchId="m-done-1"
        viewerUserId="player-1"
        isStaff={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/match completed/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /queue again/i })).toHaveAttribute(
      "href",
      "/arena"
    );
    expect(screen.queryByRole("button", { name: /abandon match/i })).toBeNull();
  });
});

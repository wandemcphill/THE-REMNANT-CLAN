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

  it("shows scheduled banner + Start match button for staff and hides Host toggle from staff participants", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/start") && init?.method === "POST") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, status: "live", startedNow: true }),
          };
        }
        if (url.includes("/snapshot")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              resolvedViewerRole: "contestant",
              isParticipant: true,
              snapshot: {
                ...liveSnapshot("staff-player"),
                status: "scheduled",
              },
              deltaEvents: [],
              highestSeq: 0,
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    render(
      <ArenaMatchRoomClient
        matchId="m-sched-1"
        viewerUserId="staff-player"
        isStaff
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/waiting for a host to start this arena room/i)
      ).toBeInTheDocument();
    });
    // Staff participating in the match must not see a Host role toggle.
    expect(screen.queryByRole("button", { name: /^host$/i })).toBeNull();

    const startBtn = screen.getByRole("button", { name: /start match/i });
    await user.click(startBtn);
    await waitFor(() => {
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(
            ([u, init]) =>
              String(u).includes("/api/arena/matches/m-sched-1/start") &&
              (init as RequestInit | undefined)?.method === "POST"
          )
      ).toBe(true);
    });
  });

  it("locks quiz options once submitted and passes questionId on submit_answer", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/actions") && init?.method === "POST") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, deduplicated: false, highestSeq: 4 }),
          };
        }
        if (url.includes("/snapshot")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              resolvedViewerRole: "contestant",
              isParticipant: true,
              snapshot: {
                ...liveSnapshot("player-1"),
                activeQuestion: {
                  questionId: "q-round-1",
                  prompt: "Capital?",
                  options: ["Lagos", "Abuja"],
                  openedAtMs: Date.now() - 1000,
                  closesAtMs: Date.now() + 20_000,
                  answerRevealed: false,
                },
                submissions: {},
              },
              deltaEvents: [],
              highestSeq: 3,
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    render(
      <ArenaMatchRoomClient
        matchId="m-live-1"
        viewerUserId="player-1"
        isStaff={false}
      />
    );

    const optBtn = await screen.findByRole("button", { name: /^abuja$/i });
    await user.click(optBtn);

    await waitFor(() => {
      const actionCall = vi
        .mocked(fetch)
        .mock.calls.find(
          ([u, init]) =>
            String(u).includes("/actions") &&
            (init as RequestInit | undefined)?.method === "POST"
        );
      expect(actionCall).toBeDefined();
      const sent = JSON.parse(String((actionCall![1] as RequestInit).body)) as {
        action: { questionId?: string; selectedIndex?: number };
      };
      expect(sent.action.questionId).toBe("q-round-1");
      expect(sent.action.selectedIndex).toBe(1);
    });
  });
});

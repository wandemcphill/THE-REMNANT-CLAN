/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArenaLobbyClient } from "@/components/arena/ArenaLobbyClient";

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

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

describe("ArenaLobbyClient", () => {
  beforeEach(() => {
    push.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/arena/matches")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, matches: [] }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({}),
        };
      })
    );
  });

  it("shows empty match state and Box Games / queue chrome", async () => {
    render(
      <ArenaLobbyClient isAuthenticated isStaff={false} username="mumcy_fan" />
    );

    await waitFor(() => {
      expect(screen.getByText("No matches right now")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /box games/i })).toHaveAttribute(
      "href",
      "/battles"
    );
    expect(screen.getByRole("link", { name: /live quizzes/i })).toHaveAttribute(
      "href",
      "/quizzes"
    );
    expect(screen.getByRole("button", { name: /^cancelled$/i })).toBeInTheDocument();
    const queueSection = screen.getByLabelText(/arena matchmaking queue/i);
    expect(queueSection).toHaveTextContent(/queue 1v1/i);
    expect(queueSection).toHaveTextContent(/queue 3-player/i);
  });

  it("restores an in-progress queue ticket from GET /api/arena/queue", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/arena/matches")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, matches: [] }),
          };
        }
        if (url.includes("/api/arena/queue") && !init?.method) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              status: "queued",
              mode: "duel_1v1",
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    render(<ArenaLobbyClient isAuthenticated isStaff={false} username="fan" />);
    await waitFor(() => {
      expect(screen.getByText(/in queue/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /leave queue/i })).toBeInTheDocument();
  });

  it("shows winnerId chip on completed lobby matches", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/arena/matches")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              matches: [
                {
                  matchId: "m-winner-1",
                  gameType: "quiz_arena",
                  status: "completed",
                  broadcastDelayMs: 0,
                  currentSeq: 4,
                  round: 2,
                  prizeVerified: false,
                  winnerId: "winner-user-99",
                },
              ],
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    render(<ArenaLobbyClient isAuthenticated isStaff={false} username="fan" />);
    await waitFor(() => {
      expect(screen.getByText(/Winner · winner-u/i)).toBeInTheDocument();
    });
  });

  it("surfaces matchmaking errors with StatusBanner", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/arena/matches")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, matches: [] }),
          };
        }
        if (url.includes("/api/arena/queue") && init?.method === "POST") {
          return {
            ok: false,
            status: 503,
            json: async () => ({ error: "Matchmaking is unavailable right now." }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    render(<ArenaLobbyClient isAuthenticated isStaff={false} username="fan" />);
    const queueSection = await waitFor(() =>
      screen.getByLabelText(/arena matchmaking queue/i)
    );
    await user.click(
      queueSection.querySelector("button") as HTMLButtonElement
    );
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /matchmaking is unavailable/i
      );
    });
  });

  it("shows a non-trapping Resume active match banner on initial GET matched instead of auto-redirecting", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/arena/matches")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, matches: [] }),
          };
        }
        if (url.includes("/api/arena/queue") && !init?.method) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              status: "matched",
              matchId: "m-active-77",
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    render(<ArenaLobbyClient isAuthenticated isStaff={false} username="fan" />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /resume active match/i })).toHaveAttribute(
        "href",
        "/arena/m-active-77"
      );
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("disables queue buttons when storageConfigured is false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/arena/matches")) {
          return {
            ok: false,
            status: 503,
            json: async () => ({
              ok: false,
              storageConfigured: false,
              error: "Arena storage disabled",
            }),
          };
        }
        return {
          ok: false,
          status: 503,
          json: async () => ({ ok: false, storageConfigured: false }),
        };
      })
    );

    render(<ArenaLobbyClient isAuthenticated isStaff={false} username="fan" />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /queue 1v1/i })).toBeDisabled();
    });
  });

  it("shows staff Sweep stale and scheduled Start controls when storage is configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/arena/matches")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              storageConfigured: true,
              matches: [
                {
                  matchId: "m-sched-9",
                  gameType: "quiz_arena",
                  status: "scheduled",
                  broadcastDelayMs: 0,
                  currentSeq: 0,
                  round: 1,
                  prizeVerified: false,
                  winnerId: null,
                },
              ],
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, status: "idle" }) };
      })
    );

    render(<ArenaLobbyClient isAuthenticated isStaff username="chief" />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /sweep stale/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^start$/i })).toBeInTheDocument();
    });
  });
});

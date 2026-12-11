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
    const queueSection = screen.getByLabelText(/arena matchmaking queue/i);
    expect(queueSection).toHaveTextContent(/queue 1v1/i);
    expect(queueSection).toHaveTextContent(/queue 3-player/i);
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
});

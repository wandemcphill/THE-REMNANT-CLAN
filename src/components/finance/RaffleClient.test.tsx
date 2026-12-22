/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RaffleClient } from "@/components/finance/RaffleClient";
import type { Profile } from "@/types/database";

const rpc = vi.fn();
const from = vi.fn();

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

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ rpc, from }),
}));

const member = {
  id: "u-1",
  username: "adewale",
  display_name: "Adewale",
  role: "member",
  is_subscriber: false,
} as Profile;

const openDraw = {
  id: "draw-1",
  weekday: 1,
  ticket_price: 10,
  winner_count: 1,
  draw_time_local: "21:00",
  status: "open",
  sales_close_at: "2099-12-11T20:00:00.000Z",
  draw_at: "2099-12-11T21:00:00.000Z",
  seed_commit: "abc",
  gross_pool: 0,
  prize_pool: 0,
  config_frozen: true,
  audience_scope: "all" as const,
};

describe("RaffleClient", () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders load errors as an alert", () => {
    render(
      <RaffleClient
        currentUser={member}
        draws={[]}
        loadError="relation missing"
        myTickets={[]}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("relation missing");
  });

  it("renders an empty board state when no draws are open", () => {
    render(
      <RaffleClient
        currentUser={member}
        draws={[]}
        loadError={null}
        myTickets={[]}
      />
    );
    expect(screen.getByText("No raffle draws open")).toBeInTheDocument();
  });

  it("keeps Enter disabled until consent and the saved inline 18+ declaration are complete", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          status: { state: "unattested", attested: false, isAdult: false, ageYears: null },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          created: true,
          status: { state: "adult", attested: true, isAdult: true, ageYears: null },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RaffleClient
        currentUser={member}
        draws={[openDraw]}
        loadError={null}
        myTickets={[]}
        ordinaryBalance={100}
        promotionalBalance={5}
      />
    );

    const enter = screen.getByRole("button", { name: "Enter" });
    const consent = screen.getByLabelText(/accept the raffle terms/i);
    expect(enter).toBeDisabled();

    const declaration = await screen.findByRole("button", { name: "I’m 18 or older" });
    fireEvent.click(declaration);
    await waitFor(() => expect(screen.getByText(/Your 18\+ declaration is saved/i)).toBeInTheDocument());
    expect(enter).toBeDisabled();

    fireEvent.click(consent);
    await waitFor(() => expect(enter).toBeEnabled());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows settle winners for held draws and hides enter controls", () => {
    const settled = {
      ...openDraw,
      id: "draw-settled",
      status: "settled",
      seed_reveal: "aabbccddeeff00112233",
    };
    render(
      <RaffleClient
        currentUser={member}
        draws={[settled]}
        loadError={null}
        myTickets={[{ draw_id: "draw-settled", count: 2 }]}
        winners={[
          {
            draw_id: "draw-settled",
            rank: 1,
            payout_amount: 90,
            winner_user_id: member.id,
            winner_label: "Adewale",
          },
        ]}
      />
    );
    expect(screen.getByText(/You won/i)).toBeInTheDocument();
    expect(screen.getByText(/Adewale/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Open wallet to convert or sell/i })
    ).toHaveAttribute("href", "/wallet");
    expect(screen.queryByRole("button", { name: "Enter" })).not.toBeInTheDocument();
    expect(screen.getByText(/Your entries are on this settled draw/i)).toBeInTheDocument();
  });

  it("blocks guests with a sign-in banner and disabled enter", () => {
    render(
      <RaffleClient
        currentUser={null}
        draws={[openDraw]}
        loadError={null}
        myTickets={[]}
        ordinaryBalance={100}
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent("Sign in to enter");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth?mode=login&next=/raffle"
    );
    expect(screen.getByRole("button", { name: "Enter" })).toBeDisabled();
  });

  it("displays calendar date, sponsorship pool, lead sponsor and disables subscribers_only for non-subscribers", () => {
    const subDraw = {
      ...openDraw,
      id: "draw-sub",
      audience_scope: "subscribers_only" as const,
      sponsorship_pool: 500,
      lead_sponsors: ["Apex Sponsors"],
    };
    render(
      <RaffleClient
        currentUser={member}
        draws={[subDraw]}
        loadError={null}
        myTickets={[]}
        ordinaryBalance={100}
      />
    );
    expect(screen.getByText(/11 Dec 2099/)).toBeInTheDocument();
    expect(screen.getByText(/Sponsored 500/i)).toBeInTheDocument();
    expect(screen.getByText(/Sponsored by Apex Sponsors/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Subscribers only" })).toBeDisabled();
  });

  it("disables entry button cleanly at 10/10 tickets", () => {
    render(
      <RaffleClient
        currentUser={member}
        draws={[openDraw]}
        loadError={null}
        myTickets={[{ draw_id: openDraw.id, count: 10 }]}
        ordinaryBalance={500}
      />
    );
    expect(screen.getByRole("button", { name: "Max 10/10" })).toBeDisabled();
  });

  it("shows live broadcast countdown and opens deterministic ceremony reveal on settled draws", () => {
    const serverNow = Date.parse("2099-12-11T19:00:00.000Z");
    const settled = {
      ...openDraw,
      id: "draw-ceremony",
      status: "settled",
      prize_pool: 90,
      seed_commit: "commit-1111222233334444",
      seed_reveal: "reveal-9999888877776666",
    };

    const { rerender } = render(
      <RaffleClient
        currentUser={member}
        draws={[openDraw]}
        loadError={null}
        myTickets={[]}
        serverNowMs={serverNow}
      />
    );
    expect(screen.getByLabelText("Live raffle broadcast spotlight")).toHaveTextContent(
      /Sales close in 01h 00m 00s/i
    );

    rerender(
      <RaffleClient
        currentUser={member}
        draws={[settled]}
        loadError={null}
        myTickets={[{ draw_id: settled.id, count: 1 }]}
        winners={[
          {
            draw_id: settled.id,
            rank: 1,
            payout_amount: 90,
            winner_user_id: member.id,
            winner_label: "Adewale",
          },
        ]}
        serverNowMs={serverNow}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Watch Reveal" }));
    const dialog = screen.getByRole("dialog", { name: /official raffle draw reveal/i });
    expect(dialog).toHaveTextContent("commit-111");
    expect(dialog).toHaveTextContent("reveal-999");

    fireEvent.click(screen.getByRole("button", { name: /Skip to official winners/i }));
    expect(dialog).toHaveTextContent("Adewale");
    expect(dialog).toHaveTextContent("90 TRC");
  });
});

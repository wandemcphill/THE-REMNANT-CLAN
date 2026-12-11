/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

  it("requires consent and age before buying", async () => {
    const user = userEvent.setup();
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
    expect(enter).toBeDisabled();

    await user.click(screen.getByLabelText(/accept the raffle terms/i));
    await user.click(screen.getByLabelText(/18 years of age/i));
    expect(enter).toBeEnabled();

    from.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: openDraw }),
          eq: () => ({ data: [] }),
        }),
      }),
    });
    rpc.mockResolvedValue({
      data: { tickets: 1, replayed: false },
      error: null,
    });

    await user.click(enter);
    await waitFor(() => {
      expect(rpc).toHaveBeenCalled();
    });
    expect(rpc.mock.calls[0]?.[0]).toBe("trc_raffle_buy_tickets");
  });

  it("blocks guests with a sign-in message", async () => {
    const user = userEvent.setup();
    render(
      <RaffleClient
        currentUser={null}
        draws={[openDraw]}
        loadError={null}
        myTickets={[]}
        ordinaryBalance={100}
      />
    );
    await user.click(screen.getByLabelText(/accept the raffle terms/i));
    await user.click(screen.getByLabelText(/18 years of age/i));
    await user.click(screen.getByRole("button", { name: "Enter" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Sign in required.");
  });
});

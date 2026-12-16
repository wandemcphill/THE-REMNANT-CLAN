/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LiveStageClient } from "@/components/live/LiveStageClient";
import type { Giveaway, Profile } from "@/types/database";

const rpc = vi.fn();
const from = vi.fn();
const refresh = vi.fn();
const channel = vi.fn();
const removeChannel = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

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
  createClient: () => ({
    rpc,
    from,
    channel,
    removeChannel,
  }),
}));

describe("LiveStageClient wheel", () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    refresh.mockReset();
    channel.mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    });
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("draws the official server winner first and lands the wheel on that winner", async () => {
    rpc.mockResolvedValue({
      data: { winners_selected: 1, replayed: false },
      error: null,
    });
    from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockImplementation(() => ({
        eq: vi.fn().mockResolvedValue({
          data: [{ user_id: "u-2" }],
          error: null,
        }),
      })),
    });

    const admin = { id: "u-admin", role: "mumcy_imisi", username: "mumcyimisi" } as Profile;
    const giveaway = {
      id: "ga-1",
      title: "Friday Gift",
      prize_summary: "₦10,000",
      status: "active",
    } as Giveaway;

    render(
      <LiveStageClient
        currentUser={admin}
        giveaways={[giveaway]}
        entrants={[
          { giveawayId: "ga-1", userId: "u-1", label: "First User", handle: "@first", isWinner: false },
          { giveawayId: "ga-1", userId: "u-2", label: "Second Winner", handle: "@winner_two", isWinner: false },
        ]}
        subscriberWheels={[]}
        battles={[]}
        tiktokStats={{
          handle: "@mumcyimisiioluwa",
          profileUrl: "https://www.tiktok.com/@mumcyimisiioluwa",
          nickname: "Mumcy Imisi",
          followerCount: 82000,
          heartCount: 1100000,
          followingCount: 1900,
          isLiveSynced: false,
          fetchedAt: "2026-12-13T00:00:00.000Z",
        }}
        registeredCount={2}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /OFFICIAL DRAW & SPIN WHEEL/i }));

    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith("draw_giveaway_winners", { p_giveaway_id: "ga-1" });
      expect(screen.getByText(/OFFICIAL SERVER WINNER/i)).toBeInTheDocument();
      expect(screen.getByText("@winner_two")).toBeInTheDocument();
    });
  });
});

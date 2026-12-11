/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";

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

describe("PlayerProfileDrawer", () => {
  it("renders player profile overlay with level, gifter badge, rankings, and follow/favourite actions without leaving the page", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/profile/u-2/card")) {
        return new Response(
          JSON.stringify({
            profile: {
              id: "u-2",
              username: "ada_chase",
              display_name: "Adaeze",
              avatar_url: null,
              role: "member",
              is_verified: true,
              is_subscriber: false,
              bio: "Reading opponents in Chase!",
              city: "Lagos",
              country: "Nigeria",
              tiktok_handle: "@ada_chase",
              age_display: "24",
              education_level: "B.Sc. Economics",
              profession: "Data Analyst",
              interests: ["Chase", "Football"],
              player_level: 28,
              gifter_tier: 3,
              follower_count: 42,
              following_count: 15,
              badges: [],
              show_activity: true,
              show_gifts: true,
              allow_dm_requests: true,
              discoverable: true,
            },
            rankings: [
              {
                game_type: "chase",
                rating: 1712,
                matches_completed: 14,
                wins: 9,
                best_streak: 4,
              },
            ],
            milestones: [
              {
                milestone_code: "rising_star",
                trc_follower_milestones: { title: "Rising Star", badge_icon: "star" },
              },
            ],
            recentActivity: [
              {
                id: "act-1",
                activity_type: "chase_match",
                game_type: "chase",
                title: "Won 4P Chase Match",
                summary: "Caught 3 hot-seat traps",
                created_at: "2026-12-11T10:00:00Z",
              },
            ],
            relationship: {
              isSelf: false,
              signedIn: true,
              followTarget: { targetType: "member", targetId: "u-2" },
              isFollowing: false,
              isMandatoryFollow: false,
              isFavourite: false,
              dmEligible: true,
              dmProtectedBlocked: false,
            },
          }),
          { status: 200 },
        );
      }
      if (url === "/api/follows" && init?.method === "POST") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url === "/api/favourites" && init?.method === "POST") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(<PlayerProfileDrawer userId="u-2" onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Adaeze" })).toBeInTheDocument();
    });

    expect(screen.getByText(/Level 28 \/ 70/i)).toBeInTheDocument();
    expect(screen.getByText(/Big Gifter \(Tier 3\)/i)).toBeInTheDocument();
    expect(screen.getByText(/B\.Sc\. Economics/i)).toBeInTheDocument();
    expect(screen.getByText(/1712/)).toBeInTheDocument();
    expect(screen.getByText(/Won 4P Chase Match/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Follow$/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Following$/i })).toBeInTheDocument();
    });
    expect(screen.getByText("43")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Favourite$/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Favourited$/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Back to Game/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });
});

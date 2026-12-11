/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DashboardWorkspaceClient } from "@/components/dashboard/DashboardWorkspaceClient";
import type { Profile } from "@/types/database";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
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
    rpc: vi.fn(),
    from: () => ({
      update: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }),
      select: () => ({
        eq: () => ({ maybeSingle: vi.fn() }),
      }),
    }),
  }),
}));

vi.mock("@/components/theme/ThemeProvider", () => ({
  ThemeSwitcher: () => null,
}));

vi.mock("@/components/brand/MumcyTikTokStatsBanner", () => ({
  MumcyTikTokStatsBanner: () => null,
}));

vi.mock("@/components/crm/SubtleAudiencePrompt", () => ({
  SubtleAudiencePrompt: () => null,
}));

vi.mock("@/components/dashboard/RoleToolsWorkbench", () => ({
  RoleToolsWorkbench: () => null,
}));

vi.mock("@/lib/upload-media", () => ({
  uploadClanMedia: vi.fn(),
}));

const profile = {
  id: "u-dash-1",
  username: "dash_member",
  display_name: "Dash Member",
  role: "member",
  loyalty_points: 40,
  raffle_tickets: 1,
  seal_serial_code: "TRC-001",
  last_checkin_date: null,
  tiktok_handle: null,
  avatar_url: null,
  cover_url: null,
  bio: null,
  city: null,
  country: "Nigeria",
  state_of_origin: null,
  birth_day: null,
  birth_month: null,
  social_link: null,
} as unknown as Profile;

const baseProps = {
  profile,
  tiktokStats: {
    handle: "mumcyimisiioluwa",
    profileUrl: "https://www.tiktok.com/@mumcyimisiioluwa",
    nickname: "Mumcy",
    followerCount: 0,
    heartCount: 0,
    followingCount: 0,
    isLiveSynced: false,
    fetchedAt: "2026-12-11T00:00:00Z",
  },
  existingCrm: null,
  myCashouts: [],
  myListings: [],
  myHelps: [],
  myWonPins: [],
  myBattleApps: [],
  myClinicBookings: [],
  myWishes: [],
  myCampaigns: [],
  myAffiliate: null,
  giveawayEntriesCount: 0,
  giveawayWinsCount: 0,
  activeMissions: [],
  completedMissionIdsToday: [],
  missionsDoneToday: 0,
  missionsTotal: 0,
  postsCount: 0,
  unreadDms: 0,
  checkedInToday: false,
};

describe("DashboardWorkspaceClient money tools", () => {
  it("surfaces TRC wallet quick tool instead of frozen cashout", () => {
    render(
      <DashboardWorkspaceClient
        {...baseProps}
        walletSnapshot={{
          ordinary: 10,
          promotional: 5,
          withdrawablePrize: 2,
          error: null,
        }}
      />
    );

    expect(screen.getByRole("link", { name: /TRC Coin Wallet/i })).toHaveAttribute(
      "href",
      "/wallet"
    );
    expect(screen.getByRole("link", { name: /Weekly TRC Raffle/i })).toHaveAttribute(
      "href",
      "/raffle"
    );
    expect(screen.queryByRole("link", { name: /Cash Out Coins/i })).toBeNull();
  });

  it("shows live wallet balances and journey links on the wallet tab", async () => {
    const user = userEvent.setup();
    render(
      <DashboardWorkspaceClient
        {...baseProps}
        walletSnapshot={{
          ordinary: 10,
          promotional: 5,
          withdrawablePrize: 2,
          error: null,
        }}
      />
    );

    await user.click(screen.getByRole("button", { name: /Wallet & Coins/i }));

    expect(screen.getByLabelText(/TRC Coin wallet tools/i)).toBeInTheDocument();
    const journey = screen.getByLabelText(/Member money journey/i);
    expect(journey.querySelector('a[href="/wallet/claim"]')).toBeTruthy();
    expect(journey.querySelector('a[href="/marketplace/sell"]')).toBeTruthy();
    expect(journey.querySelector('a[href="/raffle"]')).toBeTruthy();
    expect(journey.querySelector('a[href="/arena"]')).toBeTruthy();
    expect(screen.getByText(/Legacy TikTok cash-outs/i)).toBeInTheDocument();
    expect(
      screen.getByText(/TikTok coin-to-bank desk is frozen/i)
    ).toBeInTheDocument();
  });
});

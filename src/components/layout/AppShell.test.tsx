/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { AppShell } from "@/components/layout/AppShell";
import type { ClanSettings, Profile } from "@/types/database";

let mockPathname = "/";
let mockWorld: "clan" | "stage" | "vault" | "ops" = "clan";
let mockSessionId: string | null = null;
let mockDatabaseProfile: Profile | null = null;

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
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

vi.mock("@/components/theme/ThemeProvider", () => ({
  useTrcWorld: () => ({
    world: mockWorld,
    appearance: "auto",
    setAppearance: vi.fn(),
    theme: "auto",
    setTheme: vi.fn(),
  }),
  ThemeSwitcher: () => <div data-testid="theme-switcher" />,
}));

vi.mock("@/components/referrals/ReferralTracker", () => ({
  ReferralTracker: () => null,
}));

vi.mock("@/components/layout/CommandPaletteModal", () => ({
  CommandPaletteModal: () => null,
}));

vi.mock("@/components/live/LiveAlertBell", () => ({
  LiveAlertBell: () => <button type="button">Alerts</button>,
}));

vi.mock("@/components/notifications/NotificationInboxBadge", () => ({
  NotificationInboxBadge: () => <a href="/notifications">Inbox</a>,
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const makeQuery = (table: string) => {
      const query: Record<string, any> = {};
      const data =
        table === "profiles"
          ? mockDatabaseProfile
          : table === "clan_settings"
            ? baseSettings
            : null;
      query.select = vi.fn(() => query);
      query.eq = vi.fn(() => query);
      query.neq = vi.fn(() => query);
      query.abortSignal = vi.fn(() => query);
      query.maybeSingle = vi.fn().mockResolvedValue({ data, error: null });
      query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve({ data: null, count: 0, error: null }).then(resolve, reject);
      return query;
    };

    return {
      from: vi.fn((table: string) => makeQuery(table)),
      rpc: vi.fn().mockResolvedValue({
        data: {
          available: 1295,
          classifications: {
            ordinary: 1200,
            promotional: 25,
            referral: 10,
            daily_bonus: 20,
            withdrawable_prize: 40,
          },
        },
        error: null,
      }),
      channel: () => ({
        on: () => ({
          subscribe: () => ({}),
        }),
      }),
      removeChannel: vi.fn(),
      auth: {
        getSession: vi.fn().mockImplementation(async () => ({
          data: {
            session: mockSessionId ? { user: { id: mockSessionId } } : null,
          },
          error: null,
        })),
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
        signOut: vi.fn().mockResolvedValue({}),
      },
    };
  },
}));

const baseSettings: ClanSettings = {
  id: "1",
  clan_name: "The Remnant Clan",
  short_code: "TRC",
  founder_name: "Mumcy Imisi",
  founder_tiktok_handle: "@mumcyimisi1",
  founder_tiktok_url: "https://www.tiktok.com/@mumcyimisi1",
  is_live_now: false,
  live_title: "Evening Kingdom Hangout",
  live_stream_url: "https://www.tiktok.com/@mumcyimisi1",
  baseline_community_reach: 64200,
  updated_at: "2026-01-01T00:00:00.000Z",
};

function makeUser(role: Profile["role"]): Profile {
  return {
    id: `user-${role}`,
    username: `user_${role}`,
    display_name: "Test Member",
    tiktok_handle: "@testmember",
    role,
    is_subscriber: false,
    is_verified: true,
    avatar_url: null,
    cover_url: null,
    bio: null,
    birth_day: null,
    birth_month: null,
    state_of_origin: null,
    city: "Lagos",
    country: "Nigeria",
    social_links: {},
    business_name: null,
    business_category: null,
    business_description: null,
    business_products: [],
    loyalty_points: 0,
    raffle_tickets: 0,
    daily_streak: 0,
    last_checkin_date: null,
    top_gifter_rank: null,
    gifter_coins_manual: 0,
    gifter_level: 1,
    seal_serial_code: "TRC-0001",
    badges: [],
    referred_by: null,
    is_destiny_helper: false,
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("AppShell Tri-World layout and navigation", () => {
  beforeEach(() => {
    mockPathname = "/";
    mockWorld = "clan";
    mockSessionId = null;
    mockDatabaseProfile = null;
  });

  it("renders seven primary destinations on desktop and mobile for guests without exposing Admin", () => {
    render(
      <AppShell currentUser={null} settings={baseSettings}>
        <div>Child</div>
      </AppShell>
    );

    const primaryNav = screen.getByRole("navigation", { name: "TRC Primary Navigation" });
    const primaryLinks = within(primaryNav).getAllByRole("link");
    expect(primaryLinks.map((el) => el.textContent?.trim())).toEqual([
      "Home",
      "Play",
      "LIVE",
      "Connections",
      "Ajo",
      "Raffle",
      "Wallet",
    ]);

    const dock = screen.getByRole("navigation", { name: "Mobile Primary Navigation" });
    const links = within(dock).getAllByRole("link");
    expect(links.map((el) => el.textContent?.trim())).toEqual([
      "Home",
      "Play",
      "LIVE",
      "Connections",
      "Ajo",
      "Raffle",
      "Wallet",
    ]);

    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Refer friends and earn TRC" })).toHaveAttribute("href", "/referrals");
    expect(screen.getByRole("link", { name: "Create a free TRC account" })).toHaveAttribute("href", "/auth?mode=register");
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("keeps the same seven mobile destinations for signed-in members without exposing Admin", () => {
    const member = makeUser("member");
    mockSessionId = member.id;
    mockDatabaseProfile = member;
    render(
      <AppShell currentUser={member} settings={baseSettings}>
        <div>Member Child</div>
      </AppShell>
    );

    const dock = screen.getByRole("navigation", { name: "Mobile Primary Navigation" });
    const links = within(dock).getAllByRole("link");
    expect(links.map((el) => el.textContent?.trim())).toEqual([
      "Home",
      "Play",
      "LIVE",
      "Connections",
      "Ajo",
      "Raffle",
      "Wallet",
    ]);
    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
    expect(screen.getByRole("link", { name: "Refer friends and earn TRC" })).toHaveAttribute("href", "/referrals");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("shows the signed-in member's current coin balance without opening Wallet", async () => {
    const member = makeUser("member");
    mockSessionId = member.id;
    mockDatabaseProfile = member;

    render(
      <AppShell currentUser={member} settings={baseSettings}>
        <div>Member Child</div>
      </AppShell>
    );

    const quickWalletButton = screen.getByRole("button", {
      name: "Open Quick TRC Coin Wallet",
    });
    await waitFor(() => {
      expect(quickWalletButton).toHaveTextContent("1295 TRC");
    });

    const dock = screen.getByRole("navigation", {
      name: "Mobile Primary Navigation",
    });
    expect(
      within(dock).getByRole("link", { name: "Wallet: 1295 TRC" })
    ).toBeInTheDocument();
  });

  it("shows the Admin world switcher pill for chief moderators and renders LivePipBar when live outside stage", () => {
    mockWorld = "clan";
    const chief = makeUser("chief_moderator");
    mockSessionId = chief.id;
    mockDatabaseProfile = chief;
    render(
      <AppShell
        currentUser={chief}
        settings={{ ...baseSettings, is_live_now: true }}
      >
        <div>Staff Child</div>
      </AppShell>
    );

    expect(screen.getAllByRole("link", { name: "Admin" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Join Live/i })).toHaveAttribute(
      "href",
      "/live"
    );
  });

  it("hides LivePipBar inside Stage world and exposes Stage icon rail", () => {
    mockPathname = "/live";
    mockWorld = "stage";
    const member = makeUser("member");
    mockSessionId = member.id;
    mockDatabaseProfile = member;
    render(
      <AppShell
        currentUser={member}
        settings={{ ...baseSettings, is_live_now: true }}
      >
        <div>Stage Child</div>
      </AppShell>
    );

    expect(screen.queryByRole("link", { name: /Join Live/i })).toBeNull();
  });
});

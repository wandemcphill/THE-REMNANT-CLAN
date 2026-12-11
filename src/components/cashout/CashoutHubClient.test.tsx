/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CashoutHubClient } from "@/components/cashout/CashoutHubClient";
import type { CashoutSettings, Profile } from "@/types/database";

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
    channel: () => ({
      on: () => ({ subscribe: () => ({}) }),
    }),
    removeChannel: vi.fn(),
    rpc: vi.fn(),
    from: () => ({
      update: () => ({ eq: vi.fn() }),
    }),
  }),
}));

const closedSettings = {
  id: "trc",
  is_desk_open: false,
  rate_ngn_per_1000_coins: 7000,
  rate_usd_per_1000_coins: 5,
  rate_gbp_per_1000_coins: 4,
  service_fee_percent: 5,
  min_coins: 1000,
  max_coins: 50000,
  official_receiving_handle: "@trc_desk",
  transfer_instructions: "Send coins",
  payout_sla_text: "24h",
  updated_at: "2026-12-11T00:00:00Z",
} as CashoutSettings;

const member = {
  id: "u-1",
  username: "member",
  display_name: "Member",
  role: "member",
} as Profile;

describe("CashoutHubClient", () => {
  it("shows frozen-desk tools instead of the submit form when closed", () => {
    render(
      <CashoutHubClient
        currentUser={member}
        settings={closedSettings}
        myRequests={[]}
        stats={{ completed_payouts: 0, total_coins_converted: 0 }}
      />
    );

    expect(screen.getByText("Cash desk frozen")).toBeInTheDocument();
    expect(screen.getByText(/Desk closed/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Open TRC Coin wallet/i })
    ).toHaveAttribute("href", "/wallet");
    expect(
      screen.getByRole("link", { name: /Sell TRC \/ cash out/i })
    ).toHaveAttribute("href", "/marketplace/sell");
    expect(
      screen.queryByRole("button", { name: /Create Cash-Out Request/i })
    ).toBeNull();
    expect(screen.queryByText(/Live Payout Calculator/i)).toBeNull();
  });
});

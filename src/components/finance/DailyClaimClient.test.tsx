/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DailyClaimClient } from "@/components/finance/DailyClaimClient";
import type { Profile } from "@/types/database";

const refresh = vi.fn();
const rpc = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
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
  createClient: () => ({ rpc }),
}));

const member = {
  id: "u-1",
  username: "adewale",
  display_name: "Adewale",
  role: "member",
} as Profile;

describe("DailyClaimClient", () => {
  beforeEach(() => {
    rpc.mockReset();
    refresh.mockReset();
  });

  it("renders a sign-in empty state when the profile is missing", () => {
    render(<DailyClaimClient currentUser={null} initialStatus={null} />);
    expect(screen.getByText("Profile unavailable")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth?mode=login&next=/wallet/claim"
    );
  });

  it("shows unavailable status empty state when claim RPC status is null", () => {
    render(<DailyClaimClient currentUser={member} initialStatus={null} />);
    expect(screen.getByText("Claim status unavailable")).toBeInTheDocument();
  });

  it("claims promotional TRC and marks the day claimed", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({
      data: {
        amount: 5,
        classification: "promotional",
        claim_day: "2026-12-11",
      },
      error: null,
    });

    render(
      <DailyClaimClient
        currentUser={member}
        initialStatus={{
          claim_day: "2026-12-11",
          timezone: "Africa/Lagos",
          available: true,
          claimed: false,
          amount: 5,
        }}
      />
    );

    await user.click(
      screen.getByRole("button", { name: "Claim 5 Promotional TRC" })
    );

    await waitFor(() => {
      expect(screen.getByText("Already claimed for today.")).toBeInTheDocument();
    });
    expect(rpc).toHaveBeenCalledWith("trc_claim_daily_promotional");
    expect(refresh).toHaveBeenCalled();
  });

  it("surfaces claim RPC failures as an alert", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "Already claimed today" },
    });

    render(
      <DailyClaimClient
        currentUser={member}
        initialStatus={{
          claim_day: "2026-12-11",
          timezone: "Africa/Lagos",
          available: true,
          claimed: false,
          amount: 5,
        }}
      />
    );

    await user.click(
      screen.getByRole("button", { name: "Claim 5 Promotional TRC" })
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Already claimed today");
    });
  });

  it("shows pool-empty empty state when promotional allocation is exhausted", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "promotional allocation exhausted" },
    });

    render(
      <DailyClaimClient
        currentUser={member}
        initialStatus={{
          claim_day: "2026-12-11",
          timezone: "Africa/Lagos",
          available: true,
          claimed: false,
          amount: 5,
        }}
      />
    );

    await user.click(
      screen.getByRole("button", { name: "Claim 5 Promotional TRC" })
    );

    await waitFor(() => {
      expect(screen.getByText("Pool empty for now")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Claim 5/i })).toBeNull();
  });
});

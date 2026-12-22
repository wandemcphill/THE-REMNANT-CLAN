/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WalletClient } from "@/components/finance/WalletClient";
import type { Profile } from "@/types/database";
import type { TrcCoinPurchaseOrder, TrcCoinWalletSummary } from "@/lib/finance/types";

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
  id: "u-wallet-1",
  username: "wallet_member",
  display_name: "Wallet Member",
  role: "member",
} as Profile;

const summary: TrcCoinWalletSummary = {
  user_id: member.id,
  asset_unit: "trc_coin",
  available: 12,
  escrow_locked: 0,
  reserved: 0,
  lifetime_purchased: 20,
  lifetime_received: 5,
  lifetime_transferred: 1,
  classifications: {
    ordinary: 12,
    promotional: 5,
    withdrawable_prize: 3,
  },
};

describe("WalletClient", () => {
  beforeEach(() => {
    rpc.mockReset();
    refresh.mockReset();
  });

  it("exposes the member money journey tools", () => {
    render(
      <WalletClient
        currentUser={member}
        summary={summary}
        summaryError={null}
        transactions={[]}
        transactionsError={null}
        purchaseOrders={[]}
        purchaseOrdersError={null}
      />
    );

    const journey = screen.getByLabelText(/wallet money journey/i);
    expect(journey.querySelector('a[href="/wallet/claim"]')).toBeTruthy();
    expect(journey.querySelector('a[href="/marketplace/buy#direct-purchase"]')).toBeTruthy();
    expect(journey.querySelector('a[href="/marketplace/buy#p2p-offers"]')?.textContent).toMatch(/buy via p2p/i);
    expect(journey.querySelector('a[href="/marketplace/sell"]')?.textContent).toMatch(/sell via p2p/i);
    expect(journey.querySelector('a[href="/raffle"]')).toBeTruthy();
    expect(journey.querySelector('a[href="/arena"]')).toBeTruthy();
    expect(journey.querySelector('a[href="/quizzes"]')).toBeTruthy();
  });

  it("offers a direct P2P sell route when the member has withdrawable prize TRC", () => {
    render(
      <WalletClient
        currentUser={member}
        summary={summary}
        summaryError={null}
        transactions={[]}
        transactionsError={null}
        purchaseOrders={[]}
        purchaseOrdersError={null}
      />
    );

    const callout = screen.getByTestId("prize-p2p-sell-callout");
    expect(callout).toHaveTextContent("3 TRC");
    expect(
      screen.getByRole("link", { name: /find traders to buy your prize/i })
    ).toHaveAttribute("href", "/marketplace/sell?asset=trc_coin");
  });

  it("shows a wallet unavailable banner when summary fails", () => {
    render(
      <WalletClient
        currentUser={member}
        summary={null}
        summaryError="ledger offline"
        transactions={[]}
        transactionsError={null}
        purchaseOrders={[]}
        purchaseOrdersError={null}
      />
    );

    expect(screen.getByText("Wallet unavailable")).toBeInTheDocument();
    expect(screen.getByText(/ledger offline/i)).toBeInTheDocument();
  });

  it("surfaces wholesale ?purchase= return status for matching orders", () => {
    const po: TrcCoinPurchaseOrder = {
      id: "po-settled",
      trader_user_id: member.id,
      asset_unit: "trc_coin",
      coin_qty: 40,
      fiat_amount: 32,
      wholesale_rate_snapshot: 0.8,
      provider: "paystack",
      internal_reference: "WH-RETURN-1",
      provider_reference: "psk_1",
      status: "settled",
      expires_at: null,
      evidence_path: null,
      created_at: "2026-12-11T00:00:00Z",
      settled_at: "2026-12-11T00:01:00Z",
    };
    render(
      <WalletClient
        currentUser={member}
        summary={summary}
        summaryError={null}
        transactions={[]}
        transactionsError={null}
        purchaseOrders={[po]}
        purchaseOrdersError={null}
        purchaseReturnRef="WH-RETURN-1"
      />
    );
    expect(screen.getByText("Wholesale settled")).toBeInTheDocument();
    expect(document.querySelector('[data-purchase-highlight="true"]')).toBeTruthy();
  });

  it("converts prize to ordinary via RPC with idempotency", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({
      data: { converted: "2", idempotent: false },
      error: null,
    });

    render(
      <WalletClient
        currentUser={member}
        summary={summary}
        summaryError={null}
        transactions={[]}
        transactionsError={null}
        purchaseOrders={[]}
        purchaseOrdersError={null}
      />
    );

    await user.type(
      screen.getByLabelText(/convert prize → ordinary/i),
      "2"
    );
    await user.click(screen.getByRole("button", { name: /^convert$/i }));

    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(
        "trc_coin_convert_prize_to_ordinary",
        expect.objectContaining({
          p_amount: 2,
          p_idempotency_key: expect.any(String),
        })
      );
    });
    expect(
      await screen.findByText(/Converted 2 Withdrawable Prize TRC/i)
    ).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });
});

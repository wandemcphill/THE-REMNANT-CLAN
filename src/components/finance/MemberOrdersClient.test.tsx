/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemberOrdersClient } from "@/components/finance/MemberOrdersClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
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
  createClient: () => ({ rpc: vi.fn() }),
}));

describe("MemberOrdersClient", () => {
  it("renders load errors as an alert", () => {
    render(<MemberOrdersClient orders={[]} loadError="orders failed" />);
    expect(screen.getByRole("alert")).toHaveTextContent("orders failed");
  });

  it("shows the coin seller WhatsApp number only while the trader's coins are locked in escrow", async () => {
    const order = {
      id: "order-member-buy",
      lock_txn_id: "lock-member-buy",
      direction: "user_buys" as const,
      asset_unit: "trc_coin" as const,
      coin_qty: 5,
      quoted_rate_ngn: 100,
      fiat_total: 500,
      fiat_currency: "NGN",
      payment_method: "Bank transfer",
      status: "payment_pending",
      payment_window_expires_at: "2026-12-24T12:00:00Z",
      first_confirmation_at: null,
      proof_json: null,
      terms_snapshot: { trader_settlement: { whatsapp_number: "+2348012345678" } },
      delivery_details: {},
      created_at: "2026-12-23T00:00:00Z",
      trader: { username: "trader_one", display_name: "Trader One" },
    };
    const { rerender } = render(<MemberOrdersClient orders={[order]} loadError={null} />);

    const contact = await screen.findByRole("link", { name: "Message coin seller on WhatsApp" });
    expect(contact).toHaveAttribute("href", expect.stringContaining("wa.me/2348012345678"));
    expect(screen.getByText("+2348012345678")).toBeInTheDocument();

    rerender(<MemberOrdersClient orders={[{ ...order, status: "released" }]} loadError={null} />);
    expect(screen.queryByRole("link", { name: "Message coin seller on WhatsApp" })).not.toBeInTheDocument();
  });

  it("lets the customer dispute a TRC Coin transfer without a customer confirmation button", async () => {
    const order = {
      id: "order-member-dispute",
      lock_txn_id: "lock-member-dispute",
      direction: "user_sells" as const,
      asset_unit: "trc_coin" as const,
      coin_qty: 5,
      quoted_rate_ngn: 100,
      fiat_total: 500,
      fiat_currency: "NGN",
      payment_method: "Bank transfer",
      status: "payment_confirming",
      payment_window_expires_at: "2026-12-24T12:00:00Z",
      first_confirmation_at: "2026-12-23T00:00:00Z",
      trader_transfer_confirmed_at: "2026-12-23T00:00:00Z",
      proof_json: null,
      terms_snapshot: { trader_settlement: { whatsapp_number: "+2348012345678" } },
      delivery_details: {},
      created_at: "2026-12-23T00:00:00Z",
      trader: { username: "trader_one", display_name: "Trader One" },
    };
    render(<MemberOrdersClient orders={[order]} loadError={null} />);

    expect(screen.getByRole("button", { name: "Open dispute" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /I have made payment|I have received payment/i })).not.toBeInTheDocument();
    expect(screen.getByText(/trader has marked the transfer/i)).toBeInTheDocument();
  });

  it("lets a customer dispute immediately while a TRC Coin transfer is pending", () => {
    const order = {
      id: "order-member-pending-dispute",
      lock_txn_id: "lock-member-pending-dispute",
      direction: "user_sells" as const,
      asset_unit: "trc_coin" as const,
      coin_qty: 5,
      quoted_rate_ngn: 100,
      fiat_total: 500,
      fiat_currency: "NGN",
      payment_method: "Bank transfer",
      status: "payment_pending",
      payment_window_expires_at: "2026-12-24T12:00:00Z",
      first_confirmation_at: null,
      trader_transfer_confirmed_at: null,
      proof_json: null,
      terms_snapshot: { trader_settlement: { whatsapp_number: "+2348012345678" } },
      delivery_details: {},
      created_at: "2026-12-23T00:00:00Z",
      trader: { username: "trader_one", display_name: "Trader One" },
    };
    render(<MemberOrdersClient orders={[order]} loadError={null} />);

    expect(screen.getByRole("button", { name: "Open dispute" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel unpaid order" })).toBeInTheDocument();
    expect(screen.getByText(/if money has moved, open a dispute instead/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /I have made payment|I have received payment/i })).not.toBeInTheDocument();
  });

  it("renders an empty state with a path back to the buy book", () => {
    render(<MemberOrdersClient orders={[]} loadError={null} />);
    expect(screen.getByText("No marketplace orders yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse buy offers" })
    ).toHaveAttribute("href", "/marketplace/buy");
  });
});

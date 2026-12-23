/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TraderOrdersClient } from "@/components/finance/TraderOrdersClient";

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

describe("TraderOrdersClient", () => {
  it("renders load errors as an alert", () => {
    render(<TraderOrdersClient orders={[]} loadError="desk orders failed" />);
    expect(screen.getByRole("alert")).toHaveTextContent("desk orders failed");
  });

  it("shows a member coin seller WhatsApp number only while member coins are escrowed", async () => {
    const order = {
      id: "order-trader-sell",
      lock_txn_id: "lock-trader-sell",
      direction: "user_sells" as const,
      asset_unit: "trc_coin" as const,
      coin_qty: 7,
      quoted_rate_ngn: 100,
      fiat_total: 700,
      fiat_currency: "NGN",
      payment_method: "Bank transfer",
      status: "payment_pending",
      payment_window_expires_at: "2026-12-24T12:00:00Z",
      first_confirmation_at: null,
      proof_json: null,
      terms_snapshot: { customer_settlement: { whatsapp_number: "+2348098765432" } },
      delivery_details: {},
      created_at: "2026-12-23T00:00:00Z",
      customer: { username: "member_one", display_name: "Member One" },
    };
    const { rerender } = render(<TraderOrdersClient orders={[order]} loadError={null} />);

    const contact = await screen.findByRole("link", { name: "Message coin seller on WhatsApp" });
    expect(contact).toHaveAttribute("href", expect.stringContaining("wa.me/2348098765432"));
    expect(screen.getByText("+2348098765432")).toBeInTheDocument();

    rerender(<TraderOrdersClient orders={[{ ...order, status: "released" }]} loadError={null} />);
    expect(screen.queryByRole("link", { name: "Message coin seller on WhatsApp" })).not.toBeInTheDocument();
  });

  it("shows the trader confirmation window and does not offer trader-side dispute", () => {
    const order = {
      id: "order-trader-confirmed",
      lock_txn_id: "lock-trader-confirmed",
      direction: "user_sells" as const,
      asset_unit: "trc_coin" as const,
      coin_qty: 7,
      quoted_rate_ngn: 100,
      fiat_total: 700,
      fiat_currency: "NGN",
      payment_method: "Bank transfer",
      status: "payment_confirming",
      payment_window_expires_at: "2026-12-24T12:00:00Z",
      first_confirmation_at: "2026-12-23T00:00:00Z",
      trader_transfer_confirmed_at: "2026-12-23T00:00:00Z",
      proof_json: null,
      terms_snapshot: { customer_settlement: { whatsapp_number: "+2348098765432" } },
      delivery_details: {},
      created_at: "2026-12-23T00:00:00Z",
      customer: { username: "member_one", display_name: "Member One" },
    };
    render(<TraderOrdersClient orders={[order]} loadError={null} />);

    expect(screen.getByText(/customer can dispute during the five-minute escrow window/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open dispute" })).not.toBeInTheDocument();
  });

  it("renders an empty state with a path back to offers", () => {
    render(<TraderOrdersClient orders={[]} loadError={null} />);
    expect(screen.getByText("No marketplace orders yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage offers" })).toHaveAttribute(
      "href",
      "/trader/offers"
    );
  });
});

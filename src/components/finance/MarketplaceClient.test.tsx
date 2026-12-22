/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MarketplaceClient } from "@/components/finance/MarketplaceClient";

const rpc = vi.fn();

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
  createClient: () => ({ rpc }),
}));

const offer = {
  id: "offer-1",
  side: "sell" as const,
  asset_unit: "trc_coin" as const,
  tiktok_inventory_status: null,
  rate_ngn: 100,
  available_qty: 50,
  buy_capacity: null,
  min_qty: 1,
  max_qty: 20,
  payment_methods: ["Bank transfer", "OPay"],
  completed_orders: 3,
  completion_percent: 100,
  rating_avg: 5,
  trader: {
    username: "trader_one",
    display_name: "Trader One",
    avatar_url: null,
  },
  profile: {
    nationality: "Nigerian",
    country_of_operation: "Nigeria",
    status: "approved",
    username: "trader_one",
  },
};

describe("MarketplaceClient", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("renders marketplace load errors as an alert", () => {
    render(
      <MarketplaceClient
        mode="buy"
        currentUserId="u-1"
        offers={[]}
        loadError="offers query failed"
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("offers query failed");
  });

  it("renders an empty state when the buy book has no live offers", () => {
    render(
      <MarketplaceClient
        mode="buy"
        currentUserId="u-1"
        offers={[]}
        loadError={null}
      />
    );
    expect(screen.getByText("No live offers on this side")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View sell offers" })
    ).toHaveAttribute("href", "/marketplace/sell");
  });

  it("points guests at sign-in before they can order", () => {
    render(
      <MarketplaceClient
        mode="buy"
        currentUserId={null}
        offers={[offer]}
        loadError={null}
      />
    );
    expect(screen.getByText("Sign in required to order")).toBeInTheDocument();
  });

  it("requires a payment method before opening an order", async () => {
    const user = userEvent.setup();
    render(
      <MarketplaceClient
        mode="buy"
        currentUserId="u-1"
        offers={[offer]}
        loadError={null}
      />
    );

    await user.click(screen.getByRole("button", { name: "Buy" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose one of this offer's payment methods"
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it("requires a WhatsApp number before opening a TRC Coin order", async () => {
    const user = userEvent.setup();
    render(
      <MarketplaceClient
        mode="buy"
        currentUserId="u-1"
        offers={[offer]}
        loadError={null}
      />
    );
    await user.selectOptions(
      screen.getByLabelText(/payment method for trader one/i),
      "Bank transfer"
    );
    await user.click(screen.getByRole("button", { name: "Buy" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/WhatsApp number/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("opens an order after a payment method is chosen", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { id: "ord-1", lock_txn_id: "lock-1", delivery_details: { trader_settlement: { whatsapp_number: "+2348012345678" } } }, error: null });

    render(
      <MarketplaceClient
        mode="buy"
        currentUserId="u-1"
        offers={[offer]}
        loadError={null}
      />
    );

    await user.selectOptions(
      screen.getByLabelText(/payment method for trader one/i),
      "Bank transfer"
    );
    await user.type(screen.getByLabelText(/your whatsapp number/i), "+2348012345678");
    await user.click(screen.getByRole("button", { name: "Buy" }));

    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(
        "trc_p2p_create_order",
        expect.objectContaining({
          p_offer_id: "offer-1",
          p_payment_method: "Bank transfer",
          p_trade_details: expect.objectContaining({ whatsapp_number: "+2348012345678" }),
        })
      );
    });
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Open your order" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Message trader on WhatsApp" })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Message trader on WhatsApp" })).toHaveAttribute(
      "href",
      expect.stringContaining("wa.me/2348012345678")
    );
    expect(screen.getByText("+2348012345678")).toBeInTheDocument();
  });

  it("asks guests to sign in instead of calling create_order", async () => {
    const user = userEvent.setup();
    render(
      <MarketplaceClient
        mode="buy"
        currentUserId={null}
        offers={[offer]}
        loadError={null}
      />
    );
    await user.selectOptions(
      screen.getByLabelText(/payment method for trader one/i),
      "OPay"
    );
    await user.click(screen.getByRole("button", { name: "Buy" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Sign in to open an order.");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("supports TikTok Coin purchases with required recipient @handle", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { id: "ord-tt-1" }, error: null });

    const tiktokOffer = {
      ...offer,
      id: "offer-tt-1",
      asset_unit: "tiktok_coin" as const,
      tiktok_inventory_status: "manually_verified",
      rate_ngn: 24,
      available_qty: 5000,
    };

    render(
      <MarketplaceClient
        mode="buy"
        currentUserId="u-1"
        offers={[tiktokOffer]}
        loadError={null}
      />
    );

    await user.selectOptions(
      screen.getByLabelText(/payment method for trader one/i),
      "OPay"
    );
    await user.click(screen.getByRole("button", { name: "Buy" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Enter your TikTok @handle/i
    );
    expect(rpc).not.toHaveBeenCalled();

    await user.type(
      screen.getByPlaceholderText("@yourtiktokhandle"),
      "ayomide_live"
    );
    await user.click(screen.getByRole("button", { name: "Buy" }));

    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(
        "trc_p2p_create_order",
        expect.objectContaining({
          p_offer_id: "offer-tt-1",
          p_payment_method: "OPay",
          p_trade_details: { recipient_tiktok_handle: "@ayomide_live" },
        })
      );
    });
  });

  it("filters offers via structured Country and Nationality pickers", async () => {
    const user = userEvent.setup();
    const ukOffer = {
      ...offer,
      id: "offer-uk",
      profile: {
        nationality: "British",
        country_of_operation: "United Kingdom",
        status: "approved",
        username: "london_desk",
      },
      trader: {
        username: "london_desk",
        display_name: "London Desk",
        avatar_url: null,
      },
    };

    render(
      <MarketplaceClient
        mode="buy"
        currentUserId="u-1"
        offers={[offer, ukOffer]}
        loadError={null}
      />
    );

    expect(screen.getByText("Trader One")).toBeInTheDocument();
    expect(screen.getByText("London Desk")).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText("Country of operation"),
      "United Kingdom"
    );
    expect(screen.queryByText("Trader One")).not.toBeInTheDocument();
    expect(screen.getByText("London Desk")).toBeInTheDocument();
  });
});


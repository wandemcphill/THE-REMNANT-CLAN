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

  it("opens an order after a payment method is chosen", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { id: "ord-1" }, error: null });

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

    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith(
        "trc_p2p_create_order",
        expect.objectContaining({
          p_offer_id: "offer-1",
          p_payment_method: "Bank transfer",
        })
      );
    });
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open your orders" })
    ).toBeInTheDocument();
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
});


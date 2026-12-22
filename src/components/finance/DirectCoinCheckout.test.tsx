/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DirectCoinCheckout } from "@/components/finance/DirectCoinCheckout";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

describe("DirectCoinCheckout", () => {
  it("shows the direct member rate and calculates a Paystack total", () => {
    render(
      <DirectCoinCheckout
        signedIn
        rate={1.1}
        paystackEnabled
        korapayEnabled
      />
    );

    expect(screen.getByText(/₦1.10 per TRC/i)).toBeInTheDocument();
    expect(screen.getByText("₦110.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buy trc coin/i })).toBeEnabled();
  });

  it("enforces Paystack's ₦50 transaction minimum", () => {
    render(
      <DirectCoinCheckout signedIn rate={1.1} paystackEnabled korapayEnabled />
    );
    fireEvent.change(screen.getByLabelText(/trc coin quantity/i), {
      target: { value: "40" },
    });
    expect(screen.getByText(/minimum is ₦50\.00/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buy trc coin/i })).toBeDisabled();
  });

  it("blocks Korapay checkout when the computed NGN amount contains kobo", () => {
    render(
      <DirectCoinCheckout
        signedIn
        rate={1.1}
        paystackEnabled
        korapayEnabled
      />
    );

    fireEvent.change(screen.getByLabelText(/trc coin quantity/i), {
      target: { value: "101" },
    });
    fireEvent.change(screen.getByLabelText(/payment provider/i), {
      target: { value: "korapay" },
    });

    expect(screen.getByText(/whole-naira amount/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buy trc coin/i })).toBeDisabled();
  });

  it("requires sign-in before member direct checkout", () => {
    render(
      <DirectCoinCheckout
        signedIn={false}
        rate={1.1}
        paystackEnabled
        korapayEnabled
      />
    );
    expect(screen.getByRole("link", { name: /sign in to continue/i })).toHaveAttribute(
      "href",
      "/auth?mode=login&next=/marketplace/buy"
    );
  });
});

/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MarketplaceSubNav } from "@/components/finance/MarketplaceSubNav";

vi.mock("next/navigation", () => ({
  usePathname: () => "/marketplace/buy",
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

describe("MarketplaceSubNav", () => {
  it("marks the current marketplace tab and keeps all three destinations", () => {
    render(<MarketplaceSubNav />);
    const nav = screen.getByRole("navigation", { name: "Marketplace" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buy" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: "Sell" })).toHaveAttribute(
      "href",
      "/marketplace/sell"
    );
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute(
      "href",
      "/marketplace/orders"
    );
  });
});

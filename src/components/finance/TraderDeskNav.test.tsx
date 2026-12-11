/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TraderDeskNav } from "@/components/finance/TraderDeskNav";

vi.mock("next/navigation", () => ({
  usePathname: () => "/trader/orders",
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

describe("TraderDeskNav", () => {
  it("exposes desk navigation with the active orders tab", () => {
    render(<TraderDeskNav />);
    expect(
      screen.getByRole("navigation", { name: "Trader desk" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/trader/dashboard"
    );
  });
});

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

  it("renders an empty state with a path back to the buy book", () => {
    render(<MemberOrdersClient orders={[]} loadError={null} />);
    expect(screen.getByText("No marketplace orders yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse buy offers" })
    ).toHaveAttribute("href", "/marketplace/buy");
  });
});

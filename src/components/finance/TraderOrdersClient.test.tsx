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

  it("renders an empty state with a path back to offers", () => {
    render(<TraderOrdersClient orders={[]} loadError={null} />);
    expect(screen.getByText("No marketplace orders yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage offers" })).toHaveAttribute(
      "href",
      "/trader/offers"
    );
  });
});

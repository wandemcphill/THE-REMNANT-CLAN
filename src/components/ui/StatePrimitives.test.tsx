/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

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


describe("StatePrimitives", () => {
  it("renders EmptyState title, description, and action link", () => {
    render(
      <EmptyState
        eyebrow="Wallet"
        title="Nothing here"
        description="Try again later."
        actionLabel="Open wallet"
        actionHref="/wallet"
      />
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("Try again later.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open wallet" })).toHaveAttribute(
      "href",
      "/wallet"
    );
  });

  it("marks error banners as alerts and info banners as status", () => {
    const { rerender } = render(
      <StatusBanner tone="error" title="Failed" message="Network down" />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Network down");
    rerender(<StatusBanner tone="info" message="Still loading" />);
    expect(screen.getByRole("status")).toHaveTextContent("Still loading");
  });
});

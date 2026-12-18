/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ConnectionsProvider } from "@/components/connections/ConnectionsProvider";

vi.mock("next/navigation", () => ({
  usePathname: () => "/connections",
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

describe("ConnectionsProvider guest discovery experience", () => {
  it("renders public Connections product discovery with 18+ privacy notes and ?next=/connections auth links", () => {
    render(
      <ConnectionsProvider signedIn={false}>
        <div>Private Member Area</div>
      </ConnectionsProvider>
    );

    expect(screen.queryByText("Private Member Area")).toBeNull();
    expect(
      screen.getByRole("heading", {
        name: /Meet People Intentionally for Love, Friendship, Nikah & Events/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Love" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nikah" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Blueprint" })).toBeInTheDocument();

    const signIn = screen.getByRole("link", { name: /Sign in to Connections/i });
    expect(signIn).toHaveAttribute("href", "/auth?mode=login&next=%2Fconnections");

    const createAccount = screen.getByRole("link", {
      name: /Create Free TRC Account/i,
    });
    expect(createAccount).toHaveAttribute(
      "href",
      "/auth?mode=register&next=%2Fconnections"
    );
  });
});

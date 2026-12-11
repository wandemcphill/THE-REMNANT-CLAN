/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AdminSubNav } from "@/components/admin/AdminSubNav";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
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

describe("AdminSubNav gates", () => {
  it("hides owner-only desks from chief moderators", () => {
    render(<AdminSubNav viewerRole="chief_moderator" />);
    expect(
      screen.getByRole("link", { name: /Command Center/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Finance Tower/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Raffle Draws/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Dispute desk/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Treasury$/i })).toBeNull();
  });

  it("shows owner desks and treasury for Mumcy Imisi", () => {
    render(<AdminSubNav viewerRole="mumcy_imisi" />);
    expect(screen.getByRole("link", { name: /Finance Tower/i })).toBeInTheDocument();
    const raffle = screen.getByRole("link", { name: /Raffle Draws/i });
    expect(raffle).toBeInTheDocument();
    expect(raffle).toHaveAttribute("href", "/admin/finance#raffle-draws");
    expect(screen.getByRole("link", { name: /Dispute desk/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Treasury$/i })).toBeInTheDocument();
  });

  it("shows treasury for a delegated grantee without owner role", () => {
    render(
      <AdminSubNav viewerRole="chief_moderator" hasTreasuryAccess={true} />
    );
    expect(screen.getByRole("link", { name: /^Treasury$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /CHASE Desk/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Stickers & Gifts/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /DM & Coin Burn/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Finance Tower/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Raffle Draws/i })).toBeNull();
  });
});



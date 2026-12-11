/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { GiveawaysClient } from "@/components/giveaways/GiveawaysClient";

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

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/giveaways",
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    rpc: vi.fn(),
    from: vi.fn(() => ({
      insert: vi.fn(() => ({ select: vi.fn(() => ({ single: vi.fn() })) })),
    })),
  }),
}));

describe("GiveawaysClient", () => {
  it("keeps giveaways distinct from paid raffle in empty and header copy", () => {
    render(
      <GiveawaysClient
        currentUser={null}
        giveaways={[]}
        myEnteredIds={[]}
        myWonPins={[]}
        recentWinners={[]}
      />
    );

    expect(
      screen.getByText(/this page is not the paid trc coin raffle/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/no giveaways are open/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /open paid raffle board/i })
    ).toHaveAttribute("href", "/raffle");
    expect(screen.getByText(/no giveaway winners yet/i)).toBeInTheDocument();
  });
});

/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { GamesCatalogueClient } from "@/components/games/GamesCatalogueClient";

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

describe("GamesCatalogueClient", () => {
  it("shows all nine games with clear access, age and device requirements", () => {
    render(<GamesCatalogueClient isAuthenticated={false} />);

    expect(screen.getByRole("heading", { name: "Ludo 3D" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lagos Property Tycoon" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "WHOT Arena" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scrabble" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Checkers / Draughts" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Penalty Clash" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "TRC Boxing Championship" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "TRC Danfo" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "JAPA" })).toBeInTheDocument();

    expect(screen.getAllByTestId("animated-sticker-cover")).toHaveLength(9);
    expect(screen.getAllByText("What you can do")).toHaveLength(9);
    expect(screen.getByText(/Build a Lagos property empire/i)).toBeInTheDocument();
    expect(screen.getByText(/played to a clear winner rather than ending by counting leftover cards/i)).toBeInTheDocument();

    const japaCard = screen.getByRole("heading", { name: "JAPA" }).closest("article");
    expect(japaCard).not.toBeNull();
    expect(within(japaCard as HTMLElement).getByText("18+ only")).toBeInTheDocument();
    expect(within(japaCard as HTMLElement).getByText("Desktop keyboard")).toBeInTheDocument();
    expect(within(japaCard as HTMLElement).getByText("Sign-in required")).toBeInTheDocument();

    expect(screen.getByText(/9 games across three categories/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Quiz & Trivia/i })
    ).toHaveAttribute("href", "/quizzes");
    expect(screen.queryByText(/jackpot/i)).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Quiz competitions have their own hub" })
    ).toBeNull();
  });

  it("filters by category and access without mixing the quiz catalogue into Games", () => {
    render(<GamesCatalogueClient isAuthenticated={false} />);

    fireEvent.click(screen.getByRole("button", { name: /Board & card/ }));
    expect(screen.getByRole("heading", { name: "Ludo 3D" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "WHOT Arena" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Penalty Clash" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /All games/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by access" }), {
      target: { value: "guest" },
    });
    expect(screen.getByRole("heading", { name: "Ludo 3D" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Checkers / Draughts" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "JAPA" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "TRC Danfo" })).toBeNull();
  });

  it("filters the 18+ and desktop-keyboard requirements separately", () => {
    render(<GamesCatalogueClient isAuthenticated={false} />);
    const access = screen.getByRole("combobox", { name: "Filter by access" });

    fireEvent.change(access, { target: { value: "adult" } });
    expect(screen.getByRole("heading", { name: "JAPA" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "TRC Danfo" })).toBeNull();

    fireEvent.change(access, { target: { value: "keyboard" } });
    expect(screen.getByRole("heading", { name: "JAPA" })).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("shows sign-in actions to guests for account-gated games", () => {
    render(<GamesCatalogueClient isAuthenticated={false} />);
    const tycoon = screen.getByRole("heading", { name: "Lagos Property Tycoon" }).closest("article");
    expect(tycoon).not.toBeNull();
    expect(
      within(tycoon as HTMLElement).getByRole("link", { name: /Sign in to play/i })
    ).toHaveAttribute("href", "/property-tycoon");
  });

  it("removes the sign-in prompt for authenticated members", () => {
    render(<GamesCatalogueClient isAuthenticated />);
    const tycoon = screen.getByRole("heading", { name: "Lagos Property Tycoon" }).closest("article");
    expect(tycoon).not.toBeNull();
    expect(
      within(tycoon as HTMLElement).getByRole("link", { name: /Open Property Tycoon/i })
    ).toHaveAttribute("href", "/property-tycoon");
  });

  it("searches game names and modes and clears the complete filter state", () => {
    render(<GamesCatalogueClient isAuthenticated={false} />);

    const search = screen.getByRole("searchbox", { name: "Search TRC games" });
    fireEvent.change(search, { target: { value: "danfo" } });
    expect(screen.getByRole("heading", { name: "TRC Danfo" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Scrabble" })).toBeNull();

    fireEvent.change(search, { target: { value: "not a game" } });
    expect(screen.getByText("No games found")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
    expect(screen.getByRole("heading", { name: "Ludo 3D" })).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(9);
  });
});

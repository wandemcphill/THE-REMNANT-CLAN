/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
  it("renders all 10 genuine TRC games publicly with JAPA 18+ & desktop restrictions", () => {
    render(<GamesCatalogueClient isAuthenticated={false} />);

    expect(screen.getByRole("heading", { name: "Ludo 3D" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lagos Property Tycoon" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "WHOT Arena" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scrabble" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Checkers / Draughts" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Drop Zone" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Penalty Clash" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "TRC Boxing Championship" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "TRC Danfo" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "JAPA" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "TRC Quiz Arena" })).toBeInTheDocument();

    expect(screen.getByText(/18\+ Age Gate & Desktop Keyboard Required/i)).toBeInTheDocument();
    expect(screen.queryByText(/jackpot/i)).toBeNull();
  });

  it("filters games by category and search query", () => {
    render(<GamesCatalogueClient isAuthenticated={false} />);

    fireEvent.click(screen.getByRole("tab", { name: "Guest Playable" }));
    expect(screen.getByText("Ludo 3D")).toBeInTheDocument();
    expect(screen.getByText("TRC Quiz Arena")).toBeInTheDocument();
    expect(screen.queryByText("JAPA")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "All 10 Games" }));
    const search = screen.getByRole("searchbox", { name: "Search TRC games" });
    fireEvent.change(search, { target: { value: "danfo" } });
    expect(screen.getByText("TRC Danfo")).toBeInTheDocument();
    expect(screen.queryByText("Scrabble")).toBeNull();
  });
});

/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FeaturedGamesRail } from "@/components/games/FeaturedGamesRail";
import { TRC_GAMES_CATALOG } from "@/lib/products/catalog";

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

const FEATURED_IDS = [
  "boxing",
  "japa",
  "danfo",
  "whot",
  "property-tycoon",
  "checkers",
] as const;

const featuredGames = FEATURED_IDS.map((id) =>
  TRC_GAMES_CATALOG.find((game) => game.id === id)!
);

describe("FeaturedGamesRail", () => {
  it("shows all six featured games as instant, game-specific static posters", () => {
    render(<FeaturedGamesRail games={featuredGames} />);

    for (const id of FEATURED_IDS) {
      const game = TRC_GAMES_CATALOG.find((item) => item.id === id)!;
      expect(
        screen.getByRole("link", { name: new RegExp(game.title, "i") })
      ).toHaveAttribute("href", game.href);
      expect(screen.getByTestId("featured-game-poster-" + id)).toHaveAttribute(
        "data-poster-mode",
        "static"
      );
    }

    expect(screen.getByText("Power shots. Championship nights.")).toBeInTheDocument();
    expect(screen.getByText("Lagos to London. Your life, your move.")).toBeInTheDocument();
    expect(screen.getByText("Own the road. Build your fleet.")).toBeInTheDocument();
    expect(screen.getByText(/Swipe on mobile or scroll sideways/i)).toBeInTheDocument();
    expect(screen.getByText("Monopoly-style Lagos property board")).toBeInTheDocument();
    expect(screen.getByText("18+")).toBeInTheDocument();
    expect(screen.getByText("Desktop")).toBeInTheDocument();
    expect(screen.getByText(/Create and save up to three fighters/i)).toBeInTheDocument();
    expect(screen.getAllByText("What you can do")).toHaveLength(6);
    expect(document.querySelector("video, canvas")).toBeNull();

    // Only the three redesigned games receive HTML/CSS poster typography overlays.
    for (const id of ["boxing", "japa", "danfo"] as const) {
      expect(screen.getByTestId("featured-poster-overlay-" + id)).toBeInTheDocument();
    }
    for (const id of ["whot", "property-tycoon", "checkers"] as const) {
      expect(screen.queryByTestId("featured-poster-overlay-" + id)).toBeNull();
    }
    expect(screen.getByText("LAGOS → LONDON → ATLANTA")).toBeInTheDocument();
    expect(screen.getByText("KEKE NAPEP → KOROPE → YELLOW DANFO")).toBeInTheDocument();
    expect(screen.getByText("THE CHAMPIONSHIP EXPERIENCE")).toBeInTheDocument();
  });

  it("does not mount a video or WebGL scene even when a legacy clip URL is present", () => {
    const boxing = {
      ...TRC_GAMES_CATALOG.find((game) => game.id === "boxing")!,
      previewVideoSrc: "/videos/games/boxing-preview.webm",
    };

    const { container } = render(<FeaturedGamesRail games={[boxing]} />);

    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("canvas")).toBeNull();
    expect(screen.getByTestId("featured-game-poster-boxing")).toHaveAttribute(
      "data-poster-mode",
      "static"
    );
  });

  it("returns no content for an empty featured lineup", () => {
    const { container } = render(<FeaturedGamesRail games={[]} />);
    expect(container.firstChild).toBeNull();
  });
});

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
  it("renders six different raster promotional posters", () => {
    render(<FeaturedGamesRail games={featuredGames} />);

    const positions = new Set<string>();
    for (const id of FEATURED_IDS) {
      const game = TRC_GAMES_CATALOG.find((item) => item.id === id)!;
      expect(
        screen.getByRole("link", { name: new RegExp(game.title, "i") })
      ).toHaveAttribute("href", game.href);

      const poster = screen.getByTestId("featured-game-poster-" + id);
      expect(poster).toHaveAttribute("data-poster-mode", "raster");
      expect(poster).toHaveAttribute("role", "img");
      expect(poster.style.backgroundImage).toContain("featured-games-sprite.webp");
      expect(poster.style.backgroundSize).toBe("300% 200%");
      positions.add(poster.getAttribute("data-poster-position") ?? "");
      expect(poster.querySelector("svg, video, canvas, img")).toBeNull();
    }

    expect(positions.size).toBe(6);
    expect(screen.getByText(/Swipe on mobile or scroll sideways/i)).toBeInTheDocument();
    expect(screen.getByText("Monopoly-style Lagos property board")).toBeInTheDocument();
    expect(screen.getByText("18+")).toBeInTheDocument();
    expect(screen.getByText("Desktop")).toBeInTheDocument();
    expect(screen.getByText(/Create and save up to three fighters/i)).toBeInTheDocument();
    expect(screen.getAllByText("What you can do")).toHaveLength(6);
  });

  it("keeps a raster poster when a legacy clip URL is present", () => {
    const boxing = {
      ...TRC_GAMES_CATALOG.find((game) => game.id === "boxing")!,
      previewVideoSrc: "/videos/games/boxing-preview.webm",
    };

    render(<FeaturedGamesRail games={[boxing]} />);
    const poster = screen.getByTestId("featured-game-poster-boxing");

    expect(poster).toHaveAttribute("data-poster-mode", "raster");
    expect(poster.style.backgroundImage).toContain("featured-games-sprite.webp");
    expect(poster.querySelector("video, canvas, svg")).toBeNull();
  });

  it("returns no content for an empty featured lineup", () => {
    const { container } = render(<FeaturedGamesRail games={[]} />);
    expect(container.firstChild).toBeNull();
  });
});

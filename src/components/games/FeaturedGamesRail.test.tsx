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

vi.mock("@/components/games/FeaturedBoxingStoryPreview", () => ({
  FeaturedBoxingStoryPreview: () => (
    <div data-testid="boxing-scene-preview">Animated fight preview</div>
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
  it("showcases Boxing, JAPA, Danfo, WHOT, Property Tycoon and Checkers", () => {
    render(<FeaturedGamesRail games={featuredGames} />);

    for (const id of FEATURED_IDS) {
      const game = TRC_GAMES_CATALOG.find((item) => item.id === id)!;
      expect(
        screen.getByRole("link", { name: new RegExp(game.title, "i") })
      ).toHaveAttribute("href", game.href);
    }

    expect(screen.getByTestId("boxing-scene-preview")).toBeInTheDocument();
    expect(screen.getByText(/Swipe on mobile or scroll sideways/i)).toBeInTheDocument();
    expect(screen.getByText("Monopoly-style Lagos property board")).toBeInTheDocument();
    expect(screen.getByText("18+")).toBeInTheDocument();
    expect(screen.getByText("Desktop")).toBeInTheDocument();
    expect(screen.getByText(/Create and save up to three fighters/i)).toBeInTheDocument();
    expect(screen.getAllByText("What you can do")).toHaveLength(6);
  });

  it("renders muted, inline, looping footage only when a real preview source is supplied", () => {
    const boxing = {
      ...TRC_GAMES_CATALOG.find((game) => game.id === "boxing")!,
      previewVideoSrc: "/videos/games/boxing-preview.webm",
    };

    render(<FeaturedGamesRail games={[boxing]} />);

    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    expect(video).toHaveAttribute("src", "/videos/games/boxing-preview.webm");
    expect(video).toHaveProperty("muted", true);
    expect(video).toHaveAttribute("loop");
    expect(video).toHaveAttribute("playsinline");
  });

  it("returns no content for an empty featured lineup", () => {
    const { container } = render(<FeaturedGamesRail games={[]} />);
    expect(container.firstChild).toBeNull();
  });
});

/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { getServerAuthUserId } from "@/lib/supabase/server";
import GamesHubPage from "./page";

vi.mock("@/lib/supabase/server", () => ({
  getServerAuthUserId: vi.fn(),
}));

vi.mock("@/components/layout/PageChrome", () => ({
  PageFrame: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));

vi.mock("@/components/games/GamesCatalogueClient", () => ({
  GamesCatalogueClient: ({
    isAuthenticated,
  }: {
    isAuthenticated: boolean;
  }) => (
    <div data-testid="games-auth-state">
      {isAuthenticated ? "member" : "guest"}
    </div>
  ),
}));

describe("GamesHubPage auth resilience", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the Games Hub available as a guest when verified claims are unavailable", async () => {
    vi.mocked(getServerAuthUserId).mockResolvedValue(null);

    render(await GamesHubPage());

    expect(screen.getByTestId("games-auth-state")).toHaveTextContent("guest");
  });

  it("recognises a member from verified claims without calling auth.getUser", async () => {
    vi.mocked(getServerAuthUserId).mockResolvedValue("member-123");

    render(await GamesHubPage());

    expect(screen.getByTestId("games-auth-state")).toHaveTextContent("member");
    expect(getServerAuthUserId).toHaveBeenCalledOnce();
  });
});

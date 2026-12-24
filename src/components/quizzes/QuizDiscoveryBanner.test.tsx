/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QuizDiscoveryBanner } from "@/components/quizzes/QuizDiscoveryBanner";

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

describe("QuizDiscoveryBanner", () => {
  it("keeps the quiz destination organised into three feature families", () => {
    render(<QuizDiscoveryBanner liveSessionCount={2} isAuthenticated={false} />);

    expect(
      screen.getByRole("heading", { name: "Choose Your TRC Quiz Experience" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Competitive Quiz Games" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Quiz Shows & Live Experiences" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Solo Practice & Learning" })
    ).toBeInTheDocument();
  });

  it("keeps the hero to practice and live actions while individual game cards retain discovery links", () => {
    render(<QuizDiscoveryBanner liveSessionCount={2} isAuthenticated={false} />);

    expect(
      screen.getByRole("link", { name: /Start Free 18-Field Practice/i })
    ).toHaveAttribute("href", "#practice-studio");
    expect(
      screen.getByRole("link", { name: /2 live now/i })
    ).toHaveAttribute("href", "#live-quizzes");

    expect(
      screen.getAllByRole("link", { name: /CHASE Trivia Pursuit/i })
    ).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /Rankings/ })).toBeNull();
    expect(screen.getAllByTestId("animated-sticker-cover")).toHaveLength(7);
    expect(screen.getAllByText("What you can do")).toHaveLength(6);
    expect(screen.getByText(/outthink the chaser/i)).toBeInTheDocument();
    expect(screen.getAllByText(/same question passes to your opponent/i).length).toBeGreaterThanOrEqual(2);
  });

  it("labels public discovery differently for signed-in members and guests", () => {
    const { rerender } = render(
      <QuizDiscoveryBanner liveSessionCount={0} isAuthenticated={false} />
    );
    expect(screen.getByText("Open Public Discovery")).toBeInTheDocument();

    rerender(<QuizDiscoveryBanner liveSessionCount={1} isAuthenticated />);
    expect(screen.getByText("Signed-In Competitor")).toBeInTheDocument();
  });
});

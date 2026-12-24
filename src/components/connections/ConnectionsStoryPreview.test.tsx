/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { ConnectionsStoryPreview } from "@/components/connections/ConnectionsStoryPreview";

describe("ConnectionsStoryPreview", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("explains that Connections includes community, friendship and more than romance", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<ConnectionsStoryPreview />);

    expect(screen.getByTestId("connections-story-preview")).toBeInTheDocument();
    expect(screen.getByText("Your circle is bigger than romance.")).toBeInTheDocument();
    expect(screen.getByText("18+ ONLY")).toBeInTheDocument();
    expect(screen.getByText(/FRIENDS · COMMUNITY/)).toBeInTheDocument();
  });

  it("moves through the Connections story scenes when motion is allowed", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    render(<ConnectionsStoryPreview />);

    expect(screen.getByText("Your circle is bigger than romance.")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3900);
    });
    expect(screen.getByText("Turn shared interests into real plans.")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3900);
    });
    expect(screen.getByText("Good introductions begin with consent.")).toBeInTheDocument();
  });
});

/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { ConnectionsStoryPreview } from "@/components/connections/ConnectionsStoryPreview";

const originalMatchMedia = window.matchMedia;

function setReducedMotion(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockReturnValue({ matches }),
  });
}

describe("ConnectionsStoryPreview", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalMatchMedia) {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: originalMatchMedia,
      });
    } else {
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("explains that Connections includes community, friendship and more than romance", () => {
    setReducedMotion(true);
    render(<ConnectionsStoryPreview />);

    expect(screen.getByTestId("connections-story-preview")).toBeInTheDocument();
    expect(screen.getByText("Your circle is bigger than romance.")).toBeInTheDocument();
    expect(screen.getByText("18+ ONLY")).toBeInTheDocument();
    expect(screen.getByText(/FRIENDS · COMMUNITY/)).toBeInTheDocument();
  });

  it("moves through the Connections story scenes when motion is allowed", () => {
    vi.useFakeTimers();
    setReducedMotion(false);
    vi.stubGlobal("IntersectionObserver", undefined);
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

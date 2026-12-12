/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GatedVideoPlayer } from "@/components/media/GatedVideoPlayer";

vi.mock("next/navigation", () => ({
  usePathname: () => "/trailers",
}));

describe("GatedVideoPlayer preview enforcement", () => {
  it("pauses playback and shows registration gate once previewSeconds is reached", () => {
    const { container } = render(
      <GatedVideoPlayer
        src="https://example.com/trailer.mp4"
        isRegistered={false}
        previewSeconds={15}
      />,
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video).not.toBeNull();
    expect(screen.getByText(/Free 15s preview/i)).toBeInTheDocument();

    const pauseSpy = vi.fn();
    Object.defineProperty(video, "pause", { value: pauseSpy, configurable: true });
    Object.defineProperty(video, "currentTime", {
      value: 16,
      writable: true,
      configurable: true,
    });

    fireEvent.timeUpdate(video);

    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(video.currentTime).toBe(15);
    expect(screen.getByText(/Your 15-second preview ended/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Register to continue/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Replay preview/i })).toBeInTheDocument();
  });
});

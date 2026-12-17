// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ApexGiftScene } from "./ApexGiftScene";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubRaf() {
  const pending = new Map<number, FrameRequestCallback>();
  let id = 0;
  const raf = vi.fn((cb: FrameRequestCallback) => {
    pending.set(++id, cb);
    return id;
  });
  const caf = vi.fn((handle: number) => {
    pending.delete(handle);
  });
  vi.stubGlobal("requestAnimationFrame", raf);
  vi.stubGlobal("cancelAnimationFrame", caf);
  return { raf, caf, pending };
}

describe("ApexGiftScene", () => {
  it("builds the scene, then cancels the animation frame and removes the DOM on unmount", () => {
    const { raf, caf, pending } = stubRaf();
    const { container, unmount } = render(
      <ApexGiftScene giftId="panda" durationMs={4800} sizePx={320} accentHex="#fff" />,
    );
    const host = container.querySelector('[data-testid="trc-apex-scene"]')!;
    expect(host.childElementCount).toBe(1);
    expect(raf).toHaveBeenCalled();
    expect(pending.size).toBe(1);

    unmount();
    expect(caf).toHaveBeenCalled();
    expect(pending.size).toBe(0);
    expect(host.childElementCount).toBe(0);
  });

  it("renders one static pose without any animation loop when motion is reduced", () => {
    const { raf } = stubRaf();
    const { container } = render(
      <ApexGiftScene giftId="dolphin" durationMs={4800} sizePx={320} accentHex="#fff" reducedMotion />,
    );
    expect(container.querySelector('[data-testid="trc-apex-scene"]')!.childElementCount).toBe(1);
    expect(raf).not.toHaveBeenCalled();
  });

  it("renders nothing for an unknown gift id", () => {
    stubRaf();
    const { container } = render(<ApexGiftScene giftId="not-apex" durationMs={4800} sizePx={320} accentHex="#fff" />);
    expect(container.querySelector('[data-testid="trc-apex-scene"]')!.childElementCount).toBe(0);
  });
});
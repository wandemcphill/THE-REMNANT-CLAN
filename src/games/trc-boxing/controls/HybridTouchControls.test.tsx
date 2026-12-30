/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HybridTouchControls } from "./HybridTouchControls";

function renderControls(variant: "overlay" | "deck" = "overlay") {
  const handlers = {
    onAction: vi.fn(),
    onTechnique: vi.fn(),
    onGuardChange: vi.fn(),
    onBodyGuardChange: vi.fn(),
    onDefenseModeChange: vi.fn(),
    onTargetModeChange: vi.fn(),
  };
  render(
    <HybridTouchControls
      variant={variant}
      techniqueSlots={[
        { index: 0, label: "Counter Cross", category: "punch" },
        { index: 1, label: "Jab Cross Combo", category: "combo" },
        { index: 2, label: "Shoulder Roll", category: "defense" },
      ]}
      {...handlers}
    />,
  );
  return handlers;
}

describe("TRC Boxing tactical controls", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it("renders the mobile three-zone control overlay", () => {
    renderControls();
    expect(screen.getByTestId("boxing-hybrid-controls")).toBeVisible();
    expect(screen.getByTestId("boxing-target-face")).toBeVisible();
    expect(screen.getByTestId("boxing-special-power")).toBeVisible();
    expect(screen.getByTestId("boxing-attack-jab")).toBeVisible();
  });

  it("keeps the mobile control overlay above the fixed navigation dock safe area", () => {
    renderControls("overlay");
    const controls = screen.getByTestId("boxing-hybrid-controls");
    expect(controls.style.bottom).toContain("5rem");
    expect(controls.style.bottom).toContain("safe-area-inset-bottom");
  });

  it("allows Body Target and Weave to stay held while right-side punches fire", () => {
    const handlers = renderControls();
    const body = screen.getByTestId("boxing-target-body");
    const weave = screen.getByTestId("boxing-hold-weave");
    const hook = screen.getByTestId("boxing-attack-hook-right");

    fireEvent.pointerDown(body, { pointerId: 1, pointerType: "touch", button: 0 });
    fireEvent.pointerDown(weave, { pointerId: 2, pointerType: "touch", button: 0 });
    fireEvent.pointerDown(hook, { pointerId: 3, pointerType: "touch", button: 0 });

    expect(handlers.onTargetModeChange).toHaveBeenCalledWith("solar_plexus");
    expect(handlers.onDefenseModeChange).toHaveBeenCalledWith("bob_weave");
    expect(handlers.onAction).toHaveBeenCalledWith("hook_right");

    fireEvent.pointerUp(hook, { pointerId: 3 });
    fireEvent.pointerUp(body, { pointerId: 1 });
    fireEvent.pointerUp(weave, { pointerId: 2 });
    expect(handlers.onTargetModeChange).toHaveBeenLastCalledWith(null);
    expect(handlers.onDefenseModeChange).toHaveBeenLastCalledWith(null);
  });

  it("keeps face/body guards independent and allows both to be held together", () => {
    const handlers = renderControls();
    const faceGuard = screen.getByTestId("boxing-high-guard");
    const bodyGuard = screen.getByTestId("boxing-body-guard");

    fireEvent.pointerDown(faceGuard, { pointerId: 7, pointerType: "touch", button: 0 });
    fireEvent.pointerDown(bodyGuard, { pointerId: 8, pointerType: "touch", button: 0 });
    expect(handlers.onGuardChange).toHaveBeenLastCalledWith(true);
    expect(handlers.onBodyGuardChange).toHaveBeenLastCalledWith(true);

    fireEvent.pointerUp(faceGuard, { pointerId: 7 });
    fireEvent.pointerCancel(bodyGuard, { pointerId: 8 });
    expect(handlers.onGuardChange).toHaveBeenLastCalledWith(false);
    expect(handlers.onBodyGuardChange).toHaveBeenLastCalledWith(false);
  });

  it("ignores an unrelated pointer when ending a held defence action", () => {
    const handlers = renderControls();
    const slip = screen.getByTestId("boxing-hold-slip-left");

    fireEvent.pointerDown(slip, { pointerId: 9, pointerType: "touch", button: 0 });
    fireEvent.pointerCancel(slip, { pointerId: 10 });
    expect(handlers.onDefenseModeChange).toHaveBeenLastCalledWith("slip_left");

    fireEvent.pointerCancel(slip, { pointerId: 9 });
    expect(handlers.onDefenseModeChange).toHaveBeenLastCalledWith(null);
  });

  it("renders the desktop control deck with skills and special actions", () => {
    renderControls("deck");
    expect(screen.getByTestId("boxing-desktop-control-deck")).toBeVisible();
    expect(screen.getByTestId("boxing-special-technique-2")).toBeVisible();
    expect(screen.getByTestId("boxing-attack-technique-1")).toBeVisible();
  });

  it("does not duplicate pointer-fired actions on the following click event", () => {
    const handlers = renderControls();
    const jab = screen.getByTestId("boxing-attack-jab");

    fireEvent.pointerDown(jab, { pointerId: 12, pointerType: "touch", button: 0 });
    fireEvent.click(jab, { detail: 1 });
    expect(handlers.onAction).toHaveBeenCalledTimes(1);

    fireEvent.click(jab, { detail: 0 });
    expect(handlers.onAction).toHaveBeenCalledTimes(2);
  });
});

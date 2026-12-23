/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HybridTouchControls } from "./HybridTouchControls";

const callbacks = () => ({
  onMove: vi.fn(),
  onAction: vi.fn(),
  onGuardChange: vi.fn(),
  onBodyGuardChange: vi.fn(),
  onDodge: vi.fn(),
  onTechnique: vi.fn(),
  onToggleAssist: vi.fn(),
});

function renderControls(overrides: Partial<ReturnType<typeof callbacks>> = {}) {
  const handlers = { ...callbacks(), ...overrides };
  render(
    <HybridTouchControls
      movementAssist
      techniqueLabels={["Shoulder Roll", "Counter Cross"]}
      onMove={handlers.onMove}
      onAction={handlers.onAction}
      onGuardChange={handlers.onGuardChange}
      onBodyGuardChange={handlers.onBodyGuardChange}
      onDodge={handlers.onDodge}
      onTechnique={handlers.onTechnique}
      onToggleAssist={handlers.onToggleAssist}
    />,
  );
  return handlers;
}

describe("HybridTouchControls pointer handling", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === "(pointer: coarse)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the hybrid deck on coarse-pointer devices", () => {
    renderControls();
    expect(screen.getByTestId("boxing-hybrid-controls")).toBeVisible();
  });

  it("keeps movement, punch and both held guards independent across pointer IDs", () => {
    const handlers = renderControls();
    const stick = screen.getByTestId("boxing-movement-stick");
    const pad = screen.getByTestId("boxing-punch-gesture-pad");
    const headGuard = screen.getByTestId("boxing-gesture-head-guard");
    const bodyGuard = screen.getByTestId("boxing-gesture-body-guard");

    Object.defineProperty(stick, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        width: 88,
        height: 88,
        right: 88,
        bottom: 88,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    fireEvent.pointerDown(stick, { pointerId: 1, clientX: 44, clientY: 44 });
    fireEvent.pointerMove(stick, { pointerId: 1, clientX: 78, clientY: 44 });

    fireEvent.pointerDown(pad, { pointerId: 2, clientX: 150, clientY: 150 });
    fireEvent.pointerUp(pad, { pointerId: 2, clientX: 210, clientY: 150 });

    fireEvent.pointerDown(headGuard, { pointerId: 3 });
    fireEvent.pointerDown(bodyGuard, { pointerId: 4 });

    expect(handlers.onMove).toHaveBeenLastCalledWith(expect.any(Number), 0);
    expect(handlers.onAction).toHaveBeenCalledWith("hook_right");
    expect(handlers.onGuardChange).toHaveBeenCalledWith(true);
    expect(handlers.onBodyGuardChange).toHaveBeenCalledWith(true);

    fireEvent.pointerUp(headGuard, { pointerId: 3 });
    fireEvent.pointerCancel(bodyGuard, { pointerId: 4 });
    fireEvent.pointerUp(stick, { pointerId: 1 });

    expect(handlers.onGuardChange).toHaveBeenLastCalledWith(false);
    expect(handlers.onBodyGuardChange).toHaveBeenLastCalledWith(false);
    expect(handlers.onMove).toHaveBeenLastCalledWith(0, 0);
  });

  it("ignores an unrelated pointer when ending the movement gesture", () => {
    const handlers = renderControls();
    const stick = screen.getByTestId("boxing-movement-stick");

    fireEvent.pointerDown(stick, { pointerId: 7, clientX: 44, clientY: 44 });
    fireEvent.pointerCancel(stick, { pointerId: 8 });

    expect(handlers.onMove).not.toHaveBeenLastCalledWith(0, 0);

    fireEvent.pointerCancel(stick, { pointerId: 7 });
    expect(handlers.onMove).toHaveBeenLastCalledWith(0, 0);
  });

  it("does not turn a cancelled punch gesture into an attack", () => {
    const handlers = renderControls();
    const pad = screen.getByTestId("boxing-punch-gesture-pad");

    fireEvent.pointerDown(pad, { pointerId: 9, clientX: 150, clientY: 150 });
    fireEvent.pointerCancel(pad, { pointerId: 9 });

    expect(handlers.onAction).not.toHaveBeenCalled();
  });
});

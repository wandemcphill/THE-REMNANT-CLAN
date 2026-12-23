"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { mapPunchGesture, type PunchHand } from "./TouchGestureMapper";
import type { AttackActionKey } from "../combat/BoxingMatchEngine";

interface HybridTouchControlsProps {
  movementAssist: boolean;
  techniqueLabels: string[];
  onMove: (x: number, z: number) => void;
  onAction: (action: AttackActionKey) => void;
  onGuardChange: (held: boolean) => void;
  onBodyGuardChange: (held: boolean) => void;
  onDodge: () => void;
  onTechnique: (slot: number) => void;
  onToggleAssist: () => void;
}

interface ActivePointer {
  pointerId: number;
  startX: number;
  startY: number;
  startedAt: number;
  rect: DOMRect;
}

export function HybridTouchControls({
  movementAssist,
  techniqueLabels,
  onMove,
  onAction,
  onGuardChange,
  onBodyGuardChange,
  onDodge,
  onTechnique,
  onToggleAssist,
}: HybridTouchControlsProps) {
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const update = () => setIsTouchDevice(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const joystickPointer = useRef<ActivePointer | null>(null);
  const gesturePointer = useRef<ActivePointer | null>(null);
  const headGuardPointer = useRef<number | null>(null);
  const bodyGuardPointer = useRef<number | null>(null);
  const nextHand = useRef<PunchHand>("lead");
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const [techniqueIndex, setTechniqueIndex] = useState(0);

  const updateStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = joystickPointer.current;
    if (!active || active.pointerId !== event.pointerId) return;

    const radius = 38;
    const centerX = active.rect.left + active.rect.width / 2;
    const centerY = active.rect.top + active.rect.height / 2;
    const rawX = event.clientX - centerX;
    const rawY = event.clientY - centerY;
    const length = Math.hypot(rawX, rawY);
    const scale = length > radius ? radius / length : 1;
    const x = rawX * scale;
    const y = rawY * scale;
    const nx = x / radius;
    const ny = y / radius;
    const magnitude = Math.hypot(nx, ny);
    const deadZone = 0.12;
    const adjusted = magnitude <= deadZone ? 0 : (magnitude - deadZone) / (1 - deadZone);
    const normalizer = magnitude > 0 ? adjusted / magnitude : 0;

    setStickOffset({ x, y });
    onMove(nx * normalizer, ny * normalizer);
  };

  const beginStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (joystickPointer.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    joystickPointer.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startedAt: event.timeStamp,
      rect: event.currentTarget.getBoundingClientRect(),
    };
    updateStick(event);
  };

  const endStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (joystickPointer.current?.pointerId !== event.pointerId) return;
    joystickPointer.current = null;
    setStickOffset({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const beginGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (gesturePointer.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesturePointer.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startedAt: event.timeStamp,
      rect: event.currentTarget.getBoundingClientRect(),
    };
  };

  const endGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesturePointer.current;
    if (!active || active.pointerId !== event.pointerId) return;
    gesturePointer.current = null;

    const result = mapPunchGesture(
      {
        dx: event.clientX - active.startX,
        dy: event.clientY - active.startY,
        durationMs: Math.max(0, event.timeStamp - active.startedAt),
      },
      nextHand.current,
    );
    if (!result) return;
    nextHand.current = result.nextHand;
    onAction(result.action);
  };

  const captureButton = (
    event: ReactPointerEvent<HTMLButtonElement>,
    held: (value: boolean) => void,
    activePointer: { current: number | null },
  ) => {
    if (activePointer.current !== null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointer.current = event.pointerId;
    held(true);
  };

  const releaseButton = (
    event: ReactPointerEvent<HTMLButtonElement>,
    held: (value: boolean) => void,
    activePointer: { current: number | null },
  ) => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    held(false);
  };

  const cancelGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (gesturePointer.current?.pointerId === event.pointerId) {
      gesturePointer.current = null;
    }
  };

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-2 z-10 flex items-end justify-between gap-2 px-2 ${isTouchDevice ? "flex" : "hidden"}`}
      data-testid="boxing-hybrid-controls"
      style={{ touchAction: "none", userSelect: "none" }}
    >
      <div
        className="pointer-events-auto relative h-[88px] w-[88px] shrink-0 rounded-full border border-white/25 bg-slate-950/55 shadow-xl backdrop-blur-sm"
        aria-label="Movement joystick"
        data-testid="boxing-movement-stick"
        onPointerDown={beginStick}
        onPointerMove={updateStick}
        onPointerUp={endStick}
        onPointerCancel={endStick}
        onLostPointerCapture={endStick}
        style={{ touchAction: "none" }}
      >
        <div className="absolute inset-2 rounded-full border border-white/10" />
        <div
          className="absolute left-1/2 top-1/2 h-10 w-10 rounded-full border border-amber-300/70 bg-amber-500/80 shadow-lg"
          style={{
            transform: `translate(-50%, -50%) translate(${stickOffset.x}px, ${stickOffset.y}px)`,
          }}
        />
        <span className="absolute bottom-1 left-0 right-0 text-center text-[8px] font-black tracking-wider text-white/70">MOVE</span>
      </div>

      <div className="pointer-events-auto flex min-w-0 flex-1 flex-col items-center gap-1">
        <div className="flex gap-1">
          <button
            type="button"
            aria-label="Hold head guard"
            data-testid="boxing-gesture-head-guard"
            onPointerDown={(event) => captureButton(event, onGuardChange, headGuardPointer)}
            onPointerUp={(event) => releaseButton(event, onGuardChange, headGuardPointer)}
            onPointerCancel={(event) => releaseButton(event, onGuardChange, headGuardPointer)}
            onLostPointerCapture={(event) => releaseButton(event, onGuardChange, headGuardPointer)}
            className="min-h-9 min-w-[45px] rounded-lg border border-sky-300/50 bg-sky-950/80 px-1.5 text-[8px] font-black text-sky-100 shadow-lg active:bg-sky-500 active:text-slate-950"
            style={{ touchAction: "none" }}
          >
            GUARD
          </button>
          <button
            type="button"
            aria-label="Hold body guard"
            data-testid="boxing-gesture-body-guard"
            onPointerDown={(event) => captureButton(event, onBodyGuardChange, bodyGuardPointer)}
            onPointerUp={(event) => releaseButton(event, onBodyGuardChange, bodyGuardPointer)}
            onPointerCancel={(event) => releaseButton(event, onBodyGuardChange, bodyGuardPointer)}
            onLostPointerCapture={(event) => releaseButton(event, onBodyGuardChange, bodyGuardPointer)}
            className="min-h-9 min-w-[45px] rounded-lg border border-sky-300/40 bg-sky-950/75 px-1.5 text-[8px] font-black text-sky-100 shadow-lg active:bg-sky-500 active:text-slate-950"
            style={{ touchAction: "none" }}
          >
            BODY
          </button>
        </div>
        <div className="flex max-w-[130px] flex-wrap justify-center gap-1">
          <button
            type="button"
            onClick={onDodge}
            data-testid="boxing-gesture-dodge"
            className="min-h-8 min-w-[40px] rounded-lg border border-slate-300/20 bg-slate-950/75 px-1.5 text-[8px] font-black text-white shadow-lg active:bg-slate-700"
          >
            SLIP
          </button>
          {techniqueLabels.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onTechnique(techniqueIndex);
                setTechniqueIndex((current) => (current + 1) % techniqueLabels.length);
              }}
              data-testid="boxing-gesture-technique"
              aria-label={`Use ${techniqueLabels[techniqueIndex] ?? "equipped technique"}`}
              className="min-h-8 min-w-[40px] max-w-[66px] truncate rounded-lg border border-amber-300/40 bg-amber-950/85 px-1.5 text-[8px] font-black text-amber-200 shadow-lg active:bg-amber-600 active:text-slate-950"
            >
              SKILL {techniqueIndex + 1}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAssist}
            aria-pressed={movementAssist}
            data-testid="boxing-gesture-assist"
            className={`min-h-8 min-w-[40px] rounded-lg border px-1.5 text-[8px] font-black shadow-lg ${movementAssist ? "border-emerald-300/50 bg-emerald-950/85 text-emerald-200" : "border-slate-300/20 bg-slate-950/75 text-slate-300"}`}
          >
            AUTO {movementAssist ? "ON" : "OFF"}
          </button>
        </div>
      </div>

      <div
        className="pointer-events-auto flex h-[88px] w-[96px] shrink-0 flex-col items-center justify-center rounded-2xl border border-rose-300/40 bg-rose-950/70 shadow-xl backdrop-blur-sm"
        aria-label="Punch gesture pad"
        data-testid="boxing-punch-gesture-pad"
        onPointerDown={beginGesture}
        onPointerUp={endGesture}
        onPointerCancel={cancelGesture}
        onLostPointerCapture={cancelGesture}
        onContextMenu={(event) => event.preventDefault()}
        style={{ touchAction: "none" }}
      >
        <span className="text-[9px] font-black tracking-wider text-white">PUNCH</span>
        <span className="mt-1 text-center text-[8px] font-semibold leading-3 text-rose-100/80">Tap: jab / cross</span>
        <span className="text-center text-[8px] font-semibold leading-3 text-rose-100/80">Swipe: hooks / uppercuts</span>
        <span className="text-center text-[8px] font-semibold leading-3 text-rose-100/80">Down: body · Hold: power</span>
      </div>
    </div>
  );
}

"use client";

import { useRef } from "react";
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { AttackActionKey } from "../combat/BoxingMatchEngine";
import type { CpuDefenseAction } from "../combat/CpuBoxingTactics";
import type { UpperBodyZone } from "../combat/TargetingAssist";

export interface BoxingTechniqueSlot {
  index: number;
  label: string;
  category: string;
}

interface HybridTouchControlsProps {
  variant: "overlay" | "deck";
  techniqueSlots: BoxingTechniqueSlot[];
  onAction: (action: AttackActionKey) => void;
  onTechnique: (slot: number) => void;
  onGuardChange: (held: boolean) => void;
  onBodyGuardChange: (held: boolean) => void;
  onDefenseModeChange: (mode: CpuDefenseAction | null) => void;
  onTargetModeChange: (zone: UpperBodyZone | null) => void;
}

export function HybridTouchControls({
  variant,
  techniqueSlots,
  onAction,
  onTechnique,
  onGuardChange,
  onBodyGuardChange,
  onDefenseModeChange,
  onTargetModeChange,
}: HybridTouchControlsProps) {
  const activePointers = useRef(new Map<number, () => void>());
  const attackSlots = techniqueSlots.filter((slot) => slot.category === "punch" || slot.category === "combo");
  const specialSlots = techniqueSlots.filter((slot) => slot.category !== "punch" && slot.category !== "combo");

  const beginHold = (
    event: ReactPointerEvent<HTMLButtonElement>,
    start: () => void,
    stop: () => void,
  ) => {
    if (activePointers.current.has(event.pointerId)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointers.current.set(event.pointerId, stop);
    start();
  };

  const endHold = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const stop = activePointers.current.get(event.pointerId);
    if (!stop) return;
    activePointers.current.delete(event.pointerId);
    stop();
  };

  const bindHold = (start: () => void, stop: () => void) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => beginHold(event, start, stop),
    onPointerUp: endHold,
    onPointerCancel: endHold,
    onLostPointerCapture: endHold,
  });

  const attackPress = (action: AttackActionKey) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button === 0 || event.pointerType !== "mouse") {
        event.preventDefault();
        onAction(action);
      }
    },
    onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (event.detail === 0) onAction(action);
    },
  });

  const techniquePress = (slot: number) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button === 0 || event.pointerType !== "mouse") {
        event.preventDefault();
        onTechnique(slot);
      }
    },
    onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (event.detail === 0) onTechnique(slot);
    },
  });

  const overlay = variant === "overlay";
  const panelClass = overlay
    ? "pointer-events-auto min-w-0 rounded-xl border border-white/15 bg-slate-950/85 p-1 shadow-xl backdrop-blur-md"
    : "min-w-0 rounded-xl border border-slate-700 bg-slate-950/95 p-2 shadow-xl";
  const smallButton = "min-h-8 min-w-0 rounded-lg border px-1 py-1 text-[8px] font-black leading-tight shadow active:scale-95";
  const targetHeld = (zone: UpperBodyZone) => bindHold(
    () => onTargetModeChange(zone),
    () => onTargetModeChange(null),
  );
  const defenseHeld = (mode: CpuDefenseAction) => bindHold(
    () => onDefenseModeChange(mode),
    () => onDefenseModeChange(null),
  );

  return (
    <div
      className={overlay
        ? "pointer-events-none absolute inset-x-0 bottom-20 z-20 flex items-end justify-between gap-1 px-1"
        : "grid grid-cols-[minmax(0,1.1fr)_minmax(64px,0.65fr)_minmax(0,1.45fr)] gap-2 border-t border-slate-800 bg-slate-900/95 p-2"}
      data-testid={overlay ? "boxing-hybrid-controls" : "boxing-desktop-control-deck"}
      style={overlay
        ? {
            touchAction: "none",
            userSelect: "none",
            // The global seven-item mobile dock is fixed above the viewport
            // bottom. Keep every boxing action above it, including on devices
            // with a display cutout or home-indicator safe area.
            bottom: "calc(clamp(5rem, 10vh, 5.75rem) + env(safe-area-inset-bottom))",
          }
        : undefined}
    >
      <section className={`${panelClass} ${overlay ? "w-[112px] shrink-0" : ""}`} aria-label="Defence and punch targeting">
        <div className="mb-1 text-center text-[8px] font-black uppercase tracking-wider text-sky-200">Defend / Aim</div>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" {...targetHeld("face_left")} data-testid="boxing-target-face" className={`${smallButton} border-amber-300/40 bg-amber-950/70 text-amber-100`}>FACE</button>
          <button type="button" {...targetHeld("solar_plexus")} data-testid="boxing-target-body" className={`${smallButton} border-orange-300/40 bg-orange-950/70 text-orange-100`}>BODY</button>
          <button type="button" {...bindHold(() => onGuardChange(true), () => onGuardChange(false))} data-testid="boxing-high-guard" className={`${smallButton} border-sky-300/40 bg-sky-950/80 text-sky-100`}>HIGH GUARD</button>
          <button type="button" {...bindHold(() => onBodyGuardChange(true), () => onBodyGuardChange(false))} data-testid="boxing-body-guard" className={`${smallButton} border-sky-300/40 bg-sky-950/80 text-sky-100`}>BODY GUARD</button>
          <button type="button" {...defenseHeld("bob_weave")} data-testid="boxing-hold-weave" className={`${smallButton} border-emerald-300/40 bg-emerald-950/80 text-emerald-100`}>WEAVE</button>
          <button type="button" {...defenseHeld("lean_back")} data-testid="boxing-hold-lean" className={`${smallButton} border-emerald-300/40 bg-emerald-950/80 text-emerald-100`}>LEAN</button>
          <button type="button" {...defenseHeld("slip_left")} data-testid="boxing-hold-slip-left" className={`${smallButton} border-emerald-300/30 bg-slate-900 text-emerald-100`}>SLIP L</button>
          <button type="button" {...defenseHeld("slip_right")} data-testid="boxing-hold-slip-right" className={`${smallButton} border-emerald-300/30 bg-slate-900 text-emerald-100`}>SLIP R</button>
        </div>
      </section>

      <section className={`${panelClass} flex min-w-[62px] flex-col items-stretch justify-center gap-1 `} aria-label="Special boxing controls">
        <div className="text-center text-[8px] font-black uppercase tracking-wider text-amber-200">Special</div>
        <button type="button" {...attackPress("power_punch")} data-testid="boxing-special-power" className="min-h-10 rounded-lg border border-amber-300/50 bg-gradient-to-b from-amber-500 to-orange-700 px-1 text-[8px] font-black text-slate-950 shadow active:scale-95">POWER</button>
        {specialSlots.slice(0, 3).map((slot) => (
          <button key={slot.index} type="button" {...techniquePress(slot.index)} data-testid={`boxing-special-technique-${slot.index}`} title={slot.label} className="min-h-8 truncate rounded-lg border border-violet-300/35 bg-violet-950/80 px-1 text-[7px] font-black text-violet-100 active:scale-95">
            {slot.label}
          </button>
        ))}
      </section>

      <section className={`${panelClass} ${overlay ? "w-[min(43vw,166px)] shrink-0" : ""}`} aria-label="Punch and combination actions">
        <div className="mb-1 text-center text-[8px] font-black uppercase tracking-wider text-rose-200">Punch / Combo</div>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" {...attackPress("jab")} data-testid="boxing-attack-jab" className={`${smallButton} border-rose-300/40 bg-rose-950/80 text-rose-50`}>JAB</button>
          <button type="button" {...attackPress("cross")} data-testid="boxing-attack-cross" className={`${smallButton} border-orange-300/40 bg-orange-950/80 text-orange-50`}>STRAIGHT</button>
          <button type="button" {...attackPress("hook_left")} data-testid="boxing-attack-hook-left" className={`${smallButton} border-rose-300/40 bg-rose-950/80 text-rose-50`}>LEFT HOOK</button>
          <button type="button" {...attackPress("hook_right")} data-testid="boxing-attack-hook-right" className={`${smallButton} border-orange-300/40 bg-orange-950/80 text-orange-50`}>RIGHT HOOK</button>
          <button type="button" {...attackPress("uppercut_left")} data-testid="boxing-attack-upper-left" className={`${smallButton} border-rose-300/35 bg-rose-950/60 text-rose-50`}>LEFT UPPER</button>
          <button type="button" {...attackPress("uppercut_right")} data-testid="boxing-attack-upper-right" className={`${smallButton} border-orange-300/35 bg-orange-950/60 text-orange-50`}>RIGHT UPPER</button>
          <button type="button" {...attackPress("body_hook_left")} data-testid="boxing-attack-body-left" className={`${smallButton} border-rose-300/35 bg-rose-950/60 text-rose-50`}>BODY LEFT</button>
          <button type="button" {...attackPress("body_hook_right")} data-testid="boxing-attack-body-right" className={`${smallButton} border-orange-300/35 bg-orange-950/60 text-orange-50`}>BODY RIGHT</button>
        </div>
        {attackSlots.length > 0 && (
          <div className="mt-1 grid grid-cols-2 gap-1">
            {attackSlots.slice(0, 4).map((slot) => (
              <button key={slot.index} type="button" {...techniquePress(slot.index)} data-testid={`boxing-attack-technique-${slot.index}`} title={slot.label} className="min-h-8 min-w-0 truncate rounded-lg border border-amber-300/35 bg-amber-950/65 px-1 text-[7px] font-black text-amber-100 active:scale-95">
                {slot.category === "combo" ? "COMBO · " : "SKILL · "}{slot.label}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

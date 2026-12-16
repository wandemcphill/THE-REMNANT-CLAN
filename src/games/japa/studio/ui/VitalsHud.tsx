import React from 'react';
import {
  Droplets,
  Dumbbell,
  HeartPulse,
  Moon,
  Sparkles,
  Utensils,
  Zap,
} from 'lucide-react';
import {
  Phase2HudVitalsSlice,
  VITAL_THRESHOLDS,
  VitalKey,
} from '@/lib/japa/phase2';

interface VitalsHudProps {
  vitalsSlice: Phase2HudVitalsSlice;
}

const VITAL_META: ReadonlyArray<{
  key: VitalKey;
  label: string;
  barColor: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { key: 'hunger', label: 'Hunger', barColor: '#d99b43', Icon: Utensils },
  { key: 'hydration', label: 'Hydration', barColor: '#69a7cf', Icon: Droplets },
  { key: 'sleep', label: 'Sleep', barColor: '#9890c7', Icon: Moon },
  { key: 'energy', label: 'Energy', barColor: '#e0b354', Icon: Zap },
  { key: 'hygiene', label: 'Hygiene', barColor: '#76b5a5', Icon: Sparkles },
  { key: 'fitness', label: 'Fitness', barColor: '#73b07c', Icon: Dumbbell },
  { key: 'health', label: 'Health', barColor: '#6db589', Icon: HeartPulse },
];

export const VitalsHud: React.FC<VitalsHudProps> = ({ vitalsSlice }) => {
  const {
    vitals,
    fitnessProgress,
    locomotionWalkMul,
    sprintAllowed,
    postureState,
    locomotionReason,
    activeEffects,
  } = vitalsSlice;

  const hasLocomotionNote =
    !sprintAllowed || Math.abs(locomotionWalkMul - 1) > 0.01;

  return (
    <section
      aria-label="Character vitals"
      data-testid="japa-vitals-hud"
      className="w-[232px] px-3 py-2.5 rounded-md border border-white/12 pointer-events-auto"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
    >
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-[10px] uppercase tracking-[0.14em] text-[#a7a194] font-semibold">
          Daily Vitals
        </span>
        <span className="text-[10px] text-[#8d887d] font-mono-num">
          Cond. {Math.round(fitnessProgress)}%
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        {VITAL_META.map(({ key, label, barColor, Icon }) => {
          const val = Math.round(vitals[key]);
          const isCritical = val <= VITAL_THRESHOLDS.critical;
          const isLow = !isCritical && val <= VITAL_THRESHOLDS.low;
          const fillColor = isCritical
            ? '#c95b4b'
            : isLow
              ? '#d99b43'
              : barColor;

          return (
            <div key={key} className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[11px] leading-none">
                <span className="flex items-center gap-1.5 text-[#dcd6c9]">
                  <Icon className="w-3 h-3 text-[#a8a296] shrink-0" />
                  <span>{label}</span>
                  {isCritical && (
                    <span className="text-[10px] font-semibold text-[#e27c6c]">
                      Critical
                    </span>
                  )}
                  {isLow && (
                    <span className="text-[10px] font-semibold text-[#e6ae59]">
                      Low
                    </span>
                  )}
                </span>
                <span className="font-mono-num text-[11px] text-[#f2eee5]">
                  {val}
                </span>
              </div>
              <div className="w-full h-1 rounded-[2px] bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-[width] duration-300"
                  style={{
                    width: `${Math.max(0, Math.min(100, val))}%`,
                    backgroundColor: fillColor,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {hasLocomotionNote && (
        <div className="mt-2 pt-2 border-t border-white/10 text-[11px] leading-snug text-[#e8b463]">
          <div className="font-medium">
            {postureState === 'exhausted'
              ? `Exhausted · ${Math.round(locomotionWalkMul * 100)}% stride · Sprint off`
              : postureState === 'fatigued'
                ? `Fatigued · ${Math.round(locomotionWalkMul * 100)}% stride · Sprint off`
                : `Conditioned · +${Math.round((locomotionWalkMul - 1) * 100)}% stride`}
          </div>
          {locomotionReason && (
            <div className="text-[10px] text-[#c7c1b4] mt-0.5">
              {locomotionReason}
            </div>
          )}
        </div>
      )}

      {activeEffects.length > 0 && (
        <div className="mt-2 pt-1.5 border-t border-white/10 text-[10px] text-[#b9b4a8] truncate">
          {activeEffects.map((e) => e.label).join(' · ')}
        </div>
      )}
    </section>
  );
};

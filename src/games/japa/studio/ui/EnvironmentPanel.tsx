import React from 'react';
import {
  CloudFog,
  CloudRain,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react';
import { EnvironmentPresetId, WeatherMode } from '../contracts/types';
import { computeTimeOfDayState, ENVIRONMENT_PRESETS } from '../sim/interactionSystem';

interface EnvironmentPanelProps {
  timeOfDay: number;
  weather: WeatherMode;
  fogEnabled: boolean;
  isIndoors: boolean;
  onSelectPreset: (presetId: EnvironmentPresetId) => void;
  onSetTimeOfDay: (hours: number) => void;
  onToggleRain: () => void;
  onToggleFog: () => void;
  onClose: () => void;
}

function isPresetActive(timeOfDay: number, presetTime: number): boolean {
  const diff = Math.abs(timeOfDay - presetTime);
  const wrapDiff = Math.min(diff, 24 - diff);
  return wrapDiff < 0.75;
}

export const EnvironmentPanel: React.FC<EnvironmentPanelProps> = ({
  timeOfDay,
  weather,
  fogEnabled,
  isIndoors,
  onSelectPreset,
  onSetTimeOfDay,
  onToggleRain,
  onToggleFog,
  onClose,
}) => {
  const tod = computeTimeOfDayState(timeOfDay);
  const rainOn = weather === 'rain';
  const streetLightsLit = tod.nightLightIntensity > 0.35;

  const presetIcons: Record<EnvironmentPresetId, React.ReactNode> = {
    dawn: <Sunrise className="w-3.5 h-3.5 shrink-0" />,
    midday: <Sun className="w-3.5 h-3.5 shrink-0" />,
    golden_hour: <Sunset className="w-3.5 h-3.5 shrink-0" />,
    midnight: <Moon className="w-3.5 h-3.5 shrink-0" />,
  };

  return (
    <section
      aria-label="Environmental Controls"
      className="pointer-events-auto w-full max-w-[540px] rounded-md border border-white/15 p-3.5 text-[#f3f0e8]"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.94)' }}
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-3 pb-2.5 mb-3 border-b border-white/10">
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-display text-sm font-semibold tracking-tight text-[#f6f3ec]">
            Environmental Controls
          </h2>
          <span className="text-xs font-mono-num text-[#b5b0a4]">
            {tod.formattedClock} · {streetLightsLit ? 'Streetlamps On' : 'Daylight'}
          </span>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close environmental controls"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="w-7 h-7 rounded border border-white/12 flex items-center justify-center text-[#bdb8ac] hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {isIndoors && (
        <p className="text-xs text-[#d99b43] mb-2.5">
          Outdoor atmosphere changes apply immediately when you step back onto the street.
        </p>
      )}

      {/* Weather & Atmosphere Toggles (Rain + Fog) */}
      <div className="grid grid-cols-2 gap-2 mb-3">
        <button
          type="button"
          tabIndex={-1}
          aria-pressed={rainOn}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleRain();
          }}
          className={`px-3 py-2 rounded border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
            rainOn
              ? 'border-[#5a94c7] bg-[#1a2c3d] text-white'
              : 'border-white/12 bg-[#171c26] text-[#cfc9bc] hover:border-white/30 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2 text-xs font-medium whitespace-nowrap">
            <CloudRain className="w-4 h-4 shrink-0 text-[#7eb8ea]" />
            <span>Rain</span>
          </span>
          <span className="text-[11px] font-mono-num">
            {rainOn ? 'On' : 'Off'}
          </span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-pressed={fogEnabled}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleFog();
          }}
          className={`px-3 py-2 rounded border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
            fogEnabled
              ? 'border-[#8ea3b8] bg-[#212936] text-white'
              : 'border-white/12 bg-[#171c26] text-[#cfc9bc] hover:border-white/30 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2 text-xs font-medium whitespace-nowrap">
            <CloudFog className="w-4 h-4 shrink-0 text-[#b7c7d6]" />
            <span>Dense Fog</span>
          </span>
          <span className="text-[11px] font-mono-num">
            {fogEnabled ? 'On' : 'Off'}
          </span>
        </button>
      </div>

      {/* Lighting Presets (Dawn, Midday, Golden Hour Sunset, Midnight Streetlights) */}
      <div className="mb-3">
        <div className="text-[11px] text-[#a5a094] mb-1.5">Lighting Presets</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {ENVIRONMENT_PRESETS.map((preset) => {
            const active = isPresetActive(timeOfDay, preset.timeOfDay);
            return (
              <button
                key={preset.id}
                type="button"
                tabIndex={-1}
                aria-pressed={active}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectPreset(preset.id);
                }}
                className={`px-2.5 py-2 rounded border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#d99b43] bg-[#d99b43] text-[#111317] font-semibold'
                    : 'border-white/12 bg-[#171c26] text-[#d4cfc3] hover:border-white/30 hover:text-white'
                }`}
              >
                {presetIcons[preset.id]}
                <span>{preset.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Continuous Local Time Slider */}
      <div className="flex items-center gap-3">
        <label htmlFor="japa-time-slider" className="text-xs text-[#b5b0a4] whitespace-nowrap">
          Local Time
        </label>
        <input
          id="japa-time-slider"
          type="range"
          min={0}
          max={23.75}
          step={0.25}
          value={Number(timeOfDay.toFixed(2))}
          onChange={(e) => onSetTimeOfDay(parseFloat(e.target.value))}
          className="flex-1 accent-[#d99b43] cursor-pointer h-1.5"
        />
        <span className="text-xs font-mono-num text-[#f3f0e8] w-11 text-right">
          {tod.formattedClock}
        </span>
      </div>
    </section>
  );
};

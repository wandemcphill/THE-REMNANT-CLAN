import React from 'react';
import {
  Clock,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  FastForward,
  Globe,
  Moon,
  Pause,
  Play,
  Sun,
  Sunrise,
  Sunset,
  Waves,
  X,
} from 'lucide-react';
import {
  DayNightCycleMode,
  DayPhaseLabel,
  EnvironmentPresetId,
  WeatherCondition,
  WeatherMode,
} from '../contracts/types';
import { computeTimeOfDayState, ENVIRONMENT_PRESETS } from '../sim/interactionSystem';

interface EnvironmentPanelProps {
  timeOfDay: number;
  dayPhaseLabel: DayPhaseLabel;
  dayNightCycleMode: DayNightCycleMode;
  dynamicWeatherEnabled: boolean;
  weather: WeatherMode;
  fogEnabled: boolean;
  heatHazeEnabled: boolean;
  weatherCondition: WeatherCondition;
  weatherConditionLabel: string;
  isIndoors: boolean;
  onSelectPreset: (presetId: EnvironmentPresetId) => void;
  onSetTimeOfDay: (hours: number) => void;
  onSetCycleMode: (mode: DayNightCycleMode) => void;
  onToggleDynamicWeather: () => void;
  onToggleRain: () => void;
  onToggleFog: () => void;
  onToggleHeatHaze: () => void;
  onSelectWeatherCondition: (condition: WeatherCondition) => void;
  onClose: () => void;
}

function isPresetActive(timeOfDay: number, presetTime: number): boolean {
  const diff = Math.abs(timeOfDay - presetTime);
  const wrapDiff = Math.min(diff, 24 - diff);
  return wrapDiff < 0.75;
}

const CYCLE_MODES: readonly {
  id: DayNightCycleMode;
  label: string;
  testId: string;
  icon: React.ReactNode;
}[] = [
  { id: 'live_cycle', label: 'Live', testId: 'cycle-mode-live', icon: <Play className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'fast_cycle', label: 'Fast', testId: 'cycle-mode-fast', icon: <FastForward className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'real_world_clock', label: 'Real Clock', testId: 'cycle-mode-real', icon: <Globe className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'paused', label: 'Hold', testId: 'cycle-mode-paused', icon: <Pause className="w-3.5 h-3.5 shrink-0" /> },
];

const REGIONAL_WEATHER_PRESETS: readonly {
  id: WeatherCondition;
  label: string;
  testId: string;
  icon: React.ReactNode;
  activeClass: string;
}[] = [
  {
    id: 'clear',
    label: 'Clear',
    testId: 'env-weather-clear',
    icon: <Sun className="w-3.5 h-3.5 shrink-0 text-[#f3c777]" />,
    activeClass: 'border-[#d99b43] bg-[#2a2216] text-white font-semibold',
  },
  {
    id: 'tropical_rainstorm',
    label: 'Lagos Storm',
    testId: 'env-weather-tropical_rainstorm',
    icon: <CloudLightning className="w-3.5 h-3.5 shrink-0 text-[#86c2f7]" />,
    activeClass: 'border-[#5a94c7] bg-[#1a2c3d] text-white font-semibold',
  },
  {
    id: 'london_fog',
    label: 'London Fog',
    testId: 'env-weather-london_fog',
    icon: <CloudFog className="w-3.5 h-3.5 shrink-0 text-[#c4d3e0]" />,
    activeClass: 'border-[#8ea3b8] bg-[#212936] text-white font-semibold',
  },
  {
    id: 'atlanta_heat_haze',
    label: 'Atlanta Haze',
    testId: 'env-weather-atlanta_heat_haze',
    icon: <Waves className="w-3.5 h-3.5 shrink-0 text-[#f5a957]" />,
    activeClass: 'border-[#e09446] bg-[#332214] text-white font-semibold',
  },
];

export const EnvironmentPanel: React.FC<EnvironmentPanelProps> = ({
  timeOfDay,
  dayPhaseLabel,
  dayNightCycleMode,
  dynamicWeatherEnabled,
  weather,
  fogEnabled,
  heatHazeEnabled,
  weatherCondition,
  weatherConditionLabel,
  isIndoors,
  onSelectPreset,
  onSetTimeOfDay,
  onSetCycleMode,
  onToggleDynamicWeather,
  onToggleRain,
  onToggleFog,
  onToggleHeatHaze,
  onSelectWeatherCondition,
  onClose,
}) => {
  const tod = computeTimeOfDayState(timeOfDay);
  const rainOn = weather === 'rain';
  const streetLightsLit = tod.nightLightIntensity > 0.35 || fogEnabled || rainOn;

  const presetIcons: Record<EnvironmentPresetId, React.ReactNode> = {
    dawn: <Sunrise className="w-3.5 h-3.5 shrink-0" />,
    midday: <Sun className="w-3.5 h-3.5 shrink-0" />,
    golden_hour: <Sunset className="w-3.5 h-3.5 shrink-0" />,
    midnight: <Moon className="w-3.5 h-3.5 shrink-0" />,
  };

  return (
    <section
      aria-label="Environmental Controls"
      data-testid="environment-panel"
      className="pointer-events-auto w-full max-w-[560px] rounded-md border border-white/15 p-3.5 text-[#f3f0e8]"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.94)' }}
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-3 pb-2.5 mb-3 border-b border-white/10">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h2 className="font-display text-sm font-semibold tracking-tight text-[#f6f3ec]">
            Environmental Controls
          </h2>
          <span className="text-xs font-mono-num text-[#b5b0a4]">
            {tod.formattedClock} · {dayPhaseLabel} · {weatherConditionLabel}
            {streetLightsLit ? ' · Lamps On' : ''}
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
          className="w-7 h-7 rounded border border-white/12 flex items-center justify-center text-[#bdb8ac] hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {isIndoors && (
        <p className="text-xs text-[#d99b43] mb-2.5">
          Outdoor atmosphere changes apply immediately when you step back onto the street.
        </p>
      )}

      {/* Regional Weather Presets (Clear, Lagos Storm, London Fog, Atlanta Haze) */}
      <div className="mb-3">
        <div className="text-[11px] text-[#a5a094] mb-1.5">Regional Weather Conditions</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {REGIONAL_WEATHER_PRESETS.map((item) => {
            const active = weatherCondition === item.id;
            return (
              <button
                key={item.id}
                type="button"
                tabIndex={-1}
                data-testid={item.testId}
                aria-pressed={active}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectWeatherCondition(item.id);
                }}
                className={`px-2.5 py-2 rounded border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? item.activeClass
                    : 'border-white/12 bg-[#171c26] text-[#d4cfc3] hover:border-white/30 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Weather & Atmosphere Layer Toggles (Rain + Fog + Heat Haze + Auto Weather) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-3">
        <button
          type="button"
          tabIndex={-1}
          data-testid="env-rain-btn"
          aria-pressed={rainOn}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleRain();
          }}
          className={`px-2.5 py-2 rounded border text-left transition-colors flex items-center justify-between gap-1.5 cursor-pointer ${
            rainOn
              ? 'border-[#5a94c7] bg-[#1a2c3d] text-white'
              : 'border-white/12 bg-[#171c26] text-[#cfc9bc] hover:border-white/30 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
            <CloudRain className="w-3.5 h-3.5 shrink-0 text-[#7eb8ea]" />
            <span>Rain</span>
          </span>
          <span className="text-[11px] font-mono-num">{rainOn ? 'On' : 'Off'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          data-testid="env-fog-btn"
          aria-pressed={fogEnabled}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleFog();
          }}
          className={`px-2.5 py-2 rounded border text-left transition-colors flex items-center justify-between gap-1.5 cursor-pointer ${
            fogEnabled
              ? 'border-[#8ea3b8] bg-[#212936] text-white'
              : 'border-white/12 bg-[#171c26] text-[#cfc9bc] hover:border-white/30 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
            <CloudFog className="w-3.5 h-3.5 shrink-0 text-[#b7c7d6]" />
            <span>Fog</span>
          </span>
          <span className="text-[11px] font-mono-num">{fogEnabled ? 'On' : 'Off'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          data-testid="env-haze-btn"
          aria-pressed={heatHazeEnabled}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleHeatHaze();
          }}
          className={`px-2.5 py-2 rounded border text-left transition-colors flex items-center justify-between gap-1.5 cursor-pointer ${
            heatHazeEnabled
              ? 'border-[#e09446] bg-[#332214] text-white'
              : 'border-white/12 bg-[#171c26] text-[#cfc9bc] hover:border-white/30 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
            <Waves className="w-3.5 h-3.5 shrink-0 text-[#f5a957]" />
            <span>Haze</span>
          </span>
          <span className="text-[11px] font-mono-num">{heatHazeEnabled ? 'On' : 'Off'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          data-testid="env-auto-weather-btn"
          aria-pressed={dynamicWeatherEnabled}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleDynamicWeather();
          }}
          className={`px-2.5 py-2 rounded border text-left transition-colors flex items-center justify-between gap-1.5 cursor-pointer ${
            dynamicWeatherEnabled
              ? 'border-[#d99b43]/70 bg-[#262016] text-white'
              : 'border-white/12 bg-[#171c26] text-[#cfc9bc] hover:border-white/30 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
            <CloudSun className="w-3.5 h-3.5 shrink-0 text-[#e2a957]" />
            <span>Auto</span>
          </span>
          <span className="text-[11px] font-mono-num">
            {dynamicWeatherEnabled ? 'On' : 'Off'}
          </span>
        </button>
      </div>

      {/* Real-Time Day/Night Cycle Speed & Clock Mode */}
      <div className="mb-3">
        <div className="flex items-center gap-1.5 text-[11px] text-[#a5a094] mb-1.5">
          <Clock className="w-3 h-3 text-[#d99b43]" />
          <span>Day/Night Cycle</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {CYCLE_MODES.map((mode) => {
            const active = dayNightCycleMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                tabIndex={-1}
                data-testid={mode.testId}
                aria-pressed={active}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetCycleMode(mode.id);
                }}
                className={`px-2.5 py-1.5 rounded border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#d99b43] bg-[#d99b43] text-[#111317] font-semibold'
                    : 'border-white/12 bg-[#171c26] text-[#d4cfc3] hover:border-white/30 hover:text-white'
                }`}
              >
                {mode.icon}
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lighting Presets (Dawn, Midday, Sunset, Midnight) */}
      <div className="mb-3">
        <div className="text-[11px] text-[#a5a094] mb-1.5">Lighting Presets</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {ENVIRONMENT_PRESETS.map((preset) => {
            const active = isPresetActive(timeOfDay, preset.timeOfDay);
            const label = preset.id === 'golden_hour' ? 'Sunset' : preset.shortLabel;
            return (
              <button
                key={preset.id}
                type="button"
                tabIndex={-1}
                data-testid={`env-preset-${preset.id}`}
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
                <span>{label}</span>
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

import React, { useEffect } from 'react';
import {
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AudioMixSettings } from '../types';
import { DEFAULT_AUDIO_MIX } from '../audio/soundEngine';

interface AudioSettingsModalProps {
  muted: boolean;
  voiceEnabled: boolean;
  audioMix: AudioMixSettings;
  activeHostName?: string;
  onToggleMute: () => void;
  onToggleVoice: () => void;
  onChangeAudioMix: (patch: Partial<AudioMixSettings>) => void;
  onResetAudioMix: () => void;
  onTestSfx: () => void;
  onTestHostSpeech: () => void;
  onTestCrowdCheer: () => void;
  onClose: () => void;
}

interface ChannelSliderRowProps {
  id: string;
  label: string;
  description: string;
  value: number;
  accentClass: string;
  fillColor: string;
  sliderTestId: string;
  valueTestId: string;
  testBtnTestId: string;
  testBtnLabel: string;
  icon: React.ReactNode;
  disabledPreview: boolean;
  onChange: (nextVal: number) => void;
  onPreview: () => void;
}

const ChannelSliderRow: React.FC<ChannelSliderRowProps> = ({
  id,
  label,
  description,
  value,
  accentClass,
  fillColor,
  sliderTestId,
  valueTestId,
  testBtnTestId,
  testBtnLabel,
  icon,
  disabledPreview,
  onChange,
  onPreview,
}) => {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);

  return (
    <div className="trc-modal-card rounded-xl p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#121F4A] ${accentClass}`}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <label
              htmlFor={id}
              className="block text-sm font-bold text-white leading-tight cursor-pointer"
            >
              {label}
            </label>
            <p className="text-xs text-slate-400 leading-snug mt-0.5">
              {description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid={valueTestId}
            className="trc-mono min-w-[44px] text-right text-sm font-extrabold text-white"
          >
            {percent}%
          </span>
          <button
            type="button"
            data-testid={testBtnTestId}
            onClick={onPreview}
            disabled={disabledPreview || percent === 0}
            aria-label={`Test ${label}`}
            className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[38px] rounded-lg px-2.5 text-xs font-bold text-slate-100 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Play className="w-3.5 h-3.5 fill-current text-[#F5B731]" aria-hidden="true" />
            <span>{testBtnLabel}</span>
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="relative flex-1 flex items-center">
          <input
            id={id}
            data-testid={sliderTestId}
            type="range"
            min={0}
            max={100}
            step={5}
            value={percent}
            onChange={(e) => onChange(Number(e.target.value) / 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${percent} percent`}
            className="trc-audio-range w-full cursor-pointer"
            style={{
              background: `linear-gradient(to right, ${fillColor} 0%, ${fillColor} ${percent}%, rgba(51, 65, 85, 0.85) ${percent}%, rgba(51, 65, 85, 0.85) 100%)`,
            }}
          />
        </div>
      </div>
    </div>
  );
};

export const AudioSettingsModal: React.FC<AudioSettingsModalProps> = ({
  muted,
  voiceEnabled,
  audioMix,
  activeHostName,
  onToggleMute,
  onToggleVoice,
  onChangeAudioMix,
  onResetAudioMix,
  onTestSfx,
  onTestHostSpeech,
  onTestCrowdCheer,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const isDefaultMix =
    Math.round(audioMix.sfxVolume * 100) === Math.round(DEFAULT_AUDIO_MIX.sfxVolume * 100) &&
    Math.round(audioMix.hostSpeechVolume * 100) ===
      Math.round(DEFAULT_AUDIO_MIX.hostSpeechVolume * 100) &&
    Math.round(audioMix.crowdVolume * 100) === Math.round(DEFAULT_AUDIO_MIX.crowdVolume * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trc-audio-settings-title"
      data-testid="audio-settings-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="trc-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-5 overflow-y-auto"
    >
      <div className="trc-modal-surface w-full max-w-lg rounded-2xl p-4 sm:p-6 my-auto">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F5B731]/50 bg-[#231B0B] text-[#F5B731]">
              <Sliders className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="trc-audio-settings-title"
                className="trc-display text-lg sm:text-xl font-extrabold text-white leading-tight"
              >
                Studio Audio Mixer
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Fine-tune game-show effects, host voice, and crowd cheers independently.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="audio-modal-x-btn"
            onClick={onClose}
            aria-label="Close audio settings"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/80 bg-[#0D1638] text-slate-300 hover:border-sky-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Master & Host Speech Quick Controls */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="audio-modal-mute-toggle"
            aria-pressed={!muted}
            onClick={onToggleMute}
            className={`inline-flex items-center justify-between gap-2 min-h-[44px] rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
              muted
                ? 'border-[#F97360]/70 bg-[#2A1118]/90 text-[#FCA5A5]'
                : 'border-emerald-400/55 bg-[#0C2620]/85 text-emerald-200'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {muted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Master Audio</span>
            </span>
            <span className="trc-mono text-xs font-extrabold uppercase">
              {muted ? 'Muted' : 'Active'}
            </span>
          </button>

          <button
            type="button"
            data-testid="audio-modal-voice-toggle"
            aria-pressed={voiceEnabled}
            onClick={onToggleVoice}
            className={`inline-flex items-center justify-between gap-2 min-h-[44px] rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
              voiceEnabled
                ? 'border-[#F5B731]/75 bg-[#281F0B]/90 text-[#FDE68A]'
                : 'border-slate-700/80 bg-[#0D1638]/90 text-slate-300'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {voiceEnabled ? (
                <Mic className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
              ) : (
                <MicOff className="w-4 h-4 text-slate-400" aria-hidden="true" />
              )}
              <span>Host Readout</span>
            </span>
            <span className="trc-mono text-xs font-extrabold uppercase">
              {voiceEnabled ? 'On' : 'Off'}
            </span>
          </button>
        </div>

        {muted && (
          <div className="mt-3 rounded-xl border border-[#F97360]/40 bg-[#261118]/80 px-3.5 py-2 text-xs text-[#FECACA]">
            Master audio is currently muted. You can still dial in levels below, or unmute to hear live previews.
          </div>
        )}

        {/* Independent Studio Channel Sliders */}
        <div className="mt-4 space-y-3">
          <ChannelSliderRow
            id="trc-sfx-volume-slider"
            label="Game-Show Sound Effects"
            description="Countdown ticks, answer locks, speed chimes, and −150 penalty horns."
            value={audioMix.sfxVolume}
            accentClass="text-sky-300"
            fillColor="#38BDF8"
            sliderTestId="slider-sfx-volume"
            valueTestId="value-sfx-volume"
            testBtnTestId="test-sfx-btn"
            testBtnLabel="Test"
            icon={<Sparkles className="w-4 h-4" aria-hidden="true" />}
            disabledPreview={muted}
            onChange={(v) => onChangeAudioMix({ sfxVolume: v })}
            onPreview={onTestSfx}
          />

          <ChannelSliderRow
            id="trc-host-volume-slider"
            label="Host Speech Volume"
            description={
              activeHostName
                ? `${activeHostName}'s browser voice readouts for questions and finale calls.`
                : 'Browser voice readouts for live questions and champion announcements.'
            }
            value={audioMix.hostSpeechVolume}
            accentClass="text-[#F5B731]"
            fillColor="#F5B731"
            sliderTestId="slider-host-volume"
            valueTestId="value-host-volume"
            testBtnTestId="test-host-btn"
            testBtnLabel="Test"
            icon={<Mic className="w-4 h-4" aria-hidden="true" />}
            disabledPreview={muted}
            onChange={(v) => onChangeAudioMix({ hostSpeechVolume: v })}
            onPreview={onTestHostSpeech}
          />

          <ChannelSliderRow
            id="trc-crowd-volume-slider"
            label="Ambient Crowd Cheers"
            description="Warm studio room ambience, audience applause, and championship cheers."
            value={audioMix.crowdVolume}
            accentClass="text-emerald-300"
            fillColor="#10B981"
            sliderTestId="slider-crowd-volume"
            valueTestId="value-crowd-volume"
            testBtnTestId="test-crowd-btn"
            testBtnLabel="Test"
            icon={<Users className="w-4 h-4" aria-hidden="true" />}
            disabledPreview={muted}
            onChange={(v) => onChangeAudioMix({ crowdVolume: v })}
            onPreview={onTestCrowdCheer}
          />
        </div>

        {/* Footer Actions */}
        <div className="mt-5 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            data-testid="audio-reset-btn"
            onClick={onResetAudioMix}
            disabled={isDefaultMix}
            className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-3.5 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
            <span>Reset Studio Defaults</span>
          </button>

          <button
            type="button"
            data-testid="audio-close-btn"
            onClick={onClose}
            className="trc-btn-gold inline-flex items-center justify-center min-h-[42px] rounded-xl px-6 text-sm font-extrabold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

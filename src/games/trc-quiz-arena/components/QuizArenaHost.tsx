import React, { useEffect, useState } from 'react';
import { getStudioHost } from '../engine/cosmetics';
import type { HostId, HostMood } from '../types';
import {
  getHostDialogue,
  HOST_MOOD_LABELS,
  type HostLineContext,
} from '../engine/hostDialogue';

interface QuizArenaHostProps {
  mood: HostMood;
  hostId?: HostId;
  context?: HostLineContext;
  compact?: boolean;
}

function getAuraColor(mood: HostMood, hostAccentHex: string): string {
  if (
    mood === 'champion' ||
    mood === 'briefcase-claimed' ||
    mood === 'finalist' ||
    mood === 'streak' ||
    mood === 'question-open' ||
    mood === 'round-resolved' ||
    mood === 'ladder-challenge'
  ) {
    return '#F5B731';
  }
  if (mood === 'correct' || mood === 'ladder-climb') return '#10B981';
  if (
    mood === 'incorrect' ||
    mood === 'penalty' ||
    mood === 'ladder-fall' ||
    mood === 'elimination'
  ) {
    return '#F97360';
  }
  return hostAccentHex;
}

function getBubbleSurfaceStyle(auraColor: string): React.CSSProperties {
  return {
    backgroundColor: '#0B1330',
    borderColor: `${auraColor}80`,
    boxShadow: `0 12px 30px rgba(2, 5, 18, 0.56), 0 0 22px ${auraColor}1F, inset 0 1px 0 rgba(255,255,255,0.1)`,
    backgroundImage: `linear-gradient(155deg, ${auraColor}1A 0%, rgba(13, 22, 54, 0.96) 50%, rgba(8, 13, 34, 0.99) 100%)`,
  };
}

const FallbackHostSvg: React.FC<{
  hostName: string;
  mood: HostMood;
  auraColor: string;
  size: number;
  isSpeaking: boolean;
}> = ({ hostName, mood, auraColor, size, isSpeaking }) => {
  const isCelebrating =
    mood === 'correct' || mood === 'streak' || mood === 'champion';
  const isSympathetic = mood === 'incorrect' || mood === 'penalty';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 112 112"
      fill="none"
      role="img"
      aria-label={`${hostName} the host — ${HOST_MOOD_LABELS[mood]}`}
      className={`${isSpeaking ? 'trc-host-speaking' : 'trc-host-bob'} shrink-0`}
    >
      <circle cx="56" cy="56" r="52" fill="#0B1330" stroke={auraColor} strokeWidth="2.5" />
      <circle cx="56" cy="56" r="46" fill={auraColor} fillOpacity="0.14" />
      <path d="M 22 104 C 24 80, 36 72, 56 72 C 76 72, 88 80, 90 104 Z" fill="#141F4A" />
      <path d="M 44 72 L 56 96 L 68 72 Z" fill="#F8FAFC" />
      <ellipse cx="56" cy="45" rx="18" ry="21" fill="#8D5534" />
      <circle cx="48" cy="44" r="2.6" fill="#14141B" />
      <circle cx="64" cy="44" r="2.6" fill="#14141B" />
      <path
        d={
          isCelebrating
            ? 'M 48 53 Q 56 63 64 53 Z'
            : isSympathetic
              ? 'M 49 57 Q 56 52 63 57'
              : 'M 49 53 Q 56 59 63 53'
        }
        fill={isCelebrating ? '#FFFFFF' : 'none'}
        stroke="#1F120C"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
};

const HostPortrait: React.FC<{
  hostId: HostId;
  mood: HostMood;
  auraColor: string;
  size?: number;
  isSpeaking: boolean;
}> = ({ hostId, mood, auraColor, size = 86, isSpeaking }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const host = getStudioHost(hostId);

  useEffect(() => {
    setImgFailed(false);
  }, [hostId]);

  if (imgFailed) {
    return (
      <FallbackHostSvg
        hostName={host.name}
        mood={mood}
        auraColor={auraColor}
        size={size}
        isSpeaking={isSpeaking}
      />
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderColor: auraColor,
        boxShadow: isSpeaking
          ? `0 0 28px ${auraColor}78, 0 0 0 3px ${auraColor}30`
          : `0 0 20px ${auraColor}48`,
      }}
      className={`${
        isSpeaking ? 'trc-host-speaking' : 'trc-host-bob'
      } relative shrink-0 overflow-hidden rounded-full border-[3px] bg-[#0B1330] transition-shadow duration-300`}
    >
      <img
        src={host.portraitSrc}
        alt={`${host.name} (${host.personalityTag}) — ${HOST_MOOD_LABELS[mood]}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-full w-full object-cover scale-[1.07]"
      />
    </div>
  );
};

function useTypewriterLine(fullText: string, speechKey: string) {
  const [displayed, setDisplayed] = useState<string>(fullText);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplayed(fullText);
      setIsSpeaking(false);
      return;
    }

    const totalLen = fullText.length;
    if (totalLen === 0) {
      setDisplayed('');
      setIsSpeaking(false);
      return;
    }

    const targetDurationMs = Math.min(680, Math.max(360, totalLen * 6.5));
    const stepMs = 22;
    const charsPerStep = Math.max(1, Math.ceil(totalLen / (targetDurationMs / stepMs)));

    let cursor = Math.min(totalLen, charsPerStep * 2);
    setDisplayed(fullText.slice(0, cursor));
    setIsSpeaking(cursor < totalLen);

    const id = window.setInterval(() => {
      cursor = Math.min(totalLen, cursor + charsPerStep);
      setDisplayed(fullText.slice(0, cursor));
      if (cursor >= totalLen) {
        setIsSpeaking(false);
        window.clearInterval(id);
      }
    }, stepMs);

    return () => window.clearInterval(id);
  }, [fullText, speechKey]);

  return { displayed, isSpeaking };
}

const VoiceWaveBars: React.FC<{ color: string; active: boolean }> = ({ color, active }) => (
  <span aria-hidden="true" className="inline-flex items-end gap-[2px] h-3 shrink-0">
    <span
      className={active ? 'trc-wave-bar' : 'inline-block w-[3px] h-[4px] rounded-full opacity-45'}
      style={{ backgroundColor: color }}
    />
    <span
      className={active ? 'trc-wave-bar' : 'inline-block w-[3px] h-[7px] rounded-full opacity-55'}
      style={{ backgroundColor: color }}
    />
    <span
      className={active ? 'trc-wave-bar' : 'inline-block w-[3px] h-[4px] rounded-full opacity-45'}
      style={{ backgroundColor: color }}
    />
  </span>
);

export const QuizArenaHost: React.FC<QuizArenaHostProps> = ({
  mood,
  hostId,
  context,
  compact = false,
}) => {
  const effectiveHostId: HostId = hostId ?? context?.hostId ?? 'chidi';
  const host = getStudioHost(effectiveHostId);
  const { headline, speech } = getHostDialogue(mood, {
    ...context,
    hostId: effectiveHostId,
  });
  const auraColor = getAuraColor(mood, host.accentHex);
  const speechKey = `${effectiveHostId}:${mood}:${headline}:${speech}`;
  const { displayed, isSpeaking } = useTypewriterLine(speech, speechKey);

  if (compact) {
    return (
      <div
        data-testid="host-speech-bubble"
        data-host-id={effectiveHostId}
        data-host-mood={mood}
        className="flex items-center gap-3"
      >
        <HostPortrait
          hostId={effectiveHostId}
          mood={mood}
          auraColor={auraColor}
          size={54}
          isSpeaking={isSpeaking}
        />

        <div
          key={speechKey}
          style={getBubbleSurfaceStyle(auraColor)}
          className="trc-bubble-pop relative min-w-0 flex-1 rounded-2xl border px-3.5 py-2.5"
        >
          <span
            aria-hidden="true"
            style={{
              backgroundColor: '#0D1636',
              borderLeftColor: `${auraColor}80`,
              borderBottomColor: `${auraColor}80`,
            }}
            className="absolute -left-[7px] top-1/2 h-3 w-3 -translate-y-1/2 rotate-45 border-l border-b"
          />

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold shrink-0" style={{ color: host.accentHex }}>
                {host.name}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-semibold truncate" style={{ color: auraColor }}>
                {headline}
              </span>
            </div>
            <VoiceWaveBars color={auraColor} active={isSpeaking} />
          </div>

          <p className="mt-0.5 text-xs sm:text-[13px] leading-relaxed text-slate-100">
            <span className="sr-only">{speech}</span>
            <span aria-hidden="true">
              {displayed}
              {isSpeaking && (
                <span className="trc-bubble-cursor" style={{ backgroundColor: auraColor }} />
              )}
            </span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="host-speech-bubble"
      data-host-id={effectiveHostId}
      data-host-mood={mood}
      className="flex flex-col sm:flex-row items-center sm:items-start gap-3.5 sm:gap-4"
    >
      <HostPortrait
        hostId={effectiveHostId}
        mood={mood}
        auraColor={auraColor}
        size={84}
        isSpeaking={isSpeaking}
      />

      <div
        key={speechKey}
        style={getBubbleSurfaceStyle(auraColor)}
        className="trc-bubble-pop relative w-full min-w-0 flex-1 rounded-2xl border p-4 sm:p-5 text-center sm:text-left"
      >
        <span
          aria-hidden="true"
          style={{
            backgroundColor: '#0E173A',
            borderLeftColor: `${auraColor}80`,
            borderTopColor: `${auraColor}80`,
          }}
          className="sm:hidden absolute left-1/2 -top-[7px] h-3 w-3 -translate-x-1/2 rotate-45 border-l border-t"
        />
        <span
          aria-hidden="true"
          style={{
            backgroundColor: '#0E173A',
            borderLeftColor: `${auraColor}80`,
            borderBottomColor: `${auraColor}80`,
          }}
          className="hidden sm:block absolute -left-[8px] top-8 h-3.5 w-3.5 rotate-45 border-l border-b"
        />

        <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2 text-xs font-medium text-slate-300">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span className="font-bold" style={{ color: host.accentHex }}>
              {host.name} · {host.personalityTag}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-semibold" style={{ color: auraColor }}>
              {HOST_MOOD_LABELS[mood]}
            </span>
          </div>
          <VoiceWaveBars color={auraColor} active={isSpeaking} />
        </div>

        <h3 className="trc-display mt-1 text-lg sm:text-xl font-bold text-white">
          {headline}
        </h3>

        <p className="mt-1.5 text-sm sm:text-[15px] leading-relaxed text-slate-100 min-h-[2.6em]">
          <span className="sr-only">{speech}</span>
          <span aria-hidden="true">
            {displayed}
            {isSpeaking && (
              <span className="trc-bubble-cursor" style={{ backgroundColor: auraColor }} />
            )}
          </span>
        </p>
      </div>
    </div>
  );
};

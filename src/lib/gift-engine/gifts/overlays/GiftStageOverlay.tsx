'use client';

import { useEffect } from 'react';
import { Mic } from 'lucide-react';
import { defaultGiftCatalog, type GiftCatalogRegistry } from '../catalog/giftCatalog';
import type { GiftEvent, GiftPresentationMode } from '../events/types';
import type { AnimationQuality } from '../../shared/types';
import { trcSoundEngine } from '../../shared/audio/soundEngine';
import { selectTier3VoiceClip } from '../../shared/audio/pidginVoiceCatalog';
import { GiftArtworkRenderer } from '../renderers/GiftArtworkRenderer';
import { GiftParticleCanvas } from '../renderers/GiftParticleCanvas';
import '../../gift-engine.css';
import { ApexGiftScene } from '../../apex/ApexGiftScene';
import { GiftInlineCard } from '../components/GiftInlineCard';
import { GiftToast } from '../components/GiftToast';

export interface GiftStageOverlayProps {
  /** Active gift event to render. Renders nothing when null/undefined. */
  event: GiftEvent | null | undefined;
  /** Presentation mode adapting the same gift across live stages, games, chats, and toasts. */
  mode?: GiftPresentationMode;
  /** Reduces particle count, glow, and expensive filters while keeping artwork & metadata intact. */
  lowData?: boolean;
  /** Disables gift audio cues without disabling visuals. */
  muted?: boolean;
  /** Minimizes intense motion while preserving clear celebratory feedback. */
  reducedMotion?: boolean;
  /** Canvas particle simulation quality level. */
  quality?: AnimationQuality;
  /** Sound volume from 0 to 1. */
  volume?: number;
  /** Enables authentic Nigerian street slang voice-overs & DJ reactions on Tier 3 gifts. */
  voiceOversEnabled?: boolean;
  /** Optional custom or server-hydrated gift catalogue registry. */
  catalog?: GiftCatalogRegistry;
  /** Optional className for container positioning overrides. */
  className?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

const GIFT_STAGE_CALLOUTS: Record<string, string> = {
  crown: 'ROYAL CROWN RAIN',
  trophy: 'CHAMPION TAKEOVER',
  celebration: 'OWAMBE SPRAY SHOWER',
  jollof: 'SMOKY PARTY JOLLOF',
  football: 'TOP-CORNER SCREAMER!',
  'talking-drum': 'GANGAN BEAT DROP',
  fire: 'ARENA INFERNO',
  suya: 'SPICY SUYA SIZZLE',
  panda: 'BAMBOO ROYAL ARRIVES',
  dolphin: 'CELESTIAL BREACH',
  'komodo-dragon': 'KOMODO SOVEREIGN',
  'polar-bear': 'FROST MONARCH ROAR',
  'black-jaguar': 'OBSIDIAN POUNCE',
};

/**
 * TikTok Live-Inspired Full-Stage Universal Transparent Gift Stage Overlay.
 *
 * - Genuinely transparent container (`bg-transparent`, `pointer-events-none`) so clicks
 *   always pass unobstructed to underlying live stages, games, or chats.
 * - Combines a 60fps full-stage theatrical HTML5 Canvas director (volumetric spotlights,
 *   aerial firework rockets, fluttering 3D banknotes, curved football shot + rippling goal net,
 *   4-beat Gangan acoustic equalizer, rising plasma flames, raining mini-crowns) with a
 *   true edge-keyed 3D hero showcase, micro impact shake, and docked TikTok combo slam banner.
 * - Never invents prices: a price badge renders strictly when `event.priceDisplay` is supplied.
 */
export function GiftStageOverlay({
  event,
  mode = 'hero',
  lowData = false,
  muted = true,
  reducedMotion = false,
  quality = 'high',
  volume = 0.65,
  voiceOversEnabled = true,
  catalog = defaultGiftCatalog,
  className = '',
}: GiftStageOverlayProps) {
  const gift = event ? catalog.getById(event.giftId) : undefined;

  useEffect(() => {
    if (!event || !gift) return;
    trcSoundEngine.playGiftSound(gift.soundKey, {
      muted,
      volume,
      comboIndex: event.comboIndex,
      voiceOversEnabled,
      eventId: event.id,
    });
  }, [event?.id, gift, muted, volume, event?.comboIndex, voiceOversEnabled]);

  if (!event || !gift) {
    return null;
  }

  if (mode === 'inline') {
    return (
      <div
        data-testid="trc-gift-stage-overlay"
        data-mode="inline"
        data-gift-id={gift.id}
        className={`pointer-events-none w-full bg-transparent ${className}`}
      >
        <GiftInlineCard
          event={event}
          catalog={catalog}
          lowData={lowData}
          reducedMotion={reducedMotion}
        />
      </div>
    );
  }

  if (mode === 'toast') {
    return (
      <div
        data-testid="trc-gift-stage-overlay"
        data-mode="toast"
        data-gift-id={gift.id}
        className={`pointer-events-none absolute right-4 top-4 z-30 max-w-xs bg-transparent ${className}`}
      >
        <GiftToast
          event={event}
          catalog={catalog}
          lowData={lowData}
          reducedMotion={reducedMotion}
        />
      </div>
    );
  }

  const isCompact = mode === 'compact';
  const showCombo = Boolean(event.comboIndex && event.comboIndex > 1);
  const comboNumber = Math.max(1, event.comboIndex ?? event.quantity ?? 1);
  const stageCallout = GIFT_STAGE_CALLOUTS[gift.id];
  const voiceClip =
    !isCompact && gift.tier === 3 && voiceOversEnabled
      ? selectTier3VoiceClip(gift.id, comboNumber, event.id)
      : null;

  const isApex = Boolean(gift.apexScene);
  const artworkSize = isCompact
    ? isApex
      ? 150
      : gift.tier === 3
      ? 136
      : 108
    : isApex
    ? 320
    : gift.tier === 3
    ? 276
    : gift.tier === 2
    ? 226
    : 178;

  const wrapperAnimation = reducedMotion
    ? `trc-reduced-fade ${gift.durationMs}ms ease-out both`
    : gift.tier >= 3
    ? `trc-tier3-takeover ${gift.durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) both`
    : gift.tier === 2
    ? `trc-tier2-burst ${gift.durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) both`
    : `trc-tier1-pop ${gift.durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) both`;

  const shouldShake = !isCompact && !reducedMotion && !lowData && gift.tier >= 2;
  const bannerDockKey = `${event.senderName}:${gift.id}`;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="trc-gift-stage-overlay"
      data-mode={mode}
      data-gift-id={gift.id}
      data-gift-tier={gift.tier}
      data-low-data={lowData ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className={`pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center overflow-hidden bg-transparent ${className}`}
    >
      {/* Animated Stage Takeover Subtree (re-triggers choreography on each queued gift event) */}
      <div
        key={event.id}
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-transparent"
        style={{
          animation: shouldShake ? 'trc-stage-shake 420ms ease-out 180ms 1 both' : undefined,
        }}
      >
        {/* Soft cinematic radial spotlight focus scrim for Tier 2 & 3 (stays transparent & non-blocking) */}
        {!isCompact && gift.tier >= 2 && !lowData && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-transparent"
            style={{
              background:
                gift.tier >= 3
                  ? `radial-gradient(ellipse at 50% 45%, rgba(5, 8, 12, 0.52) 0%, ${gift.presentation.accentHex}24 44%, rgba(5, 8, 12, 0.14) 76%, transparent 100%)`
                  : `radial-gradient(ellipse at 50% 46%, rgba(5, 8, 12, 0.34) 0%, ${gift.presentation.accentHex}1B 48%, transparent 78%)`,
              animation: reducedMotion
                ? undefined
                : `trc-scrim-fade ${gift.durationMs}ms ease-out both`,
            }}
          />
        )}

        {/* 60fps Full-Stage Theatrical Canvas Choreography & Particles */}
        <GiftParticleCanvas
          eventId={event.id}
          preset={gift.animationKey}
          durationMs={gift.durationMs}
          lowData={lowData}
          reducedMotion={reducedMotion}
          quality={quality}
          compact={isCompact}
          comboLevel={comboNumber}
        />

        {/* Center-Stage 3D Cinematic Hero Showcase */}
        <div
          className={`relative z-10 flex flex-col items-center bg-transparent ${
            isCompact ? '-mt-6' : '-mt-10'
          }`}
          style={{ animation: wrapperAnimation }}
        >
          {/* Floating Specular Glint Sweep Container */}
          <div className="relative inline-flex items-center justify-center">
            {isApex ? (
              <ApexGiftScene
                giftId={gift.apexScene!}
                durationMs={gift.durationMs}
                sizePx={artworkSize}
                accentHex={gift.presentation.accentHex}
                lowData={lowData}
                reducedMotion={reducedMotion}
              />
            ) : (
              <GiftArtworkRenderer
                gift={gift}
                sizePx={artworkSize}
                animate={true}
                lowData={lowData}
                reducedMotion={reducedMotion}
              />
            )}
            {!isApex && !lowData && !reducedMotion && gift.tier >= 2 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-6 overflow-hidden rounded-full"
              >
                <div
                  className="h-full w-1/3 -skew-x-24 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                  style={{ animation: 'trc-sheen-sweep 1.25s ease-in-out 260ms 1 both' }}
                />
              </div>
            )}
          </div>

          {/* Cinematic Stage Callout & Sender Takeover Ribbon (Tier 2 & Tier 3) */}
          {!isCompact && gift.tier >= 2 && (
            <div
              className="mt-1 flex flex-col items-center gap-1.5 text-center"
              style={{
                animation: reducedMotion ? undefined : 'trc-banner-in 280ms ease-out 120ms both',
              }}
            >
              {stageCallout && (
                <div
                  className="font-display text-sm font-black tracking-[0.22em] uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] sm:text-base"
                  style={{ color: gift.presentation.secondaryHex }}
                >
                  {stageCallout}
                </div>
              )}

              {gift.tier >= 3 && (
                <div className="rounded-full border border-[#F5D37B]/55 bg-[#070B10]/88 px-5 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.75)]">
                  <span className="font-display text-sm font-bold tracking-wide text-[#FFF4BE]">
                    {event.senderName}
                  </span>
                  <span className="mx-1.5 text-xs text-[#CBD5E1]">unleashed</span>
                  <span className="font-display text-sm font-extrabold text-[#34D399]">
                    {gift.name}
                  </span>
                  <span className="mx-1.5 text-xs text-[#CBD5E1]">for</span>
                  <span className="font-display text-sm font-bold text-white">
                    {event.recipientName}
                  </span>
                </div>
              )}

              {voiceClip && (
                <div
                  data-testid="trc-voice-reaction-caption"
                  data-voice-clip-id={voiceClip.id}
                  className="mt-0.5 flex max-w-md flex-col items-center gap-0.5 rounded-2xl border border-[#10B981]/50 bg-[#060B10]/90 px-4 py-2 shadow-[0_14px_34px_rgba(0,0,0,0.78)]"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider uppercase text-[#6EE7B7]">
                    <Mic className="h-3 w-3 shrink-0 text-[#F5D37B]" aria-hidden="true" />
                    <span>
                      {voiceClip.persona} · {voiceClip.languageTag}
                    </span>
                    {muted && <span className="text-[#94A3B8]">· Muted</span>}
                  </div>
                  <p className="font-display text-xs font-bold leading-snug text-[#FFFBEB] sm:text-sm">
                    “{voiceClip.caption}”
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* TikTok Live Docked Lower-Left Combo Banner (stays docked across combos while ×N slams!) */}
      <div
        key={bannerDockKey}
        className={`pointer-events-none absolute z-20 flex items-center gap-2.5 ${
          isCompact ? 'left-3 top-3' : 'bottom-5 left-4 sm:bottom-6 sm:left-6'
        }`}
        style={{
          animation: reducedMotion
            ? 'trc-reduced-fade 1600ms ease-out both'
            : 'trc-tiktok-slide-in 320ms cubic-bezier(0.16, 1, 0.3, 1) both',
        }}
      >
        <div
          className={`relative overflow-hidden flex items-center gap-2.5 rounded-full border border-[#F5D37B]/55 bg-gradient-to-r from-[#090D12]/95 via-[#121A24]/92 to-[#14231E]/80 pr-3 pl-1.5 py-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.75)] ${
            lowData ? '' : 'backdrop-blur-md'
          }`}
        >
          {/* Animated metallic sheen sweep across docked TikTok banner */}
          {!lowData && !reducedMotion && (
            <span
              key={`sheen-${event.id}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -skew-x-24 bg-gradient-to-r from-transparent via-[#FDE68A]/25 to-transparent"
              style={{ animation: 'trc-sheen-sweep 760ms ease-out 1 both' }}
            />
          )}

          {/* Sender avatar crest */}
          <div className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#F5D37B]/85 bg-gradient-to-br from-[#F5C542] to-[#065F46] font-display text-xs font-extrabold text-[#07090C] shadow-md">
            {getInitials(event.senderName)}
          </div>

          <div className="relative z-10 min-w-0 max-w-[168px] sm:max-w-[214px]">
            <p className="truncate text-xs font-bold leading-tight text-white">
              {event.senderName}
            </p>
            <p className="mt-0.5 truncate text-[11px] leading-tight text-[#CBD5E1]">
              sent <span className="font-semibold text-[#F5D37B]">{gift.name}</span>
              <span className="text-[#94A3B8]"> to </span>
              <span className="font-medium text-[#6EE7B7]">{event.recipientName}</span>
            </p>
            {event.priceDisplay && (
              <p
                data-testid="trc-gift-price-badge"
                className="mt-0.5 font-mono text-[10px] font-semibold text-[#FDE68A] tabular-nums"
              >
                {event.priceDisplay}
              </p>
            )}
          </div>

          {/* Floating 3D mini gift icon inside banner */}
          <div className="relative z-10 -my-2 -mr-1 shrink-0">
            {isApex ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={gift.assetPath}
                alt=""
                width={isCompact ? 42 : 54}
                height={isCompact ? 42 : 54}
                className="object-contain"
                draggable={false}
              />
            ) : (
              <GiftArtworkRenderer
                gift={gift}
                sizePx={isCompact ? 42 : 54}
                animate={false}
                lowData={true}
                reducedMotion={true}
              />
            )}
          </div>

          {/* Live TikTok-style countdown drain progress bar */}
          <span
            key={`bar-${event.id}`}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-3 right-3 h-[2.5px] origin-left rounded-full bg-gradient-to-r from-[#10B981] via-[#F5D37B] to-[#F97316]"
            style={{
              animation: reducedMotion
                ? undefined
                : `trc-banner-drain ${gift.durationMs}ms linear both`,
            }}
          />
        </div>

        {/* TikTok's iconic oversized golden bouncing combo multiplier slam (re-triggers on every combo hit!) */}
        {(showCombo || event.quantity > 1) && (
          <div
            key={`combo-${event.id}`}
            data-testid="trc-gift-combo-badge"
            className="relative flex items-baseline gap-0.5 pl-1 font-display italic font-black tracking-tight tabular-nums drop-shadow-[0_6px_20px_rgba(245,158,11,0.85)]"
            style={{
              animation: reducedMotion
                ? undefined
                : 'trc-tiktok-combo-slam 440ms cubic-bezier(0.34, 1.56, 0.64, 1) both',
            }}
          >
            <span className="text-xl text-[#FEF08A]">×</span>
            <span className="bg-gradient-to-b from-[#FFFFFF] via-[#FDE047] to-[#EA580C] bg-clip-text text-4xl text-transparent sm:text-5xl">
              {showCombo ? event.comboIndex : comboNumber}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}



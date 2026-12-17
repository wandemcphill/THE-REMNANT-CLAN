/**
 * Physical 3D Gaming Lounge Advertising TV Controller. Sponsor creatives come ONLY from TRC ad inventory via /api/whot/ads;
 * when none are authorised the TV shows clearly-labelled TRC house promos.
 * Supports static image creatives, real HTML5 <video> Three.js VideoTexture playback,
 * configurable rotation durations, priority, expiry dates, muted default video audio,
 * and automatic branded TRC fallback so the 3D TV is NEVER black or broken.
 */

export type AdCreativeType = 'static_canvas' | 'static_image' | 'video';
export type AdCampaignStatus = 'active' | 'scheduled' | 'expired' | 'paused';

export interface TRCAdCampaign {
  campaignId: string;
  advertiserName: string;
  headline: string;
  subheadline: string;
  accentColor: string;
  secondaryColor: string;
  creativeType: AdCreativeType;
  assetUrl?: string;
  fallbackHeadline?: string;
  displayDurationSeconds: number;
  priority: number;
  startDateUtc: string;
  expiryDateUtc: string;
  eligibleRegions: string[];
  status: AdCampaignStatus;
  /** true = TRC own promo (never an advertiser); false = approved sponsor creative from TRC ad inventory. */
  isHouseCreative: boolean;
  /** Sponsor click destination. House promos have none. */
  targetUrl?: string;
}

export const HOUSE_AD_CAMPAIGNS: readonly TRCAdCampaign[] = [
  {
    campaignId: 'trc_house_001',
    advertiserName: 'THE REMNANT CLAN',
    headline: 'TRC WHOT ARENA',
    subheadline: 'PLAY WHOT WITH THE CLAN · FREE TABLES ALWAYS OPEN',
    accentColor: '#F5C542',
    secondaryColor: '#0D1321',
    creativeType: 'static_canvas',
    displayDurationSeconds: 10,
    priority: 10,
    startDateUtc: '2026-01-01T00:00:00.000Z',
    expiryDateUtc: '2099-12-31T23:59:59.000Z',
    eligibleRegions: ['Global'],
    status: 'active',
    isHouseCreative: true,
  },
  {
    campaignId: 'trc_house_002',
    advertiserName: 'TRC WHOT ARENA',
    headline: 'SPECTATE LIVE TABLES',
    subheadline: 'WATCH, REACT AND JOIN THE NEXT GAME FROM THE WAITING LIST',
    accentColor: '#2CEAA3',
    secondaryColor: '#0B1A16',
    creativeType: 'static_canvas',
    displayDurationSeconds: 10,
    priority: 8,
    startDateUtc: '2026-01-01T00:00:00.000Z',
    expiryDateUtc: '2099-12-31T23:59:59.000Z',
    eligibleRegions: ['Global'],
    status: 'active',
    isHouseCreative: true,
  },
  {
    campaignId: 'trc_house_003',
    advertiserName: 'TRC WHOT ARENA',
    headline: 'CREATE YOUR OWN RULES',
    subheadline: 'RULE STUDIO · PICK TWO STACKING · GENERAL MARKET · CARD THEMES',
    accentColor: '#FF4D2E',
    secondaryColor: '#1E1010',
    creativeType: 'static_canvas',
    displayDurationSeconds: 10,
    priority: 7,
    startDateUtc: '2026-01-01T00:00:00.000Z',
    expiryDateUtc: '2099-12-31T23:59:59.000Z',
    eligibleRegions: ['Global'],
    status: 'active',
    isHouseCreative: true,
  },
];

/** Shape returned by GET /api/whot/ads (already filtered to approved, in-window sponsorships). */
export interface ServerAdCampaign {
  campaignId: string;
  advertiserName: string;
  headline: string;
  subheadline: string;
  assetUrl?: string;
  creativeType: AdCreativeType;
  displayDurationSeconds: number;
  priority: number;
  targetUrl?: string;
}

const SPONSOR_PALETTE = [
  { accent: '#F5C542', bg: '#10131E' },
  { accent: '#2CEAA3', bg: '#0B1A16' },
  { accent: '#FF8A4C', bg: '#1A1210' },
];

export function mapServerCampaigns(list: readonly ServerAdCampaign[]): TRCAdCampaign[] {
  const now = Date.now();
  return list.map((c, i) => {
    const pal = SPONSOR_PALETTE[i % SPONSOR_PALETTE.length];
    return {
      campaignId: c.campaignId,
      advertiserName: c.advertiserName.toUpperCase().slice(0, 40),
      headline: c.headline.slice(0, 48),
      subheadline: (c.subheadline ?? '').toUpperCase().slice(0, 96),
      accentColor: pal.accent,
      secondaryColor: pal.bg,
      creativeType: c.creativeType,
      assetUrl: c.assetUrl,
      displayDurationSeconds: Math.min(30, Math.max(5, c.displayDurationSeconds || 10)),
      priority: c.priority,
      startDateUtc: new Date(now - 60_000).toISOString(),
      expiryDateUtc: new Date(now + 6 * 3600_000).toISOString(),
      eligibleRegions: ['Global'],
      status: 'active' as const,
      isHouseCreative: false,
      targetUrl: typeof c.targetUrl === 'string' && /^https?:\/\//i.test(c.targetUrl) ? c.targetUrl : undefined,
    };
  });
}
export class AdPlaylistController {
  private campaigns: TRCAdCampaign[] = [];
  private activeIndex = 0;
  private elapsedInCampaignSec = 0;
  private failedVideoIds = new Set<string>();
  private videoAudioMuted = true;

  constructor(campaigns: readonly TRCAdCampaign[], nowUtcIso = new Date().toISOString()) {
    this.setPlaylist(campaigns, nowUtcIso);
  }

  setPlaylist(campaigns: readonly TRCAdCampaign[], nowUtcIso = new Date().toISOString()): void {
    const nowMs = Date.parse(nowUtcIso);
    const eligible = campaigns
      .filter((c) => {
        if (c.status !== 'active') return false;
        const start = Date.parse(c.startDateUtc);
        const end = Date.parse(c.expiryDateUtc);
        return !Number.isNaN(start) && !Number.isNaN(end) && nowMs >= start && nowMs <= end;
      })
      .sort((a, b) => b.priority - a.priority);

    this.campaigns = eligible.length > 0 ? eligible : HOUSE_AD_CAMPAIGNS.slice();
    this.activeIndex = 0;
    this.elapsedInCampaignSec = 0;
  }

  getActiveCampaign(): TRCAdCampaign {
    return this.campaigns[this.activeIndex] ?? HOUSE_AD_CAMPAIGNS[0];
  }

  getPlaylist(): readonly TRCAdCampaign[] {
    return this.campaigns;
  }

  getElapsedSeconds(): number {
    return this.elapsedInCampaignSec;
  }

  isVideoMuted(): boolean {
    return this.videoAudioMuted;
  }

  setVideoMuted(muted: boolean): void {
    this.videoAudioMuted = muted;
  }

  reportVideoPlaybackFailure(campaignId: string): TRCAdCampaign {
    this.failedVideoIds.add(campaignId);
    const active = this.getActiveCampaign();
    return {
      ...active,
      creativeType: 'static_canvas',
      headline: active.fallbackHeadline ?? active.headline,
    };
  }

  isUsingFallback(campaignId: string): boolean {
    return this.failedVideoIds.has(campaignId);
  }

  /**
   * Advances playlist rotation by deltaSeconds and returns whether the active campaign changed.
   */
  tick(deltaSeconds: number): { changed: boolean; active: TRCAdCampaign } {
    const current = this.getActiveCampaign();
    this.elapsedInCampaignSec += Math.max(0, deltaSeconds);
    if (this.elapsedInCampaignSec >= current.displayDurationSeconds) {
      this.elapsedInCampaignSec = 0;
      this.activeIndex = (this.activeIndex + 1) % this.campaigns.length;
      return { changed: true, active: this.getActiveCampaign() };
    }
    return { changed: false, active: current };
  }

  nextCampaign(): TRCAdCampaign {
    this.elapsedInCampaignSec = 0;
    this.activeIndex = (this.activeIndex + 1) % this.campaigns.length;
    return this.getActiveCampaign();
  }
}

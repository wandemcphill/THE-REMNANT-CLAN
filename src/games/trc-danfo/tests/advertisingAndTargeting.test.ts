import { describe, expect, it } from 'vitest';
import { selectScheduledCampaignForSlot } from '../game/advertising/billboardSystem';
import type { AdCampaign, BillboardSlot } from '../types';

const ikejaSlot: BillboardSlot = {
  id: 'bb_ikeja_1',
  name: 'Ikeja Tech Plaza LED',
  district: 'ikeja',
  format: 'digital_led',
  x: 0,
  y: 0,
  z: -150,
  rotationY: 0,
  dimensionsM: { width: 8, height: 4 },
  dailyRateNaira: 45000,
  trafficExposureFactor: 1.5,
  nightIlluminated: true,
};

function makeAd(overrides: Partial<AdCampaign>): AdCampaign {
  return {
    id: 'ad_base',
    billboardId: 'all',
    advertiserName: 'Base',
    headline: 'BASE',
    tagline: 'Base tagline',
    accentColor: '#f4b806',
    bgColor: '#0f172a',
    mediaType: 'scrolling_ticker',
    tier: 'standard',
    estimatedImpressions: 0,
    completedVideoPlays: 0,
    isDevelopmentData: false,
    ...overrides,
  } as AdCampaign;
}

describe('Phase 8 — Location-Aware & Scheduled City Advertising', () => {
  it('prefers exact slot over district-targeted over platform-wide, and honours campaign schedule days', () => {
    const plat = makeAd({ id: 'plat', targetScope: 'platform_wide', startDay: 1, endDay: 30 });
    const ikeja = makeAd({
      id: 'ikeja_shop',
      targetScope: 'district',
      targetDistrict: 'ikeja',
      startDay: 5,
      endDay: 15,
    });
    const yaba = makeAd({
      id: 'yaba_shop',
      targetScope: 'district',
      targetDistrict: 'yaba',
      startDay: 1,
      endDay: 30,
    });

    // Day 2: Ikeja ad not started yet -> falls back to platform-wide (NOT Yaba!)
    expect(selectScheduledCampaignForSlot([plat, ikeja, yaba], ikejaSlot, 'ikeja', 2)?.id).toBe('plat');
    // Day 10: Ikeja ad active -> shows Ikeja ad in Ikeja
    expect(selectScheduledCampaignForSlot([plat, ikeja, yaba], ikejaSlot, 'ikeja', 10)?.id).toBe('ikeja_shop');
    // Day 20: Ikeja ad ended -> falls back to platform-wide
    expect(selectScheduledCampaignForSlot([plat, ikeja, yaba], ikejaSlot, 'ikeja', 20)?.id).toBe('plat');
  });

  it('rotates multiple active campaigns in the same scope by frequencyWeight', () => {
    const a = makeAd({ id: 'ad_a', targetScope: 'platform_wide', frequencyWeight: 1 });
    const b = makeAd({ id: 'ad_b', targetScope: 'platform_wide', frequencyWeight: 3 });
    expect(selectScheduledCampaignForSlot([a, b], ikejaSlot, 'oshodi_interchange', 1, 100)?.id).toBe('ad_a');
    expect(selectScheduledCampaignForSlot([a, b], ikejaSlot, 'oshodi_interchange', 1, 700)?.id).toBe('ad_b');
  });
});

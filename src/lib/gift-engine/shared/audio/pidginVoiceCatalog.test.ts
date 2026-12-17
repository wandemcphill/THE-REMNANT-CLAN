import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PIDGIN_VOICE_CLIPS,
  TIER3_GIFT_IDS,
  isTier3GiftId,
  selectTier3VoiceClip,
} from './pidginVoiceCatalog';
import { TrcProceduralAudioEngine } from './soundEngine';

test('all 16 Nigerian street slang voice-over MP3 assets exist on disk and are non-empty', () => {
  assert.equal(PIDGIN_VOICE_CLIPS.length, 16);

  for (const clip of PIDGIN_VOICE_CLIPS) {
    assert.ok(clip.assetPath.startsWith('/gift-engine/voices/'));
    assert.ok(clip.caption.trim().length > 5, `caption should be non-empty for ${clip.id}`);

    const absPath = path.resolve(process.cwd(), 'public', clip.assetPath.slice(1));
    assert.ok(fs.existsSync(absPath), `missing voice MP3 asset: ${clip.assetPath}`);

    const stat = fs.statSync(absPath);
    assert.ok(
      stat.size > 5_000,
      `voice MP3 ${clip.assetPath} is unexpectedly small (${stat.size} bytes)`
    );
  }
});

test('selectTier3VoiceClip covers all Tier 3 gifts and returns null for Tier 1/2 gifts', () => {
  for (const giftId of TIER3_GIFT_IDS) {
    assert.equal(isTier3GiftId(giftId), true);
    const clip = selectTier3VoiceClip(giftId, 1, `seed-${giftId}`);
    assert.ok(clip, `expected voice clip for Tier 3 gift ${giftId}`);
    assert.equal(clip.giftId, giftId);
  }

  assert.equal(isTier3GiftId('appreciation'), false);
  assert.equal(isTier3GiftId('football'), false);
  assert.equal(selectTier3VoiceClip('appreciation', 1, 'seed-1'), null);
  assert.equal(selectTier3VoiceClip('football', 3, 'seed-2'), null);
});

test('selectTier3VoiceClip returns escalating combo hype clips for comboIndex >= 2', () => {
  assert.equal(selectTier3VoiceClip('crown', 2, 'evt-a')?.id, 'combo-x2');
  assert.equal(selectTier3VoiceClip('celebration', 3, 'evt-b')?.id, 'combo-x3');
  assert.equal(selectTier3VoiceClip('jollof', 4, 'evt-c')?.id, 'combo-x4');
  assert.equal(selectTier3VoiceClip('trophy', 6, 'evt-d')?.id, 'combo-mega');
});

test('TrcProceduralAudioEngine tracks voiceOversEnabled, muted, and volume preferences cleanly', () => {
  const engine = new TrcProceduralAudioEngine();
  assert.equal(engine.isVoiceOversEnabled(), true);
  assert.equal(engine.isMuted(), true);

  engine.syncPreferences({ muted: false, volume: 0.85, voiceOversEnabled: false });
  assert.equal(engine.isMuted(), false);
  assert.equal(engine.getVolume(), 0.85);
  assert.equal(engine.isVoiceOversEnabled(), false);

  engine.setVoiceOversEnabled(true);
  assert.equal(engine.isVoiceOversEnabled(), true);

  // Safe no-op in headless Node environment without AudioContext
  assert.doesNotThrow(() => {
    engine.playGiftSound('crown', {
      muted: false,
      volume: 0.8,
      comboIndex: 2,
      voiceOversEnabled: true,
      eventId: 'evt-test-1',
    });
  });
});




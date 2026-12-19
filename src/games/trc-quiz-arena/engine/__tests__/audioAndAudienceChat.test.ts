import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDIO_MIX,
  QuizSoundEngine,
  clampAudioVolume,
  sanitizeAudioMix,
} from '../../audio/soundEngine';
import {
  appendAudienceMessages,
  createInitialAudienceFeed,
  generateAudienceReactions,
} from '../audienceChat';
import { loadSavedPreferences, savePreferences } from '../storage';

test('audio volume sanitization clamps out-of-range and invalid inputs cleanly', () => {
  assert.equal(clampAudioVolume(1.75, 0.5), 1);
  assert.equal(clampAudioVolume(-0.4, 0.5), 0);
  assert.equal(clampAudioVolume(Number.NaN, 0.8), 0.8);
  assert.equal(clampAudioVolume(undefined, 0.75), 0.75);
  assert.equal(clampAudioVolume(0.356, 0.5), 0.36);

  const sanitized = sanitizeAudioMix({
    sfxVolume: 1.4,
    hostSpeechVolume: -0.2,
    crowdVolume: 0.45,
  });
  assert.deepEqual(sanitized, {
    sfxVolume: 1,
    hostSpeechVolume: 0,
    crowdVolume: 0.45,
  });
});

test('QuizSoundEngine maintains independent SFX, Host Speech, and Ambient Crowd volumes', () => {
  const engine = new QuizSoundEngine(false, true, {
    sfxVolume: 0.6,
    hostSpeechVolume: 0.8,
    crowdVolume: 0.4,
  });

  assert.deepEqual(engine.getAudioMix(), {
    sfxVolume: 0.6,
    hostSpeechVolume: 0.8,
    crowdVolume: 0.4,
  });

  engine.setSfxVolume(0.25);
  assert.deepEqual(engine.getAudioMix(), {
    sfxVolume: 0.25,
    hostSpeechVolume: 0.8,
    crowdVolume: 0.4,
  });

  engine.setHostSpeechVolume(0.95);
  assert.deepEqual(engine.getAudioMix(), {
    sfxVolume: 0.25,
    hostSpeechVolume: 0.95,
    crowdVolume: 0.4,
  });

  engine.setCrowdVolume(0.15);
  assert.deepEqual(engine.getAudioMix(), {
    sfxVolume: 0.25,
    hostSpeechVolume: 0.95,
    crowdVolume: 0.15,
  });

  engine.setMuted(true);
  assert.equal(engine.isMuted(), true);
  // Muting preserves individual channel levels so unmuting restores the user's mix
  assert.deepEqual(engine.getAudioMix(), {
    sfxVolume: 0.25,
    hostSpeechVolume: 0.95,
    crowdVolume: 0.15,
  });

  engine.dispose();
});

test('savePreferences and loadSavedPreferences persist independent audioMix and audienceChatVisible', () => {
  const saved = savePreferences({
    audioMix: {
      sfxVolume: 0.35,
      hostSpeechVolume: 0.65,
      crowdVolume: 0.5,
    },
    audienceChatVisible: false,
  });

  assert.deepEqual(saved.audioMix, {
    sfxVolume: 0.35,
    hostSpeechVolume: 0.65,
    crowdVolume: 0.5,
  });
  assert.equal(saved.audienceChatVisible, false);

  const reloaded = loadSavedPreferences();
  assert.deepEqual(reloaded.audioMix, {
    sfxVolume: 0.35,
    hostSpeechVolume: 0.65,
    crowdVolume: 0.5,
  });
  assert.equal(reloaded.audienceChatVisible, false);

  // Restore defaults for clean test state
  savePreferences({
    audioMix: { ...DEFAULT_AUDIO_MIX },
    audienceChatVisible: true,
  });
});

test('audience chat reacts dynamically to +200 perfect speed bonuses, streaks, and lead changes', () => {
  const initial = createInitialAudienceFeed({
    modeLabel: 'SPEED CHALLENGE',
    playerName: 'Adaeze',
    contestantCount: 4,
    seed: 42,
  });
  assert.equal(initial.length, 2);
  assert.match(initial[0].text, /Adaeze/);
  assert.match(initial[0].text, /SPEED CHALLENGE/);

  const reactions = generateAudienceReactions(
    {
      type: 'round-resolved',
      roundNumber: 3,
      modeLabel: 'SPEED CHALLENGE',
      playerName: 'Adaeze',
      playerOutcome: 'correct',
      playerPointsDelta: 200,
      playerTotalScore: 560,
      playerResponseMs: 2400,
      playerStreak: 3,
      isPerfectSpeed: true,
      previousLeaderName: 'Tunde',
      newLeaderName: 'Adaeze',
      newLeaderScore: 560,
    },
    77
  );

  assert.equal(reactions.length, 3);
  assert.equal(reactions[0].category, 'perfect-speed');
  assert.match(reactions[0].text, /\+200/);
  assert.match(reactions[0].text, /2\.4s/);
  assert.match(reactions[0].text, /560/);
  assert.equal(reactions[1].category, 'streak');
  assert.match(reactions[1].text, /3 IN A ROW/);
  assert.equal(reactions[2].category, 'lead-change');
  assert.match(reactions[2].text, /Adaeze/);
  assert.match(reactions[2].text, /Tunde/);
});

test('audience chat reacts to -150 wrong answer deductions including negative scores, skips, and Elada Ladder events', () => {
  const wrongReactions = generateAudienceReactions(
    {
      type: 'round-resolved',
      roundNumber: 2,
      modeLabel: 'RISK & REWARD',
      playerName: 'Chuka',
      playerOutcome: 'wrong',
      playerPointsDelta: -150,
      playerTotalScore: -150,
      playerResponseMs: 6100,
      playerStreak: 0,
      isPerfectSpeed: false,
      previousLeaderName: 'Tunde',
      newLeaderName: 'Tunde',
      newLeaderScore: 200,
    },
    19
  );

  assert.equal(wrongReactions.length >= 1, true);
  assert.equal(wrongReactions[0].category, 'wrong-penalty');
  assert.match(wrongReactions[0].text, /−150/);
  assert.match(wrongReactions[0].text, /negative territory/i);

  const skipReactions = generateAudienceReactions(
    {
      type: 'round-resolved',
      roundNumber: 4,
      modeLabel: 'RISK & REWARD',
      playerName: 'Chuka',
      playerOutcome: 'skipped',
      playerPointsDelta: 0,
      playerTotalScore: 100,
      playerResponseMs: 4200,
      playerStreak: 0,
      isPerfectSpeed: false,
      previousLeaderName: 'Tunde',
      newLeaderName: 'Tunde',
      newLeaderScore: 200,
    },
    23
  );
  assert.equal(skipReactions[0].category, 'skip-safe');
  assert.match(skipReactions[0].text, /0 pts/);

  const ladderClimb = generateAudienceReactions(
    {
      type: 'elada-outcome',
      stage: 1,
      outcomeType: 'correct',
      actorName: 'Zuri',
      pointsDelta: 200,
      totalScore: 400,
      newRung: 4,
      maxRungs: 12,
      responseMs: 3100,
      isPerfectSpeed: true,
      roundNumber: 5,
    },
    31
  );
  assert.equal(ladderClimb[0].category, 'perfect-speed');
  assert.match(ladderClimb[0].text, /Rung 4\/12/);

  const briefcase = generateAudienceReactions(
    {
      type: 'elada-outcome',
      stage: 3,
      outcomeType: 'briefcase-claimed',
      actorName: 'Zuri',
      pointsDelta: 200,
      totalScore: 1840,
      newRung: 12,
      maxRungs: 12,
      roundNumber: 20,
    },
    99
  );
  assert.equal(briefcase[0].category, 'briefcase-claim');
  assert.match(briefcase[0].text, /TRC Championship Briefcase/);

  // Deduplication and max cap enforcement + zero forbidden legacy mechanics copy
  let feed = createInitialAudienceFeed({
    modeLabel: 'SPEED CHALLENGE',
    playerName: 'Zuri',
    contestantCount: 4,
    seed: 5,
  });
  for (let i = 1; i <= 15; i += 1) {
    const batch = generateAudienceReactions(
      {
        type: 'round-resolved',
        roundNumber: i,
        modeLabel: 'SPEED CHALLENGE',
        playerName: 'Zuri',
        playerOutcome: i % 2 === 0 ? 'correct' : 'wrong',
        playerPointsDelta: i % 2 === 0 ? 170 : -150,
        playerTotalScore: i * 10,
        playerResponseMs: 8000,
        playerStreak: i % 2 === 0 ? 1 : 0,
        isPerfectSpeed: false,
        newLeaderName: 'Zuri',
        newLeaderScore: i * 10,
      },
      i * 7
    );
    feed = appendAudienceMessages(feed, batch, 10);
  }
  assert.equal(feed.length, 10);
  for (const msg of feed) {
    assert.equal(/buzz/i.test(msg.text), false);
    assert.equal(/buzz/i.test(msg.handle), false);
    assert.equal(/buzz/i.test(msg.tagLabel), false);
  }
});

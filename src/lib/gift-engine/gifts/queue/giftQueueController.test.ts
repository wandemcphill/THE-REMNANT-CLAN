import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  GiftQueueController,
  GiftQueueManager,
  type GiftQueueScheduler,
} from './giftQueueController';
import { createGiftEvent } from '../events/types';
import { TrcProceduralAudioEngine } from '../../shared/audio/soundEngine';

/** Deterministic virtual scheduler for millisecond-accurate unit tests. */
function createVirtualScheduler() {
  let nextHandle = 1;
  let now = 0;
  const tasks = new Map<number, { dueAt: number; fn: () => void }>();

  const scheduler: GiftQueueScheduler = {
    schedule(fn, delayMs) {
      const id = nextHandle++;
      tasks.set(id, { dueAt: now + delayMs, fn });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    cancel(handle) {
      tasks.delete(handle as unknown as number);
    },
  };

  function advanceBy(ms: number) {
    const target = now + ms;
    while (true) {
      let nextEntry: [number, { dueAt: number; fn: () => void }] | null = null;
      for (const entry of tasks.entries()) {
        if (entry[1].dueAt <= target) {
          if (!nextEntry || entry[1].dueAt < nextEntry[1].dueAt) {
            nextEntry = entry;
          }
        }
      }
      if (!nextEntry) break;
      const [id, task] = nextEntry;
      tasks.delete(id);
      now = task.dueAt;
      task.fn();
    }
    now = target;
  }

  return { scheduler, advanceBy, pendingTaskCount: () => tasks.size };
}

test('FIFO queue processes rapid events sequentially without overwriting active animation', () => {
  const { scheduler, advanceBy } = createVirtualScheduler();
  const queue = new GiftQueueController({
    contextKey: 'live:stage-1',
    scheduler,
    interGiftGapMs: 100,
  });

  const e1 = createGiftEvent({
    id: 'ev-1',
    giftId: 'appreciation', // Tier 1 = 1800ms
    senderName: 'Tunde',
    recipientName: 'DJ Chuka',
    contextType: 'live',
    contextId: 'stage-1',
  });
  const e2 = createGiftEvent({
    id: 'ev-2',
    giftId: 'talking-drum', // Tier 2 = 2600ms
    senderName: 'Chidinma',
    recipientName: 'DJ Chuka',
    contextType: 'live',
    contextId: 'stage-1',
  });
  const e3 = createGiftEvent({
    id: 'ev-3',
    giftId: 'crown', // Tier 3 = 3800ms
    senderName: 'Segun',
    recipientName: 'DJ Chuka',
    contextType: 'live',
    contextId: 'stage-1',
  });

  assert.equal(queue.enqueue(e1), true);
  assert.equal(queue.enqueue(e2), true);
  assert.equal(queue.enqueue(e3), true);

  assert.equal(queue.getSnapshot().activeEvent?.id, 'ev-1');
  assert.equal(queue.getSnapshot().queueLength, 2);

  // Mid Tier 1: still playing e1, not overwritten
  advanceBy(1000);
  assert.equal(queue.getSnapshot().activeEvent?.id, 'ev-1');

  // Finish Tier 1 (800ms left) + inter-gift gap (100ms) -> e2 begins
  advanceBy(900);
  assert.equal(queue.getSnapshot().activeEvent?.id, 'ev-2');
  assert.equal(queue.getSnapshot().queueLength, 1);
  assert.equal(queue.getSnapshot().processedCount, 1);

  // Finish Tier 2 (2600ms) + gap (100ms) -> e3 begins
  advanceBy(2700);
  assert.equal(queue.getSnapshot().activeEvent?.id, 'ev-3');
  assert.equal(queue.getSnapshot().queueLength, 0);

  // Finish Tier 3 (3800ms) -> idle
  advanceBy(3800);
  assert.equal(queue.getSnapshot().activeEvent, null);
  assert.equal(queue.getSnapshot().processedCount, 3);
  queue.dispose();
});

test('deduplicates identical event IDs safely', () => {
  const { scheduler } = createVirtualScheduler();
  const queue = new GiftQueueController({ contextKey: 'live:dedupe', scheduler });

  const ev = createGiftEvent({
    id: 'dup-101',
    giftId: 'star',
    senderName: 'Aisha',
    recipientName: 'Host',
    contextType: 'live',
    contextId: 'dedupe',
  });

  assert.equal(queue.enqueue(ev), true);
  assert.equal(queue.enqueue(ev), false);
  assert.equal(queue.getSnapshot().queueLength, 0);
  queue.dispose();
});

test('preserves combo sequence metadata (x1 -> x2 -> x3) and optional price rules', () => {
  const { scheduler, advanceBy } = createVirtualScheduler();
  const queue = new GiftQueueController({
    contextKey: 'live:combo',
    scheduler,
    interGiftGapMs: 0,
  });

  const withoutPrice = createGiftEvent({
    id: 'c1',
    giftId: 'handshake',
    senderName: 'Kemi',
    recipientName: 'Emeka',
    contextType: 'live',
    contextId: 'combo',
    comboIndex: 1,
    comboCount: 3,
    priceDisplay: '   ',
  });
  const withPrice2 = createGiftEvent({
    id: 'c2',
    giftId: 'handshake',
    senderName: 'Kemi',
    recipientName: 'Emeka',
    contextType: 'live',
    contextId: 'combo',
    comboIndex: 2,
    comboCount: 3,
    priceDisplay: '250 TRC',
  });
  const withPrice3 = createGiftEvent({
    id: 'c3',
    giftId: 'handshake',
    senderName: 'Kemi',
    recipientName: 'Emeka',
    contextType: 'live',
    contextId: 'combo',
    comboIndex: 3,
    comboCount: 3,
    priceDisplay: '250 TRC',
  });

  queue.enqueueBatch([withoutPrice, withPrice2, withPrice3]);

  assert.equal(queue.getSnapshot().activeEvent?.comboIndex, 1);
  assert.equal(queue.getSnapshot().activeEvent?.priceDisplay, undefined);

  advanceBy(1800);
  assert.equal(queue.getSnapshot().activeEvent?.comboIndex, 2);
  assert.equal(queue.getSnapshot().activeEvent?.priceDisplay, '250 TRC');

  advanceBy(1800);
  assert.equal(queue.getSnapshot().activeEvent?.comboIndex, 3);
  queue.dispose();
});

test('GiftQueueManager isolates simultaneous contexts without interference', () => {
  const { scheduler, advanceBy } = createVirtualScheduler();
  const manager = new GiftQueueManager({ scheduler, interGiftGapMs: 0 });

  const liveEvent = createGiftEvent({
    id: 'live-crown',
    giftId: 'crown',
    senderName: 'Chidinma',
    recipientName: 'Stage Host',
    contextType: 'live',
    contextId: 'stage-a',
  });
  const gameEvent = createGiftEvent({
    id: 'game-ball',
    giftId: 'football',
    senderName: 'Ibrahim',
    recipientName: 'Emeka_99',
    contextType: 'game',
    contextId: 'arena-b',
  });

  manager.dispatch(liveEvent);
  manager.dispatch(gameEvent);

  const liveQ = manager.getQueue('live', 'stage-a');
  const gameQ = manager.getQueue('game', 'arena-b');

  assert.equal(liveQ.getSnapshot().activeEvent?.id, 'live-crown');
  assert.equal(gameQ.getSnapshot().activeEvent?.id, 'game-ball');

  // After 2600ms, football (Tier 2) finishes while crown (Tier 3 = 3800ms) is still active
  advanceBy(2600);
  assert.equal(gameQ.getSnapshot().activeEvent, null);
  assert.equal(liveQ.getSnapshot().activeEvent?.id, 'live-crown');

  // Clearing live stage does not touch game queue
  manager.clearContext('live', 'stage-a', true);
  assert.equal(liveQ.getSnapshot().activeEvent, null);
  manager.disposeAll();
});

test('clearQueue and dispose clean up pending timers deterministically', () => {
  const { scheduler, pendingTaskCount } = createVirtualScheduler();
  const queue = new GiftQueueController({ contextKey: 'chat:room-9', scheduler });

  queue.enqueue(
    createGiftEvent({
      id: 'q1',
      giftId: 'jollof',
      senderName: 'Ngozi',
      recipientName: 'Clan',
      contextType: 'chat',
      contextId: 'room-9',
    })
  );
  queue.enqueue(
    createGiftEvent({
      id: 'q2',
      giftId: 'fire',
      senderName: 'Damilola',
      recipientName: 'Clan',
      contextType: 'chat',
      contextId: 'room-9',
    })
  );

  assert.equal(queue.getSnapshot().queueLength, 1);
  queue.clearQueue(false);
  assert.equal(queue.getSnapshot().queueLength, 0);
  assert.equal(queue.getSnapshot().activeEvent?.id, 'q1');

  queue.dispose();
  assert.equal(pendingTaskCount(), 0);
  assert.equal(
    queue.enqueue(
      createGiftEvent({
        id: 'q3',
        giftId: 'star',
        senderName: 'AfterDispose',
        recipientName: 'Clan',
        contextType: 'chat',
        contextId: 'room-9',
      })
    ),
    false
  );
});

test('procedural audio engine enforces mute, volume clamping, and autoplay unlock guard', () => {
  const audio = new TrcProceduralAudioEngine();
  assert.equal(audio.isMuted(), true);
  assert.equal(audio.isUnlocked(), false);

  // Blocked before user unlocks & while muted
  assert.equal(audio.playGiftSound('crown'), false);
  assert.equal(audio.playStickerSound('send'), false);

  audio.setVolume(1.5);
  assert.equal(audio.getVolume(), 1);
  audio.setVolume(-0.4);
  assert.equal(audio.getVolume(), 0);
  audio.setVolume(0.7);
  assert.equal(audio.getVolume(), 0.7);

  audio.setMuted(false);
  assert.equal(audio.isMuted(), false);
  assert.equal(audio.isUnlocked(), true);

  audio.setMuted(true);
  assert.equal(audio.isMuted(), true);
  assert.equal(audio.playGiftSound('talking-drum'), false);
  audio.dispose();
});


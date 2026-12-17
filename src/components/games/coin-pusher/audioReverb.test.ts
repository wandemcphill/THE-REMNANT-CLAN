import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import {
  computeSpatialPan,
  detectPusherStrokeEvent,
  generateArcadeReverbChannels,
  generateNoiseBurstSamples,
} from './audioReverb';

test('generateArcadeReverbChannels produces deterministic, bounded stereo impulse with decay', () => {
  const ir1 = generateArcadeReverbChannels(44100, { durationSec: 1.2, seed: 4242 });
  const ir2 = generateArcadeReverbChannels(44100, { durationSec: 1.2, seed: 4242 });

  assert.equal(ir1.length, Math.floor(44100 * 1.2));
  assert.equal(ir1.left.length, ir1.length);
  assert.equal(ir1.right.length, ir1.length);

  // Bit-identical determinism
  for (let i = 0; i < 200; i++) {
    assert.equal(ir1.left[i], ir2.left[i]);
    assert.equal(ir1.right[i], ir2.right[i]);
  }

  // Bounded values & stereo decorrelation
  let peak = 0;
  let stereoDiff = 0;
  let earlyEnergy = 0;
  let lateEnergy = 0;
  const earlyEnd = Math.floor(44100 * 0.08);
  const lateStart = Math.floor(44100 * 0.9);

  for (let i = 0; i < ir1.length; i++) {
    const l = ir1.left[i];
    const r = ir1.right[i];
    assert.equal(Number.isFinite(l), true);
    assert.equal(Number.isFinite(r), true);
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    stereoDiff += Math.abs(l - r);
    if (i < earlyEnd) earlyEnergy += l * l + r * r;
    if (i >= lateStart) lateEnergy += l * l + r * r;
  }

  assert.ok(peak > 0.1 && peak <= 0.851, `Expected peak in (0.1, 0.85], got ${peak}`);
  assert.ok(stereoDiff > 10, 'Expected stereo channel decorrelation');
  assert.ok(earlyEnergy > lateEnergy * 10, 'Expected impulse energy to decay strongly toward tail');
});

test('generateNoiseBurstSamples produces bounded deterministic white noise', () => {
  const a = generateNoiseBurstSamples(48000, 0.15, 999);
  const b = generateNoiseBurstSamples(48000, 0.15, 999);
  assert.equal(a.length, 7200);
  assert.deepEqual(a, b);
  for (let i = 0; i < a.length; i++) {
    assert.ok(a[i] >= -1 && a[i] <= 1);
  }
});

test('detectPusherStrokeEvent detects forward and rear dead-center mechanical stops only when running', () => {
  assert.equal(detectPusherStrokeEvent('forward', 'retracting', true), 'forward_stop');
  assert.equal(detectPusherStrokeEvent('retracting', 'forward', true), 'rear_stop');
  assert.equal(detectPusherStrokeEvent('forward', 'forward', true), null);
  assert.equal(detectPusherStrokeEvent('paused', 'forward', true), null);
  assert.equal(detectPusherStrokeEvent(null, 'forward', true), null);
  assert.equal(detectPusherStrokeEvent('forward', 'retracting', false), null);
});

test('computeSpatialPan maps cabinet world X symmetrically into [-0.75, 0.75]', () => {
  assert.equal(computeSpatialPan(0, 2.15), 0);
  assert.equal(computeSpatialPan(2.15, 2.15), 0.75);
  assert.equal(computeSpatialPan(-2.15, 2.15), -0.75);
  assert.equal(computeSpatialPan(10, 2.15), 0.75);
  assert.equal(computeSpatialPan(-10, 2.15), -0.75);
  assert.equal(computeSpatialPan(Number.NaN, 2.15), 0);
});

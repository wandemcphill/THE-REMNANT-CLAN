'use client';

import type { CoinSimulationEvent } from '@/lib/games/coin-pusher/types';
import {
  computeSpatialPan,
  generateArcadeReverbChannels,
  generateNoiseBurstSamples,
  type PusherStrokeStopType,
} from './audioReverb';

/**
 * Procedural Web Audio API metallic & television broadcast sound synthesizer.
 * Features a dual-stage convolution arcade glass-cabinet + studio hall reverb bus,
 * short stereo metallic slapback for upper-board acoustics, spatial panning across the
 * cabinet width, heavy reciprocating pusher mechanical clanks, and a broadcast limiter.
 * Zero external MP3/WAV dependencies; respects global mute cleanly.
 */
export class DropZoneAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private reverbReturn: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private cabinetSlapSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private lastClashAt = 0;
  private lastPusherClankAt = 0;
  private lastPusherPulseAt = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        const ctx = new AudioCtx();
        this.ctx = ctx;

        // Broadcast output limiter to keep lush cascades punchy without clipping
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 12;
        compressor.ratio.value = 5;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;
        compressor.connect(ctx.destination);
        this.compressor = compressor;

        const master = ctx.createGain();
        master.gain.value = this.muted ? 0 : 0.48;
        master.connect(compressor);
        this.masterGain = master;

        // 1. Direct Dry Bus
        const dry = ctx.createGain();
        dry.gain.value = 0.92;
        dry.connect(master);
        this.dryBus = dry;

        // 2. Arcade Glass-Cabinet + Studio Stage Convolution Reverb Bus
        const revSend = ctx.createGain();
        revSend.gain.value = 1.0;

        const revHighpass = ctx.createBiquadFilter();
        revHighpass.type = 'highpass';
        revHighpass.frequency.value = 210;

        const convolver = ctx.createConvolver();
        const irData = generateArcadeReverbChannels(ctx.sampleRate, {
          durationSec: 1.38,
          decayRate: 3.1,
          earlyReflectionMix: 0.72,
        });
        const irBuffer = ctx.createBuffer(2, irData.length, ctx.sampleRate);
        irBuffer.copyToChannel(new Float32Array(irData.left), 0);
        irBuffer.copyToChannel(new Float32Array(irData.right), 1);
        convolver.buffer = irBuffer;

        const revDamp = ctx.createBiquadFilter();
        revDamp.type = 'lowpass';
        revDamp.frequency.value = 6400;

        const revReturn = ctx.createGain();
        revReturn.gain.value = 0.42;

        revSend.connect(revHighpass);
        revHighpass.connect(convolver);
        convolver.connect(revDamp);
        revDamp.connect(revReturn);
        revReturn.connect(master);

        this.reverbSend = revSend;
        this.reverbConvolver = convolver;
        this.reverbReturn = revReturn;

        // 3. Short Stereo Metallic Cabinet Slapback (simulates tempered glass front + steel backplate)
        const slapSend = ctx.createGain();
        slapSend.gain.value = 1.0;

        const slapFilter = ctx.createBiquadFilter();
        slapFilter.type = 'bandpass';
        slapFilter.frequency.value = 2250;
        slapFilter.Q.value = 0.85;

        const delayL = ctx.createDelay(0.1);
        delayL.delayTime.value = 0.017;
        const delayR = ctx.createDelay(0.1);
        delayR.delayTime.value = 0.023;

        const fbL = ctx.createGain();
        fbL.gain.value = 0.22;
        const fbR = ctx.createGain();
        fbR.gain.value = 0.20;

        const slapOut = ctx.createGain();
        slapOut.gain.value = 0.24;

        const merger = ctx.createChannelMerger(2);
        slapSend.connect(slapFilter);
        slapFilter.connect(delayL);
        slapFilter.connect(delayR);

        // Cross-fed short metallic box reflections
        delayL.connect(fbL).connect(delayR);
        delayR.connect(fbR).connect(delayL);

        delayL.connect(merger, 0, 0);
        delayR.connect(merger, 0, 1);
        merger.connect(slapOut).connect(master);

        this.cabinetSlapSend = slapSend;

        // 4. Cached deterministic metallic noise buffer
        const noiseSamples = generateNoiseBurstSamples(ctx.sampleRate, 0.28, 0x54524399);
        const noiseBuf = ctx.createBuffer(1, noiseSamples.length, ctx.sampleRate);
        noiseBuf.copyToChannel(new Float32Array(noiseSamples), 0);
        this.noiseBuffer = noiseBuf;
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Routes a source node through optional stereo panning into dry, hall reverb, and
   * metallic arcade cabinet slapback buses.
   */
  private routeNode(
    ctx: AudioContext,
    sourceOut: AudioNode,
    options: { pan?: number; dry?: number; reverb?: number; cabinet?: number } = {},
  ): void {
    if (!this.dryBus || !this.reverbSend || !this.cabinetSlapSend) return;

    const pan = options.pan ?? 0;
    let busIn: AudioNode = sourceOut;

    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      sourceOut.connect(panner);
      busIn = panner;
    }

    const dryAmt = options.dry ?? 1.0;
    const revAmt = options.reverb ?? 0.25;
    const cabAmt = options.cabinet ?? 0.15;

    if (dryAmt > 0.001) {
      const g = ctx.createGain();
      g.gain.value = dryAmt;
      busIn.connect(g).connect(this.dryBus);
    }
    if (revAmt > 0.001) {
      const g = ctx.createGain();
      g.gain.value = revAmt;
      busIn.connect(g).connect(this.reverbSend);
    }
    if (cabAmt > 0.001) {
      const g = ctx.createGain();
      g.gain.value = cabAmt;
      busIn.connect(g).connect(this.cabinetSlapSend);
    }
  }

  /**
   * Fires a short filtered metallic noise burst for solenoid clicks, coin clinks, and cam clanks.
   */
  private triggerNoiseTransient(
    ctx: AudioContext,
    startTime: number,
    options: {
      duration: number;
      filterType: BiquadFilterType;
      frequency: number;
      q?: number;
      gain: number;
      pan?: number;
      reverb?: number;
      cabinet?: number;
    },
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType;
    filter.frequency.setValueAtTime(options.frequency, startTime);
    if (options.q !== undefined) {
      filter.Q.value = options.q;
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(Math.max(0.001, options.gain), startTime);
    env.gain.exponentialRampToValueAtTime(0.0008, startTime + options.duration);

    src.connect(filter).connect(env);
    this.routeNode(ctx, env, {
      pan: options.pan,
      dry: 0.9,
      reverb: options.reverb ?? 0.3,
      cabinet: options.cabinet ?? 0.25,
    });

    src.start(startTime);
    src.stop(startTime + options.duration + 0.015);
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playBuzzerPress(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Physical illuminated podium switch click transient
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(195, now);
    clickOsc.frequency.exponentialRampToValueAtTime(56, now + 0.055);
    clickGain.gain.setValueAtTime(0.32, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    clickOsc.connect(clickGain);
    this.routeNode(ctx, clickGain, { dry: 1.0, reverb: 0.18, cabinet: 0.05 });
    clickOsc.start(now);
    clickOsc.stop(now + 0.07);

    // Restrained studio lock-in broadcast chime (A4 -> E5) with studio hall bloom
    [440, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.045;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      this.routeNode(ctx, gain, { dry: 0.9, reverb: 0.42, cabinet: 0.06 });
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playCoinRelease(pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Motorized gantry solenoid latch clack
    this.triggerNoiseTransient(ctx, now, {
      duration: 0.045,
      filterType: 'bandpass',
      frequency: 1650,
      q: 2.8,
      gain: 0.16,
      pan,
      reverb: 0.45,
      cabinet: 0.52,
    });

    // 2. Coin dropping out of steel release jaws into glass pegboard chute
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1040, now + 0.012);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.105);
    gain.gain.setValueAtTime(0.15, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
    osc.connect(gain);
    this.routeNode(ctx, gain, { pan, dry: 0.85, reverb: 0.52, cabinet: 0.55 });
    osc.start(now + 0.012);
    osc.stop(now + 0.125);
  }

  public playPegHit(intensity = 0.6, pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.24, 0.06 + intensity * 0.16);
    const pitchBase = 2120 + intensity * 520 + ((now * 1000) % 240);

    // Crisp metallic contact transient inside the glass enclosure
    this.triggerNoiseTransient(ctx, now, {
      duration: 0.022,
      filterType: 'highpass',
      frequency: 3400,
      gain: vol * 0.48,
      pan,
      reverb: 0.58,
      cabinet: 0.65,
    });

    // Inharmonic steel-on-brass peg ring partials with arcade glass-box reverb
    [1.0, 1.54, 2.74].forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(pitchBase * ratio, now);
      const partialGain = vol * (idx === 0 ? 1.0 : idx === 1 ? 0.42 : 0.18);
      const decay = idx === 0 ? 0.13 : idx === 1 ? 0.08 : 0.05;
      gain.gain.setValueAtTime(partialGain, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + decay);
      osc.connect(gain);
      this.routeNode(ctx, gain, {
        pan,
        dry: 0.84,
        reverb: 0.62,
        cabinet: 0.58,
      });
      osc.start(now);
      osc.stop(now + decay + 0.015);
    });
  }

  public playShelfLand(intensity = 0.7, pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Resonant steel deck thud with cabinet body reverb
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(245, now);
    thud.frequency.exponentialRampToValueAtTime(74, now + 0.095);
    thudGain.gain.setValueAtTime(0.22 * intensity, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    thud.connect(thudGain);
    this.routeNode(ctx, thudGain, { pan, dry: 0.95, reverb: 0.48, cabinet: 0.38 });
    thud.start(now);
    thud.stop(now + 0.12);

    // 2. Crisp impact click on lower deck
    this.triggerNoiseTransient(ctx, now, {
      duration: 0.035,
      filterType: 'bandpass',
      frequency: 1900,
      q: 2.0,
      gain: 0.12 * intensity,
      pan,
      reverb: 0.55,
      cabinet: 0.5,
    });

    // 3. Realistic 3-tap metallic coin bounce-rattle settling flat onto the coin bed
    const bounceOffsets = [0, 0.036, 0.064];
    const bounceFreqs = [1740, 2320, 2680];
    bounceOffsets.forEach((offset, i) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bounceFreqs[i], t);
      const amp = (0.095 * intensity) / (1 + i * 0.55);
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(g);
      this.routeNode(ctx, g, { pan, dry: 0.8, reverb: 0.64, cabinet: 0.55 });
      osc.start(t);
      osc.stop(t + 0.095);
    });
  }

  public playCoinClash(intensity = 0.5, count = 1, pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastClashAt < 0.065) return;
    this.lastClashAt = now;

    const layers = Math.min(4, Math.max(1, count));
    for (let i = 0; i < layers; i++) {
      const t = now + i * 0.017;
      const layerPan = Math.max(-0.8, Math.min(0.8, pan + (i - (layers - 1) * 0.5) * 0.14));
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2580 + i * 320 + ((t * 1000) % 180), t);
      g.gain.setValueAtTime(Math.min(0.14, (0.045 + intensity * 0.08) / Math.sqrt(layers)), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
      osc.connect(g);
      this.routeNode(ctx, g, { pan: layerPan, dry: 0.78, reverb: 0.54, cabinet: 0.48 });
      osc.start(t);
      osc.stop(t + 0.08);
    }

    if (layers >= 2 || intensity > 0.55) {
      this.triggerNoiseTransient(ctx, now, {
        duration: 0.028,
        filterType: 'bandpass',
        frequency: 4200,
        q: 1.8,
        gain: Math.min(0.08, 0.03 + intensity * 0.04),
        pan,
        reverb: 0.45,
        cabinet: 0.5,
      });
    }
  }

  /**
   * Heavy mechanical pusher stroke dead-center clank:
   * - 'forward_stop': deeper brushed-steel cam bumper stop + chrome guide-rod resonance
   * - 'rear_stop': slightly tighter rear cam latch clank + rail return tick
   */
  public playPusherClank(stopType: PusherStrokeStopType, intensity = 0.65): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastPusherClankAt < 0.24) return;
    this.lastPusherClankAt = now;

    const clamped = Math.max(0.25, Math.min(1.0, intensity));
    const isForward = stopType === 'forward_stop';

    // 1. Dual detuned heavy steel cam/bumper body clank
    const baseFreqs = isForward ? [138, 206] : [168, 254];
    baseFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.58, now + 0.09);

      filter.type = 'lowpass';
      filter.frequency.value = isForward ? 520 : 680;

      g.gain.setValueAtTime((idx === 0 ? 0.14 : 0.07) * clamped, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (idx === 0 ? 0.11 : 0.075));

      osc.connect(filter).connect(g);
      this.routeNode(ctx, g, { dry: 0.92, reverb: 0.34, cabinet: 0.32 });
      osc.start(now);
      osc.stop(now + 0.125);
    });

    // 2. Bandpass metallic rail-stop impact burst ("clank!")
    this.triggerNoiseTransient(ctx, now, {
      duration: isForward ? 0.075 : 0.055,
      filterType: 'bandpass',
      frequency: isForward ? 840 : 1120,
      q: 4.2,
      gain: (isForward ? 0.13 : 0.10) * clamped,
      reverb: 0.36,
      cabinet: 0.42,
    });

    // 3. Subtle chrome guide-rod metallic overtone ping
    const rodPing = ctx.createOscillator();
    const rodGain = ctx.createGain();
    rodPing.type = 'sine';
    rodPing.frequency.setValueAtTime(isForward ? 1280 : 1490, now + 0.006);
    rodGain.gain.setValueAtTime(0.032 * clamped, now + 0.006);
    rodGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);
    rodPing.connect(rodGain);
    this.routeNode(ctx, rodGain, { dry: 0.72, reverb: 0.44, cabinet: 0.48 });
    rodPing.start(now + 0.006);
    rodPing.stop(now + 0.078);
  }

  public playPusherMotorPulse(intensity = 0.45): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastPusherPulseAt < 0.18) return;
    this.lastPusherPulseAt = now;

    // 1. Low-end reciprocating gearbox torque hum
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(64, now);
    osc.frequency.linearRampToValueAtTime(75, now + 0.18);
    filter.type = 'lowpass';
    filter.frequency.value = 185;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055 * intensity, now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    osc.connect(filter).connect(gain);
    this.routeNode(ctx, gain, { dry: 0.95, reverb: 0.18, cabinet: 0.12 });
    osc.start(now);
    osc.stop(now + 0.25);

    // 2. Subtle steel pusher bar scraping/engaging coins on deck
    this.triggerNoiseTransient(ctx, now + 0.015, {
      duration: 0.095,
      filterType: 'bandpass',
      frequency: 560,
      q: 3.4,
      gain: 0.055 * intensity,
      reverb: 0.3,
      cabinet: 0.36,
    });
  }

  public playPitCollect(pointValue = 1, simultaneousCount = 1, pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const heft = Math.min(1.4, 0.8 + simultaneousCount * 0.14);

    // 1. Two-stage metal pit chute clatter landing inside recessed collection tray
    const baseFreq = pointValue >= 25 ? 1180 : pointValue >= 10 ? 1360 : 1580;
    [1, 1.48, 2.22].forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, now + idx * 0.014);
      g.gain.setValueAtTime((0.16 / (idx + 1)) * heft, now + idx * 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26 + idx * 0.045);
      osc.connect(g);
      this.routeNode(ctx, g, { pan, dry: 0.82, reverb: 0.74, cabinet: 0.62 });
      osc.start(now + idx * 0.014);
      osc.stop(now + 0.32 + idx * 0.045);
    });

    this.triggerNoiseTransient(ctx, now + 0.01, {
      duration: 0.05,
      filterType: 'bandpass',
      frequency: 2400,
      q: 2.2,
      gain: 0.09 * heft,
      pan,
      reverb: 0.7,
      cabinet: 0.58,
    });

    // 2. Restrained broadcast reward chime scaled to denomination with lush studio reverb tail
    const noteFreq =
      pointValue >= 25 ? 880 : pointValue >= 10 ? 783.99 : pointValue >= 5 ? 659.25 : 523.25;
    const bell = ctx.createOscillator();
    const bellGain = ctx.createGain();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(noteFreq, now + 0.03);
    bellGain.gain.setValueAtTime(0.001, now + 0.03);
    bellGain.gain.linearRampToValueAtTime(0.15 * heft, now + 0.05);
    bellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    bell.connect(bellGain);
    this.routeNode(ctx, bellGain, { pan: pan * 0.5, dry: 0.85, reverb: 0.78, cabinet: 0.18 });
    bell.start(now + 0.03);
    bell.stop(now + 0.5);
  }

  public playScoreReveal(pointsEarned: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (pointsEarned > 0) {
      // Warm major game-show reveal triad blooming into studio stage hall reverb
      const notes =
        pointsEarned >= 25 ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const t = now + idx * 0.065;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.12, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
        osc.connect(g);
        this.routeNode(ctx, g, { dry: 0.84, reverb: 0.72, cabinet: 0.08 });
        osc.start(t);
        osc.stop(t + 0.56);
      });
    } else {
      // Calm, dignified zero-collection settle tone
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(246.94, now);
      osc.frequency.exponentialRampToValueAtTime(196, now + 0.24);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      this.routeNode(ctx, g, { dry: 0.9, reverb: 0.45, cabinet: 0.05 });
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  public handleCoinEvent(ev: CoinSimulationEvent): void {
    const pan = computeSpatialPan(ev.position?.x ?? 0);
    switch (ev.type) {
      case 'coin_released':
        this.playCoinRelease(pan);
        break;
      case 'peg_hit':
      case 'deflector_hit':
        this.playPegHit(ev.intensity, pan);
        break;
      case 'shelf_land':
        this.playShelfLand(ev.intensity, pan);
        break;
      case 'coin_clash':
        this.playCoinClash(ev.intensity, ev.simultaneousCount ?? 1, pan);
        break;
      case 'pusher_push':
        this.playPusherMotorPulse(ev.intensity);
        break;
      case 'pit_collect':
        this.playPitCollect(ev.pointValue ?? 1, ev.simultaneousCount ?? 1, pan);
        break;
      default:
        break;
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.dryBus = null;
      this.reverbSend = null;
      this.reverbReturn = null;
      this.reverbConvolver = null;
      this.cabinetSlapSend = null;
      this.noiseBuffer = null;
    }
  }
}

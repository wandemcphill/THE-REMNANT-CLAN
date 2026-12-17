import {
  isTier3GiftId,
  selectTier3VoiceClip,
  type PidginVoiceClip,
} from './pidginVoiceCatalog';

/**
 * TRC Procedural Web Audio API Sound & Nigerian Street Voice-Over Engine
 *
 * Synthesizes custom celebration sound effects for all 12 gifts & sticker interactions,
 * plus authentic Lagos DJ airhorn / crowd cheer / Gangan talking-drum sound reactions
 * and studio-mastered Nigerian en-NG Pidgin, Yoruba, Igbo & Hausa voice-overs on Tier 3 gifts.
 *
 * Features:
 * - Master GainNode volume control (0.0 – 1.0)
 * - Global mute toggle + dedicated Tier 3 Voice-Over toggle synced with TrcUserPreferences
 * - Autoplay-safe user gesture unlocking
 * - Cached Web Audio buffer playback for bundled Nigerian voice MP3s (zero overlapping clutter)
 * - Combo pitch escalation (x2, x3, ...) and escalating combo voice reactions
 */

export type GiftSoundKey =
  | 'appreciation'
  | 'handshake'
  | 'friendship'
  | 'star'
  | 'fire'
  | 'suya'
  | 'football'
  | 'talking-drum'
  | 'jollof'
  | 'celebration'
  | 'trophy'
  | 'crown';

export type StickerSoundKind = 'send' | 'favorite' | 'preview';

export interface SoundPlaybackOptions {
  muted?: boolean;
  volume?: number;
  comboIndex?: number;
  voiceOversEnabled?: boolean;
  eventId?: string;
}

export class TrcProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private voiceBufferCache = new Map<string, AudioBuffer>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeVoiceAudio: HTMLAudioElement | null = null;
  private voicePlayToken = 0;

  private enabledByUser = false;
  private globalMuted = true;
  private voiceOversEnabled = true;
  private masterVolume = 0.65;

  public unlockByUserGesture(): void {
    this.enabledByUser = true;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  public isUnlocked(): boolean {
    return this.enabledByUser;
  }

  public setMuted(muted: boolean): void {
    this.globalMuted = muted;
    if (!muted) {
      this.unlockByUserGesture();
    } else {
      this.stopActiveVoice();
    }
    this.syncMasterGain();
  }

  public isMuted(): boolean {
    return this.globalMuted;
  }

  public setVoiceOversEnabled(enabled: boolean): void {
    this.voiceOversEnabled = enabled;
    if (!enabled) {
      this.stopActiveVoice();
    }
  }

  public isVoiceOversEnabled(): boolean {
    return this.voiceOversEnabled;
  }

  public setVolume(volume: number): void {
    this.masterVolume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0.65));
    this.syncMasterGain();
    if (this.activeVoiceAudio) {
      this.activeVoiceAudio.volume = this.globalMuted ? 0 : this.masterVolume;
    }
  }

  public getVolume(): number {
    return this.masterVolume;
  }

  public syncPreferences(prefs: {
    muted: boolean;
    volume: number;
    voiceOversEnabled?: boolean;
  }): void {
    this.globalMuted = prefs.muted;
    this.masterVolume = Math.min(1, Math.max(0, prefs.volume));
    if (typeof prefs.voiceOversEnabled === 'boolean') {
      this.voiceOversEnabled = prefs.voiceOversEnabled;
    }
    if (this.globalMuted || !this.voiceOversEnabled) {
      this.stopActiveVoice();
    }
    this.syncMasterGain();
  }

  public stopActiveVoice(): void {
    this.voicePlayToken += 1;
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.activeVoiceSource = null;
    }
    if (this.activeVoiceAudio) {
      try {
        this.activeVoiceAudio.pause();
        this.activeVoiceAudio.currentTime = 0;
      } catch {
        // Ignore
      }
      this.activeVoiceAudio = null;
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.globalMuted ? 0 : this.masterVolume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.globalMuted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 1.1);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playTone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    endFreq?: number
  ): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    startOffset: number,
    duration: number,
    filterType: BiquadFilterType,
    frequency: number,
    gainPeak: number,
    q = 1.2
  ): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  /**
   * Iconic Lagos Afrobeats DJ triple-tap airhorn ("BWAAH-BWAAH-BWAAAAH!")
   */
  private playDjAirhorn(ctx: AudioContext, startOffset: number, scale: number): void {
    if (!this.masterGain) return;
    const taps = [
      { offset: 0, dur: 0.11 },
      { offset: 0.13, dur: 0.11 },
      { offset: 0.27, dur: 0.44 },
    ];
    const harmonics = [415, 523, 622, 830];

    taps.forEach(({ offset, dur }) => {
      const t0 = ctx.currentTime + startOffset + offset;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, t0);
      filter.frequency.exponentialRampToValueAtTime(1900, t0 + dur * 0.6);
      filter.Q.setValueAtTime(1.8, t0);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(Math.max(0.001, scale * 0.42), t0 + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      filter.connect(env);
      env.connect(this.masterGain!);

      harmonics.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
        osc.frequency.setValueAtTime(f * (1 + (idx - 1.5) * 0.004), t0);
        osc.frequency.exponentialRampToValueAtTime(f * 0.96, t0 + dur);
        osc.connect(filter);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      });
    });
  }

  /**
   * Stadium / Owambe Crowd Cheer & Rhythmic Clap Reaction
   */
  private playCrowdHypeCheer(ctx: AudioContext, startOffset: number, scale: number): void {
    // Filtered crowd roar swell
    this.playFilteredNoise(ctx, startOffset, 0.85, 'bandpass', 950, scale * 0.46, 0.65);
    this.playFilteredNoise(ctx, startOffset + 0.08, 0.72, 'bandpass', 2100, scale * 0.28, 0.9);
    // Syncopated Afrobeat crowd claps
    [0.06, 0.2, 0.34, 0.52, 0.68].forEach((off) => {
      this.playFilteredNoise(ctx, startOffset + off, 0.055, 'bandpass', 1650, scale * 0.44, 1.6);
    });
  }

  /**
   * Rapid Owambe Ceremonial Banknote Spray Flutter
   */
  private playOwambeCashFlutter(ctx: AudioContext, startOffset: number, scale: number): void {
    for (let i = 0; i < 6; i += 1) {
      this.playFilteredNoise(
        ctx,
        startOffset + i * 0.075,
        0.055,
        'highpass',
        2600 + i * 180,
        scale * 0.34,
        1.1
      );
    }
  }

  private resolvePlayback(options?: SoundPlaybackOptions): { canPlay: boolean; scale: number } {
    const muted = options?.muted ?? this.globalMuted;
    const vol = options?.volume ?? this.masterVolume;
    if (muted || !this.enabledByUser || vol <= 0.01) {
      return { canPlay: false, scale: 0 };
    }
    return { canPlay: true, scale: Math.min(1, Math.max(0, vol)) * 0.22 };
  }

  /**
   * Plays an authentic Nigerian en-NG street slang voice-over clip for Tier 3 gifts
   * through Web Audio API (with HTMLAudioElement fallback), synchronized with volume & mute.
   */
  public playTier3VoiceOver(
    giftId: string,
    options?: SoundPlaybackOptions
  ): PidginVoiceClip | null {
    const clip = selectTier3VoiceClip(giftId, options?.comboIndex ?? 1, options?.eventId ?? '');
    if (!clip) return null;

    const muted = options?.muted ?? this.globalMuted;
    const voiceEnabled = options?.voiceOversEnabled ?? this.voiceOversEnabled;
    const vol = options?.volume ?? this.masterVolume;

    if (muted || !voiceEnabled || !this.enabledByUser || vol <= 0.01) {
      return clip;
    }
    if (typeof window === 'undefined' || typeof fetch !== 'function') {
      return clip;
    }

    this.stopActiveVoice();
    const token = this.voicePlayToken;
    const ctx = this.ensureContext();

    if (ctx && this.masterGain) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const playDecodedBuffer = (buffer: AudioBuffer) => {
        if (token !== this.voicePlayToken || this.globalMuted || !this.voiceOversEnabled) return;
        if (!this.ctx || !this.masterGain) return;
        try {
          const src = this.ctx.createBufferSource();
          src.buffer = buffer;
          const voiceGain = this.ctx.createGain();
          // Give hypeman voice clear presence over SFX
          voiceGain.gain.value = 1.25;
          src.connect(voiceGain);
          voiceGain.connect(this.masterGain);
          src.onended = () => {
            if (this.activeVoiceSource === src) {
              this.activeVoiceSource = null;
            }
          };
          this.activeVoiceSource = src;
          // Slight 140ms lead-in so DJ airhorn/drum intro hits first, then MC speaks!
          src.start(this.ctx.currentTime + 0.14);
        } catch {
          // Ignore playback interruptions cleanly
        }
      };

      const cached = this.voiceBufferCache.get(clip.assetPath);
      if (cached) {
        playDecodedBuffer(cached);
        return clip;
      }

      void fetch(clip.assetPath)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((arr) => ctx.decodeAudioData(arr))
        .then((decoded) => {
          this.voiceBufferCache.set(clip.assetPath, decoded);
          playDecodedBuffer(decoded);
        })
        .catch(() => {
          // Fallback to HTMLAudioElement if Web Audio decode fails
          if (token !== this.voicePlayToken || this.globalMuted || !this.voiceOversEnabled) return;
          try {
            const audio = new Audio(clip.assetPath);
            audio.volume = Math.min(1, Math.max(0, vol));
            this.activeVoiceAudio = audio;
            void audio.play().catch(() => {});
          } catch {
            // Ignore in headless/restricted environments
          }
        });
    }

    return clip;
  }

  public playGiftSound(soundKey: GiftSoundKey, options?: SoundPlaybackOptions): boolean {
    const { canPlay, scale } = this.resolvePlayback(options);
    if (!canPlay) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const comboIndex = options?.comboIndex ?? 1;
    const comboBoost = comboIndex > 1 ? 1 + Math.min(6, comboIndex - 1) * 0.075 : 1;

    switch (soundKey) {
      case 'appreciation':
        this.playTone(ctx, 523.25 * comboBoost, 0, 0.26, 'sine', scale);
        this.playTone(ctx, 659.25 * comboBoost, 0.08, 0.3, 'triangle', scale * 0.85);
        this.playTone(ctx, 1046.5 * comboBoost, 0.16, 0.36, 'sine', scale * 0.65);
        break;

      case 'handshake':
        this.playTone(ctx, 195 * comboBoost, 0, 0.14, 'triangle', scale * 1.15, 110);
        this.playTone(ctx, 440 * comboBoost, 0.06, 0.22, 'sine', scale * 0.85);
        this.playTone(ctx, 554.37 * comboBoost, 0.13, 0.28, 'sine', scale * 0.7);
        break;

      case 'friendship':
        this.playTone(ctx, 440 * comboBoost, 0, 0.24, 'sine', scale * 0.9);
        this.playTone(ctx, 659.25 * comboBoost, 0.09, 0.28, 'sine', scale * 0.85);
        this.playTone(ctx, 880 * comboBoost, 0.19, 0.36, 'triangle', scale * 0.7);
        break;

      case 'star':
        [587.33, 739.99, 880, 1174.66].forEach((n, idx) => {
          this.playTone(ctx, n * comboBoost, idx * 0.055, 0.28, 'sine', scale * (0.9 - idx * 0.12));
        });
        break;

      case 'fire':
        this.playFilteredNoise(ctx, 0, 0.48, 'bandpass', 680, scale * 0.8, 0.9);
        this.playTone(ctx, 220 * comboBoost, 0.04, 0.26, 'sawtooth', scale * 0.32, 360 * comboBoost);
        this.playTone(ctx, 440 * comboBoost, 0.14, 0.32, 'triangle', scale * 0.7);
        break;

      case 'suya':
        this.playFilteredNoise(ctx, 0, 0.42, 'highpass', 3200, scale * 0.48, 0.7);
        this.playTone(ctx, 392 * comboBoost, 0.08, 0.24, 'triangle', scale * 0.75);
        this.playTone(ctx, 523.25 * comboBoost, 0.18, 0.3, 'sine', scale * 0.7);
        break;

      case 'football':
        this.playTone(ctx, 130, 0, 0.15, 'triangle', scale * 1.35, 58);
        this.playFilteredNoise(ctx, 0.06, 0.25, 'bandpass', 1400, scale * 0.55, 1.4);
        this.playTone(ctx, 523.25 * comboBoost, 0.22, 0.28, 'triangle', scale * 0.85);
        this.playTone(ctx, 783.99 * comboBoost, 0.32, 0.38, 'sine', scale * 0.8);
        break;

      case 'talking-drum':
        this.playTone(ctx, 165, 0, 0.19, 'triangle', scale * 1.4, 285);
        this.playTone(ctx, 290, 0.16, 0.16, 'triangle', scale * 1.2, 160);
        this.playTone(ctx, 180, 0.32, 0.22, 'triangle', scale * 1.35, 340);
        this.playTone(ctx, 340, 0.52, 0.24, 'sine', scale * 1.0, 210);
        break;

      // TIER 3 MEME GIFTS — Lagos DJ Sound Reactions + Nigerian Street Slang Voice-Overs!
      case 'jollof':
        this.playFilteredNoise(ctx, 0, 0.42, 'highpass', 2500, scale * 0.42);
        this.playCrowdHypeCheer(ctx, 0.18, scale * 0.75);
        [392, 440, 523.25, 659.25, 783.99].forEach((n, idx) => {
          this.playTone(
            ctx,
            n * comboBoost,
            0.04 + idx * 0.07,
            0.3,
            idx % 2 === 0 ? 'triangle' : 'sine',
            scale * 0.65
          );
        });
        break;

      case 'celebration':
        // Talking drum roll + cash spray flutter + Lagos DJ Airhorn + crowd hype!
        this.playTone(ctx, 170, 0, 0.15, 'triangle', scale * 1.15, 300);
        this.playTone(ctx, 300, 0.13, 0.14, 'triangle', scale * 1.0, 175);
        this.playOwambeCashFlutter(ctx, 0.12, scale);
        this.playDjAirhorn(ctx, 0.04, scale * 0.85);
        this.playCrowdHypeCheer(ctx, 0.22, scale * 0.85);
        break;

      case 'trophy':
        // Championship fanfare + stadium crowd roar + DJ Airhorn!
        this.playDjAirhorn(ctx, 0.02, scale * 0.9);
        this.playCrowdHypeCheer(ctx, 0.16, scale * 0.95);
        [261.63, 329.63, 392.0, 523.25].forEach((n, idx) => {
          this.playTone(ctx, n * comboBoost, idx * 0.075, 0.44, 'triangle', scale * 0.65);
        });
        break;

      case 'crown':
        // Royal fanfare + Lagos DJ Airhorn + Gangan accent + Owambe crowd roar!
        this.playDjAirhorn(ctx, 0.02, scale * 0.95);
        this.playCrowdHypeCheer(ctx, 0.2, scale * 0.9);
        [220, 329.63, 440, 659.25, 880].forEach((n, idx) => {
          this.playTone(ctx, n * comboBoost, idx * 0.085, 0.52, 'triangle', scale * 0.62);
        });
        break;
    }

    // Automatically layer authentic Nigerian street slang voice-over on Tier 3 gifts
    if (isTier3GiftId(soundKey)) {
      this.playTier3VoiceOver(soundKey, options);
    }

    return true;
  }

  public playStickerSound(
    kind: StickerSoundKind = 'send',
    options?: SoundPlaybackOptions
  ): boolean {
    const { canPlay, scale } = this.resolvePlayback(options);
    if (!canPlay) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (kind === 'send') {
      this.playTone(ctx, 380, 0, 0.085, 'sine', scale * 0.72, 740);
      this.playTone(ctx, 740, 0.055, 0.09, 'triangle', scale * 0.42, 920);
    } else if (kind === 'favorite') {
      this.playTone(ctx, 587.33, 0, 0.12, 'sine', scale * 0.58);
      this.playTone(ctx, 880, 0.065, 0.16, 'triangle', scale * 0.52);
    } else {
      this.playTone(ctx, 480, 0, 0.055, 'sine', scale * 0.34, 560);
    }

    return true;
  }

  /** Convenience alias preserved for backwards compatibility. */
  public playStickerPop(options?: SoundPlaybackOptions): boolean {
    return this.playStickerSound('send', options);
  }

  public dispose(): void {
    this.stopActiveVoice();
    this.voiceBufferCache.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }
}

export const trcSoundEngine = new TrcProceduralAudioEngine();

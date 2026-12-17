/**
 * Procedural Web Audio Engine for TRC WHOT ARENA.
 * Synthesizes crisp card dealing, slap, shuffle, talking-drum special-card stings,
 * victory fanfare, and soft Nigerian lounge ambient percussion.
 * Strictly respects browser autoplay policies and independent audio channel volumes.
 */

export interface AudioChannelSettings {
  sfxMuted: boolean;
  sfxVolume: number;
  musicMuted: boolean;
  musicVolume: number;
  adVideoMuted: boolean; // Always muted by default (Section 37)
  adVideoVolume: number;
}

const AUDIO_PREFS_KEY = 'trc_whot_audio_channels_v1';

export function loadAudioChannels(): AudioChannelSettings {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudioChannelSettings>;
        return {
          sfxMuted: Boolean(parsed.sfxMuted),
          sfxVolume: typeof parsed.sfxVolume === 'number' ? parsed.sfxVolume : 0.75,
          musicMuted: parsed.musicMuted !== undefined ? Boolean(parsed.musicMuted) : true,
          musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : 0.35,
          adVideoMuted: parsed.adVideoMuted !== undefined ? Boolean(parsed.adVideoMuted) : true,
          adVideoVolume: typeof parsed.adVideoVolume === 'number' ? parsed.adVideoVolume : 0.25,
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    sfxMuted: false,
    sfxVolume: 0.75,
    musicMuted: true,
    musicVolume: 0.35,
    adVideoMuted: true,
    adVideoVolume: 0.25,
  };
}

export class WhotSoundEngine {
  private ctx: AudioContext | null = null;
  private settings: AudioChannelSettings = loadAudioChannels();
  private musicTimer: number | null = null;
  private musicStep = 0;

  getSettings(): AudioChannelSettings {
    return { ...this.settings };
  }

  updateSettings(partial: Partial<AudioChannelSettings>): AudioChannelSettings {
    this.settings = { ...this.settings, ...partial };
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(this.settings));
      }
    } catch {
      // ignore
    }
    if (this.settings.musicMuted) {
      this.stopMusicLoop();
    } else {
      this.startMusicLoop();
    }
    return this.getSettings();
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.settings.musicMuted && this.musicTimer === null) {
      this.startMusicLoop();
    }
  }

  private getSfxGain(): number {
    if (this.settings.sfxMuted) return 0;
    return Math.max(0, Math.min(1, this.settings.sfxVolume));
  }

  playCardPlay(isSpecial = false): void {
    const vol = this.getSfxGain();
    if (vol <= 0.01) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    // Crisp card slap impulse (filtered noise burst + wooden table thump)
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isSpecial ? 'triangle' : 'sine';
    const pitchJitter = 0.94 + Math.random() * 0.12;
    osc.frequency.setValueAtTime((isSpecial ? 220 : 165) * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

    gain.gain.setValueAtTime(0.28 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    if (isSpecial) {
      this.playTalkingDrumAccent(vol);
    }
  }

  playCardDraw(): void {
    const vol = this.getSfxGain();
    if (vol <= 0.01) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.065);
    gain.gain.setValueAtTime(0.14 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playWhotFanfare(): void {
    const vol = this.getSfxGain();
    if (vol <= 0.01) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playVictoryChord(): void {
    const vol = this.getSfxGain();
    if (vol <= 0.01) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.22 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  private playTalkingDrumAccent(vol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + 0.04;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    // Signature pitch-bend talking drum motif
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(295, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.19);
    gain.gain.setValueAtTime(0.24 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private startMusicLoop(): void {
    if (typeof window === 'undefined' || this.musicTimer !== null) return;
    // Warm pentatonic Afrobeat lounge marimba pulse
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];
    this.musicTimer = window.setInterval(() => {
      if (this.settings.musicMuted || !this.ctx || this.ctx.state !== 'running') return;
      const vol = this.settings.musicVolume * 0.14;
      if (vol <= 0.005) return;
      const freq = scale[this.musicStep % scale.length];
      this.musicStep += 1;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.35);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    }, 520);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  dispose(): void {
    this.stopMusicLoop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

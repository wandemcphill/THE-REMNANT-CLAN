/**
 * Restrained broadcast television audio synthesizer using Web Audio API.
 * Honors muted state and cleans up nodes cleanly.
 */
class ArenaSoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    frequency: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    endFrequency?: number,
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    if (endFrequency) {
      osc.frequency.exponentialRampToValueAtTime(endFrequency, now + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playStepMove(isChaser = false) {
    this.playTone(isChaser ? 130 : 290, 0.14, 'triangle', 0.06, isChaser ? 95 : 340);
  }

  playLockIn(isChaser = false) {
    this.playTone(isChaser ? 185 : 392, 0.18, 'sine', 0.08);
    setTimeout(() => {
      this.playTone(isChaser ? 147 : 523.25, 0.24, 'triangle', 0.07);
    }, 90);
  }

  playCountdownTick(step: number) {
    this.playTone(step <= 1 ? 660 : 440, 0.12, 'sine', 0.07);
  }

  playRevealOutcome(type: 'CAUGHT' | 'MISDIRECTED' | 'SAFE_ESCAPED' | 'CONTINUES') {
    if (type === 'CAUGHT') {
      this.playTone(150, 0.45, 'sawtooth', 0.06, 72);
    } else if (type === 'SAFE_ESCAPED') {
      this.playTone(523.25, 0.22, 'triangle', 0.08);
      setTimeout(() => this.playTone(659.25, 0.22, 'triangle', 0.08), 110);
      setTimeout(() => this.playTone(783.99, 0.36, 'sine', 0.09), 220);
    } else if (type === 'MISDIRECTED') {
      this.playTone(320, 0.24, 'triangle', 0.07, 460);
    } else {
      this.playTone(349.23, 0.24, 'sine', 0.07);
    }
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const arenaSound = new ArenaSoundEngine();

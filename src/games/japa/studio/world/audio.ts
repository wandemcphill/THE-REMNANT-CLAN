export interface WeatherAmbienceInput {
  rainIntensity: number;
  stormIntensity: number;
  fogIntensity: number;
  heatHazeIntensity: number;
  windGust: number;
  isIndoors: boolean;
}

export class JapaAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterVolume = 0.75;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  // Shared procedural pink/white noise buffer for weather soundscapes
  private noiseBuffer: AudioBuffer | null = null;

  // 1. Tropical rainstorm + monsoon wind layer
  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private stormWindSource: AudioBufferSourceNode | null = null;
  private stormWindFilter: BiquadFilterNode | null = null;
  private stormWindGain: GainNode | null = null;

  // 2. London fog damp river-breeze + subtle low atmospheric hum
  private fogSource: AudioBufferSourceNode | null = null;
  private fogFilter: BiquadFilterNode | null = null;
  private fogGain: GainNode | null = null;
  private fogHumOsc: OscillatorNode | null = null;
  private fogHumGain: GainNode | null = null;

  // 3. Atlanta heat haze warm breeze + rhythmic summer cicada chorus
  private heatCicadaOsc: OscillatorNode | null = null;
  private heatCicadaLfo: OscillatorNode | null = null;
  private heatCicadaLfoGain: GainNode | null = null;
  private heatCicadaFilter: BiquadFilterNode | null = null;
  private heatCicadaGain: GainNode | null = null;
  private heatBreezeSource: AudioBufferSourceNode | null = null;
  private heatBreezeFilter: BiquadFilterNode | null = null;
  private heatBreezeGain: GainNode | null = null;

  private stepCooldown = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.floor(ctx.sampleRate * 3);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.09) * 0.45;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopEngine();
      this.stopWeatherAmbience();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMasterVolume(volume01: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume01));
    if (this.masterVolume <= 0.001) {
      this.stopEngine();
      this.stopWeatherAmbience();
    }
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  playFootstep(running: boolean, indoors: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now < this.stepCooldown) return;
    this.stepCooldown = now + (running ? 0.24 : 0.38);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = indoors ? 135 : 98;
    const pitchJitter = 0.92 + Math.random() * 0.16;
    osc.frequency.setValueAtTime(baseFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);

    const vol = (running ? 0.065 : 0.04) * this.masterVolume;
    if (vol <= 0.0005) return;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playInteractCue(kind: 'door' | 'furniture' | 'vehicle' | 'city'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'vehicle' ? 'sawtooth' : 'sine';

    if (kind === 'door') {
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.09);
    } else if (kind === 'vehicle') {
      osc.frequency.setValueAtTime(95, now);
      osc.frequency.exponentialRampToValueAtTime(165, now + 0.14);
    } else if (kind === 'city') {
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.18);
    } else {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.07);
    }

    const cueVol = 0.06 * this.masterVolume;
    if (cueVol <= 0.0005) return;
    gain.gain.setValueAtTime(cueVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Procedural rolling tropical thunder rumble triggered shortly after sheet-lightning strikes.
   * Only plays if the AudioContext is already unlocked by a user gesture.
   */
  playThunderRumble(intensity: number, isIndoors: boolean): void {
    if (this.muted || this.masterVolume <= 0.001) return;
    if (!this.ctx || this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime + 0.18;
    const buffer = this.ensureNoiseBuffer(ctx);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isIndoors ? 110 : 185, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + 2.4);

    const gain = ctx.createGain();
    const peak = Math.max(0.01, intensity * (isIndoors ? 0.025 : 0.068) * this.masterVolume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(peak * 0.42, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 2.7);
  }

  updateEngine(active: boolean, baseHz: number, speedRatio: number): void {
    if (!active || this.muted) {
      this.stopEngine();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.engineOsc) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      gain.gain.value = 0.035;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      this.engineOsc = osc;
      this.engineFilter = filter;
      this.engineGain = gain;
    }

    const now = ctx.currentTime;
    const targetFreq = baseHz * (1 + Math.min(1.6, speedRatio * 1.45));
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(180 + speedRatio * 420, now, 0.06);
    this.engineGain?.gain.setTargetAtTime(
      (0.025 + speedRatio * 0.035) * this.masterVolume,
      now,
      0.08,
    );
  }

  stopEngine(): void {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // already stopped
      }
      this.engineOsc = null;
      this.engineFilter = null;
      this.engineGain = null;
    }
  }

  /**
   * Coordinates procedural atmospheric audio layers for:
   * - Lagos Tropical Rainstorm (rainfall patter + gusting monsoon wind)
   * - London Fog (cool damp air drift + hushed distant Thames harmonic hum)
   * - Atlanta Heat Haze (warm sunlit breeze + subtle rhythmic summer cicada shimmer)
   */
  updateWeatherAmbience(input: WeatherAmbienceInput): void {
    if (this.muted || this.masterVolume <= 0.001) {
      this.stopWeatherAmbience();
      return;
    }
    // Only start ambient beds once an AudioContext has been unlocked by a user gesture
    if (!this.ctx || this.ctx.state !== 'running') {
      return;
    }

    this.updateRainLayer(input.rainIntensity, input.stormIntensity, input.windGust, input.isIndoors);
    this.updateFogLayer(input.fogIntensity, input.windGust, input.isIndoors);
    this.updateHeatHazeLayer(input.heatHazeIntensity, input.isIndoors);
  }

  /** Backwards-compatible wrapper for rain-only callers */
  updateRainAmbience(rainIntensity: number, isIndoors: boolean): void {
    this.updateWeatherAmbience({
      rainIntensity,
      stormIntensity: rainIntensity,
      fogIntensity: 0,
      heatHazeIntensity: 0,
      windGust: 0,
      isIndoors,
    });
  }

  private updateRainLayer(
    rainIntensity: number,
    stormIntensity: number,
    windGust: number,
    isIndoors: boolean,
  ): void {
    if (rainIntensity <= 0.02 || !this.ctx) {
      this.stopRainLayer();
      return;
    }
    const ctx = this.ctx;
    const buffer = this.ensureNoiseBuffer(ctx);

    if (!this.rainSource) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = isIndoors ? 420 : 1080;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.rainSource = source;
      this.rainFilter = filter;
      this.rainGain = gain;
    }

    if (!this.stormWindSource) {
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 280;
      windFilter.Q.value = 1.8;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.0001;

      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      windSrc.start();

      this.stormWindSource = windSrc;
      this.stormWindFilter = windFilter;
      this.stormWindGain = windGain;
    }

    const now = ctx.currentTime;
    const targetFreq = isIndoors ? 420 : 980 + stormIntensity * 340;
    const targetGain =
      rainIntensity * (1 + stormIntensity * 0.35) * (isIndoors ? 0.015 : 0.042) * this.masterVolume;
    this.rainFilter?.frequency.setTargetAtTime(targetFreq, now, 0.2);
    this.rainGain?.gain.setTargetAtTime(targetGain, now, 0.22);

    const gustMod = 0.72 + Math.max(0, windGust) * 0.55;
    const windFreq = isIndoors ? 160 : 240 + Math.max(0, windGust) * 190;
    const windVol =
      stormIntensity * gustMod * (isIndoors ? 0.009 : 0.026) * this.masterVolume;
    this.stormWindFilter?.frequency.setTargetAtTime(windFreq, now, 0.25);
    this.stormWindGain?.gain.setTargetAtTime(windVol, now, 0.25);
  }

  private updateFogLayer(fogIntensity: number, windGust: number, isIndoors: boolean): void {
    if (fogIntensity <= 0.02 || !this.ctx) {
      this.stopFogLayer();
      return;
    }
    const ctx = this.ctx;
    const buffer = this.ensureNoiseBuffer(ctx);

    if (!this.fogSource) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 310;
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.fogSource = source;
      this.fogFilter = filter;
      this.fogGain = gain;
    }

    if (!this.fogHumOsc) {
      // Subtle low distant river-corridor harmonic hum evoking foggy Thames morning stillness
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 82.4;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      this.fogHumOsc = osc;
      this.fogHumGain = gain;
    }

    const now = ctx.currentTime;
    const targetFreq = (isIndoors ? 190 : 300) + windGust * 35;
    const targetGain = fogIntensity * (isIndoors ? 0.006 : 0.022) * this.masterVolume;
    this.fogFilter?.frequency.setTargetAtTime(Math.max(120, targetFreq), now, 0.3);
    this.fogGain?.gain.setTargetAtTime(targetGain, now, 0.35);

    const humPulse = 0.65 + 0.35 * Math.max(0, windGust);
    const humVol = fogIntensity * humPulse * (isIndoors ? 0.0015 : 0.0055) * this.masterVolume;
    this.fogHumGain?.gain.setTargetAtTime(humVol, now, 0.4);
  }

  private updateHeatHazeLayer(heatHazeIntensity: number, isIndoors: boolean): void {
    if (heatHazeIntensity <= 0.02 || !this.ctx) {
      this.stopHeatHazeLayer();
      return;
    }
    const ctx = this.ctx;
    const buffer = this.ensureNoiseBuffer(ctx);

    if (!this.heatBreezeSource) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 640;
      filter.Q.value = 0.9;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.heatBreezeSource = source;
      this.heatBreezeFilter = filter;
      this.heatBreezeGain = gain;
    }

    if (!this.heatCicadaOsc) {
      // Gentle rhythmic Georgia summer cicada shimmer chorus
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 3920;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 14.5;

      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 180;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 4050;
      filter.Q.value = 4.5;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      lfo.start();

      this.heatCicadaOsc = osc;
      this.heatCicadaLfo = lfo;
      this.heatCicadaLfoGain = lfoGain;
      this.heatCicadaFilter = filter;
      this.heatCicadaGain = gain;
    }

    const now = ctx.currentTime;
    const breezeVol = heatHazeIntensity * (isIndoors ? 0.004 : 0.015) * this.masterVolume;
    this.heatBreezeFilter?.frequency.setTargetAtTime(isIndoors ? 340 : 680, now, 0.3);
    this.heatBreezeGain?.gain.setTargetAtTime(breezeVol, now, 0.3);

    const cicadaVol = heatHazeIntensity * (isIndoors ? 0.0008 : 0.0052) * this.masterVolume;
    this.heatCicadaGain?.gain.setTargetAtTime(cicadaVol, now, 0.35);
  }

  private stopRainLayer(): void {
    if (this.rainSource) {
      try {
        this.rainSource.stop();
        this.rainSource.disconnect();
      } catch {
        // already stopped
      }
      this.rainSource = null;
      this.rainFilter = null;
      this.rainGain = null;
    }
    if (this.stormWindSource) {
      try {
        this.stormWindSource.stop();
        this.stormWindSource.disconnect();
      } catch {
        // already stopped
      }
      this.stormWindSource = null;
      this.stormWindFilter = null;
      this.stormWindGain = null;
    }
  }

  private stopFogLayer(): void {
    if (this.fogSource) {
      try {
        this.fogSource.stop();
        this.fogSource.disconnect();
      } catch {
        // already stopped
      }
      this.fogSource = null;
      this.fogFilter = null;
      this.fogGain = null;
    }
    if (this.fogHumOsc) {
      try {
        this.fogHumOsc.stop();
        this.fogHumOsc.disconnect();
      } catch {
        // already stopped
      }
      this.fogHumOsc = null;
      this.fogHumGain = null;
    }
  }

  private stopHeatHazeLayer(): void {
    if (this.heatBreezeSource) {
      try {
        this.heatBreezeSource.stop();
        this.heatBreezeSource.disconnect();
      } catch {
        // already stopped
      }
      this.heatBreezeSource = null;
      this.heatBreezeFilter = null;
      this.heatBreezeGain = null;
    }
    if (this.heatCicadaOsc) {
      try {
        this.heatCicadaOsc.stop();
        this.heatCicadaOsc.disconnect();
      } catch {
        // already stopped
      }
      this.heatCicadaOsc = null;
      this.heatCicadaFilter = null;
      this.heatCicadaGain = null;
    }
    if (this.heatCicadaLfo) {
      try {
        this.heatCicadaLfo.stop();
        this.heatCicadaLfo.disconnect();
      } catch {
        // already stopped
      }
      this.heatCicadaLfo = null;
      this.heatCicadaLfoGain = null;
    }
  }

  stopRainAmbience(): void {
    this.stopRainLayer();
  }

  stopWeatherAmbience(): void {
    this.stopRainLayer();
    this.stopFogLayer();
    this.stopHeatHazeLayer();
  }

  dispose(): void {
    this.stopEngine();
    this.stopWeatherAmbience();
    this.noiseBuffer = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

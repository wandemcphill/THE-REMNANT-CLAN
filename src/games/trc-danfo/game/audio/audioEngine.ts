/**
 * TRC Danfo — Procedural Web Audio Lagos Soundscape Engine
 *
 * Synthesizes authentic vehicle-specific engines (2-stroke Keke buzz, 4-cyl Korope hum,
 * diesel Danfo/Transit rumble), dual-tone Lagos horn, rain & thunder ambience,
 * fare coin chime, collision thud, and volume controls — 100% zero external audio files.
 */

import type { GameSettings, VehicleClassId, WeatherType } from '../../types';

export class LagosAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rainNoiseNode: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private roadNoiseNode: AudioBufferSourceNode | null = null;
  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private settings: GameSettings;
  private unlocked = false;

  constructor(settings: GameSettings) {
    this.settings = { ...settings };
  }

  public unlock() {
    if (this.unlocked || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      // Engine synth loop
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 280;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 28;

      this.engineOsc.connect(engineFilter);
      this.engineSubOsc.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc.start();
      this.engineSubOsc.start();

      // Continuous rain noise buffer
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const out = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        out[i] = Math.random() * 2 - 1;
      }
      this.rainNoiseNode = this.ctx.createBufferSource();
      this.rainNoiseNode.buffer = noiseBuffer;
      this.rainNoiseNode.loop = true;

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1150;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;

      this.rainNoiseNode.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      this.rainNoiseNode.start();

      // Speed-scaled tyre / tarmac road roll noise (louder hiss on wet asphalt)
      this.roadNoiseNode = this.ctx.createBufferSource();
      this.roadNoiseNode.buffer = noiseBuffer;
      this.roadNoiseNode.loop = true;
      this.roadFilter = this.ctx.createBiquadFilter();
      this.roadFilter.type = 'lowpass';
      this.roadFilter.frequency.value = 340;
      this.roadGain = this.ctx.createGain();
      this.roadGain.gain.value = 0;
      this.roadNoiseNode.connect(this.roadFilter);
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.masterGain);
      this.roadNoiseNode.start();

      this.unlocked = true;
    } catch {
      // Headless or restricted audio environment
    }
  }

  public updateSettings(next: GameSettings) {
    this.settings = { ...next };
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        next.muted ? 0 : next.masterVolume,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public updateContinuous(params: {
    engineRunning: boolean;
    rpmRatio: number;
    vehicleClass: VehicleClassId;
    weather: WeatherType;
    paused: boolean;
  }) {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.rainGain) {
      return;
    }
    const now = this.ctx.currentTime;

    if (params.paused || this.settings.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.rainGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    // Distinct acoustic pitch per vehicle class
    const baseHz =
      params.vehicleClass === 'keke_napep'
        ? 84 // 2-stroke tricycle buzz
        : params.vehicleClass === 'white_korope'
          ? 64
          : params.vehicleClass === 'yellow_danfo'
            ? 46 // Throaty diesel Danfo
            : 36; // Heavy mass transit bus

    const targetHz = baseHz + params.rpmRatio * baseHz * 1.65;
    this.engineOsc.frequency.setTargetAtTime(targetHz, now, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(targetHz * 0.5, now, 0.06);

    const targetEngineVol = params.engineRunning
      ? (0.045 + params.rpmRatio * 0.085) * this.settings.engineVolume
      : 0;
    this.engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.08);

    const targetRainVol =
      params.weather === 'heavy_rain'
        ? 0.14 * this.settings.ambientVolume
        : params.weather === 'light_rain'
          ? 0.06 * this.settings.ambientVolume
          : 0;
    this.rainGain.gain.setTargetAtTime(targetRainVol, now, 0.2);

    if (this.roadGain && this.roadFilter) {
      const wetRoad = params.weather === 'heavy_rain' || params.weather === 'light_rain';
      const rollRatio = Math.min(1, Math.max(0, params.rpmRatio));
      this.roadFilter.frequency.setTargetAtTime(wetRoad ? 920 : 360, now, 0.15);
      this.roadGain.gain.setTargetAtTime(
        params.engineRunning ? rollRatio * (wetRoad ? 0.07 : 0.035) * this.settings.ambientVolume : 0,
        now,
        0.12,
      );
    }
  }

  public playIndicatorTick(on: boolean) {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 920 : 680, now);
    gain.gain.setValueAtTime(0.03 * this.settings.ambientVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.035);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playDistantHorn() {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.025 * this.settings.ambientVolume, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playHorn(vehicleClass: VehicleClassId) {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const f1 = vehicleClass === 'keke_napep' ? 540 : vehicleClass === 'lagos_transit' ? 240 : 370;
    const f2 = vehicleClass === 'keke_napep' ? 680 : vehicleClass === 'lagos_transit' ? 302 : 465;

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(f1, now);
    osc2.frequency.setValueAtTime(f2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16 * this.settings.ambientVolume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.36);
    osc2.stop(now + 0.36);
  }

  public playFareChime() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.07);
    gain.gain.setValueAtTime(0.12 * this.settings.uiVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /**
   * Layered mechanical ticket punch + crisp paper rip + Naira fare register chime.
   */
  public playTicketIssue() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const uiVol = Math.max(0.05, this.settings.uiVolume);
    const pitchJitter = 0.96 + Math.random() * 0.08;

    // 1. Metallic ticket punch click
    const punchOsc = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punchOsc.type = 'square';
    punchOsc.frequency.setValueAtTime(1650 * pitchJitter, now);
    punchOsc.frequency.exponentialRampToValueAtTime(420, now + 0.032);
    punchGain.gain.setValueAtTime(0.11 * uiVol, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    punchOsc.connect(punchGain);
    punchGain.connect(this.masterGain);
    punchOsc.start(now);
    punchOsc.stop(now + 0.042);

    // 2. Crisp paper tear noise sweep (delayed 35ms)
    const tearLen = Math.floor(this.ctx.sampleRate * 0.11);
    const tearBuf = this.ctx.createBuffer(1, tearLen, this.ctx.sampleRate);
    const tearData = tearBuf.getChannelData(0);
    for (let i = 0; i < tearLen; i++) {
      const env = Math.sin((i / tearLen) * Math.PI);
      tearData[i] = (Math.random() * 2 - 1) * env;
    }
    const tearSrc = this.ctx.createBufferSource();
    tearSrc.buffer = tearBuf;
    const tearFilter = this.ctx.createBiquadFilter();
    tearFilter.type = 'bandpass';
    tearFilter.Q.value = 1.8;
    tearFilter.frequency.setValueAtTime(2600 * pitchJitter, now + 0.035);
    tearFilter.frequency.exponentialRampToValueAtTime(1050, now + 0.14);
    const tearGain = this.ctx.createGain();
    tearGain.gain.setValueAtTime(0.16 * uiVol, now + 0.035);
    tearGain.gain.exponentialRampToValueAtTime(0.001, now + 0.145);
    tearSrc.connect(tearFilter);
    tearFilter.connect(tearGain);
    tearGain.connect(this.masterGain);
    tearSrc.start(now + 0.035);

    // 3. Warm 3-note Lagos fare chime (delayed 110ms)
    const notes = [659.25, 880, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + 0.11 + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * pitchJitter, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11 * uiVol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  /** Metallic coins + crisp Naira note rustle when handing back change. */
  public playChangeCoins() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const uiVol = Math.max(0.05, this.settings.uiVolume);
    const clinkFreqs = [2580, 3240, 2890, 3620];
    clinkFreqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.038;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * (0.97 + Math.random() * 0.06), t);
      gain.gain.setValueAtTime(0.075 * uiVol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  /** Authentic commercial bus sliding door rail rattle + latch clunk. */
  public playDoorSlide(opening = true) {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.05, this.settings.ambientVolume);

    const len = Math.floor(this.ctx.sampleRate * 0.26);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i * 0.04));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(opening ? 380 : 620, now);
    filter.frequency.linearRampToValueAtTime(opening ? 720 : 280, now + 0.24);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.09 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    // Metallic latch clunk
    const latchOsc = this.ctx.createOscillator();
    const latchGain = this.ctx.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(opening ? 190 : 140, now + 0.22);
    latchOsc.frequency.exponentialRampToValueAtTime(62, now + 0.31);
    latchGain.gain.setValueAtTime(0.14 * vol, now + 0.22);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    latchOsc.connect(latchGain);
    latchGain.connect(this.masterGain);
    latchOsc.start(now + 0.22);
    latchOsc.stop(now + 0.33);
  }

  /** Energetic Lagos conductor bus-park route callout whistle/attention motif. */
  public playConductorShout() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, this.settings.dialogueVolume);
    const syllables = [
      { start: 0, dur: 0.11, f0: 440, f1: 587 },
      { start: 0.14, dur: 0.15, f0: 523, f1: 659 },
    ];
    for (const syl of syllables) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(syl.f0, now + syl.start);
      osc.frequency.exponentialRampToValueAtTime(syl.f1, now + syl.start + syl.dur);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150, now + syl.start);
      filter.Q.value = 2.4;
      gain.gain.setValueAtTime(0.001, now + syl.start);
      gain.gain.linearRampToValueAtTime(0.13 * vol, now + syl.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + syl.start + syl.dur + 0.03);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + syl.start);
      osc.stop(now + syl.start + syl.dur + 0.04);
    }
  }

  /**
   * Procedural passenger crowd reaction soundscapes:
   * - `boarding_chatter`: layered multi-voice bus-stop commuter chatter + shuffling
   * - `cheer` / `grateful`: uplifting crowd appreciation + rhythmic applause claps
   * - `banter`: playful call-and-response cabin banter
   * - `grumble`: low descending dissatisfied crowd murmur
   * - `protest`: agitated multi-voice cabin uproar + rhythmic body-panel knocks
   */
  public playCrowdReaction(
    kind: 'boarding_chatter' | 'cheer' | 'grateful' | 'banter' | 'grumble' | 'protest',
  ) {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, this.settings.dialogueVolume);

    const spawnFormantVoice = (
      startOffset: number,
      duration: number,
      baseFreq: number,
      endFreq: number,
      formantHz: number,
      amp: number,
    ) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + startOffset;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.linearRampToValueAtTime(endFreq, t + duration);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(formantHz, t);
      filter.Q.value = 3.6;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(amp * vol, t + Math.min(0.04, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    };

    const spawnClapBurst = (startOffset: number, amp: number) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + startOffset;
      const len = Math.floor(this.ctx.sampleRate * 0.045);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1450 + Math.random() * 500;
      filter.Q.value = 1.6;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(amp * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
    };

    if (kind === 'cheer' || kind === 'grateful') {
      // Warm ascending multi-voice crowd approval + soft applause claps
      spawnFormantVoice(0.0, 0.24, 240, 330, 820, 0.09);
      spawnFormantVoice(0.05, 0.28, 320, 420, 1250, 0.085);
      spawnFormantVoice(0.1, 0.26, 280, 370, 980, 0.075);
      if (kind === 'cheer') {
        spawnClapBurst(0.04, 0.11);
        spawnClapBurst(0.11, 0.13);
        spawnClapBurst(0.19, 0.1);
        spawnClapBurst(0.26, 0.08);
      }
      return;
    }

    if (kind === 'boarding_chatter') {
      // Bustling multi-commuter bus-stop voices overlapping naturally
      spawnFormantVoice(0.0, 0.18, 210, 245, 760, 0.07);
      spawnFormantVoice(0.08, 0.22, 315, 290, 1320, 0.065);
      spawnFormantVoice(0.15, 0.2, 185, 220, 680, 0.07);
      spawnFormantVoice(0.22, 0.19, 340, 375, 1420, 0.06);
      return;
    }

    if (kind === 'banter') {
      // Two lively conversational vocal glides
      spawnFormantVoice(0.0, 0.15, 270, 355, 1080, 0.085);
      spawnFormantVoice(0.16, 0.18, 340, 265, 920, 0.08);
      return;
    }

    if (kind === 'grumble') {
      // Low descending dissatisfied murmur across 3 voices
      spawnFormantVoice(0.0, 0.34, 215, 152, 540, 0.11);
      spawnFormantVoice(0.06, 0.36, 178, 132, 460, 0.1);
      spawnFormantVoice(0.12, 0.3, 255, 195, 640, 0.085);
      return;
    }

    // 'protest': Urgent overlapping cabin uproar + angry taps
    spawnFormantVoice(0.0, 0.32, 220, 295, 780, 0.13);
    spawnFormantVoice(0.05, 0.34, 248, 325, 980, 0.12);
    spawnFormantVoice(0.12, 0.35, 185, 240, 620, 0.12);
    spawnFormantVoice(0.22, 0.28, 310, 230, 1120, 0.11);
    spawnClapBurst(0.09, 0.14);
    spawnClapBurst(0.24, 0.15);
  }

  /** Pneumatic impact wrench bursts + metallic ratchet clicks during bay servicing. */
  public playMechanicWrench() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, this.settings.ambientVolume);

    // Three pneumatic impact-gun rattle bursts
    const bursts = [0.0, 0.2, 0.42];
    for (const offset of bursts) {
      for (let pulse = 0; pulse < 4; pulse++) {
        const t = now + offset + pulse * 0.028;
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(620 + pulse * 45, t);
        osc.frequency.exponentialRampToValueAtTime(190, t + 0.022);
        filter.type = 'bandpass';
        filter.frequency.value = 1450;
        filter.Q.value = 2.6;
        gain.gain.setValueAtTime(0.14 * vol, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.028);
      }
    }

    // Metallic spanner clink on lift drop
    const clinkOsc = this.ctx.createOscillator();
    const clinkGain = this.ctx.createGain();
    clinkOsc.type = 'triangle';
    clinkOsc.frequency.setValueAtTime(2180, now + 0.56);
    clinkOsc.frequency.exponentialRampToValueAtTime(1320, now + 0.66);
    clinkGain.gain.setValueAtTime(0.09 * vol, now + 0.56);
    clinkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    clinkOsc.connect(clinkGain);
    clinkGain.connect(this.masterGain);
    clinkOsc.start(now + 0.56);
    clinkOsc.stop(now + 0.7);
  }

  /** Healthy starter crank + smooth engine rev confirmation after mechanic service completes. */
  public playEngineRevTune() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, this.settings.engineVolume);

    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    sub.type = 'triangle';
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.linearRampToValueAtTime(920, now + 0.24);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.62);

    osc.frequency.setValueAtTime(62, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(76, now + 0.62);
    sub.frequency.setValueAtTime(31, now);
    sub.frequency.exponentialRampToValueAtTime(88, now + 0.24);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.62);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14 * vol, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.68);
    sub.stop(now + 0.68);
  }

  /** Rhythmic fuel pump glug + metallic auto-shutoff nozzle click. */
  public playFuelPumpGlug() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, this.settings.uiVolume);

    // Liquid glug pulses
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240 + i * 32, t);
      osc.frequency.exponentialRampToValueAtTime(480 + i * 40, t + 0.065);
      gain.gain.setValueAtTime(0.095 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.072);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.08);
    }

    // Nozzle latch click
    const click = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(1420, now + 0.36);
    click.frequency.exponentialRampToValueAtTime(420, now + 0.4);
    clickGain.gain.setValueAtTime(0.11 * vol, now + 0.36);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.41);
    click.connect(clickGain);
    clickGain.connect(this.masterGain);
    click.start(now + 0.36);
    click.stop(now + 0.42);
  }

  /** Crisp dual-pulse dashboard low-fuel reserve indicator chime. */
  public playLowFuelWarningBeep() {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.05, this.settings.uiVolume);

    [0, 0.16].forEach((off) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + off;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, t);
      gain.gain.setValueAtTime(0.09 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playCollisionThud(intensity = 0.6) {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    gain.gain.setValueAtTime(Math.min(0.28, intensity * 0.18) * this.settings.ambientVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public dispose() {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.rainNoiseNode?.stop();
      this.roadNoiseNode?.stop();
      this.ctx?.close();
    } catch {
      // Already closed
    }
    this.ctx = null;
    this.unlocked = false;
  }
}

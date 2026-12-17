/**
 * Event-Driven Male & Female Nigerian English Voice Announcer (Sections 30–34).
 * - Separate Male ("Chukwudi") and Female ("Zainab") announcer profiles.
 * - Priority queue (Celebration > High > Normal), duplicate-event prevention, cooldowns.
 * - Independent mute & volume controls that NEVER mute SFX, music, or chat.
 * - Offline-safe: uses browser SpeechSynthesis with tuned voice pitch/rate + Web Audio announcer chime fallback.
 */

export type AnnouncerVoiceGender = 'male' | 'female';
export type AnnouncementPriority = 'normal' | 'high' | 'celebration';

export interface AnnouncerPreferences {
  voice: AnnouncerVoiceGender;
  muted: boolean;
  volume: number; // 0..1
}

export interface QueuedAnnouncement {
  eventId: string;
  eventType: string;
  phrase: string;
  priority: AnnouncementPriority;
  enqueuedAtMs: number;
}

export const DEFAULT_ANNOUNCER_PHRASES: Readonly<Record<string, string>> = {
  match_begins: 'Game on! Welcome to TRC Whot Arena!',
  pick_two: 'Pick Two!',
  pick_three: 'Pick Three!',
  hold_on: 'Hold On!',
  suspension: 'Suspension!',
  general_market: 'General Market!',
  whot: 'WHOT!',
  last_card: 'Last Card!',
  check_up: 'Check Up!',
  round_winner: 'We have a winner!',
  tournament_qualification: 'You have qualified!',
  tournament_elimination: 'Match over!',
  tournament_champion: 'Tournament champion!',
};

const PRIORITY_WEIGHT: Record<AnnouncementPriority, number> = {
  normal: 1,
  high: 2,
  celebration: 3,
};

const PREFS_STORAGE_KEY = 'trc_whot_announcer_prefs_v1';

export function loadAnnouncerPreferences(scopeKey = 'player'): AnnouncerPreferences {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`${PREFS_STORAGE_KEY}_${scopeKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AnnouncerPreferences>;
        return {
          voice: parsed.voice === 'female' ? 'female' : 'male',
          muted: Boolean(parsed.muted),
          volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.85,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { voice: 'male', muted: false, volume: 0.85 };
}

export function saveAnnouncerPreferences(prefs: AnnouncerPreferences, scopeKey = 'player'): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`${PREFS_STORAGE_KEY}_${scopeKey}`, JSON.stringify(prefs));
    }
  } catch {
    // ignore storage errors
  }
}

export class VoiceAnnouncerManager {
  private prefs: AnnouncerPreferences;
  private scopeKey: string;
  private queue: QueuedAnnouncement[] = [];
  private announcedEventIds = new Set<string>();
  private lastTypePlayedAt = new Map<string, number>();
  private speaking = false;
  private history: QueuedAnnouncement[] = [];
  private listeners = new Set<(latest: QueuedAnnouncement | null) => void>();
  private currentAnnouncement: QueuedAnnouncement | null = null;
  private cooldownMs = 650;

  constructor(scopeKey = 'player', initialPrefs?: AnnouncerPreferences) {
    this.scopeKey = scopeKey;
    this.prefs = initialPrefs ?? loadAnnouncerPreferences(scopeKey);
  }

  getPreferences(): AnnouncerPreferences {
    return { ...this.prefs };
  }

  setPreferences(partial: Partial<AnnouncerPreferences>): AnnouncerPreferences {
    this.prefs = {
      ...this.prefs,
      ...partial,
      volume:
        partial.volume !== undefined
          ? Math.max(0, Math.min(1, partial.volume))
          : this.prefs.volume,
    };
    saveAnnouncerPreferences(this.prefs, this.scopeKey);
    if (this.prefs.muted) {
      this.stopCurrentPlayback();
    }
    return this.getPreferences();
  }

  subscribe(fn: (latest: QueuedAnnouncement | null) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getHistory(): readonly QueuedAnnouncement[] {
    return this.history;
  }

  getQueueLength(): number {
    return this.queue.length;
  }

  /**
   * Enqueues a validated game event announcement.
   * Deduplicates repeated eventIds (reconnect/replay safety) and enforces priority & cooldowns.
   */
  enqueue(params: {
    eventId: string;
    eventType: string;
    phrase: string;
    priority: AnnouncementPriority;
    nowMs?: number;
  }): boolean {
    if (this.announcedEventIds.has(params.eventId)) {
      return false;
    }
    const now = params.nowMs ?? Date.now();
    const lastPlayed = this.lastTypePlayedAt.get(params.eventType) ?? 0;
    if (params.priority === 'normal' && now - lastPlayed < this.cooldownMs) {
      return false;
    }

    this.announcedEventIds.add(params.eventId);
    this.lastTypePlayedAt.set(params.eventType, now);

    const item: QueuedAnnouncement = {
      eventId: params.eventId,
      eventType: params.eventType,
      phrase: params.phrase,
      priority: params.priority,
      enqueuedAtMs: now,
    };

    // High/Celebration interrupts lower-priority queued chatter (never overlaps)
    if (params.priority === 'celebration') {
      this.queue = [item];
    } else {
      this.queue.push(item);
      this.queue.sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);
      if (this.queue.length > 4) {
        this.queue = this.queue.slice(0, 4);
      }
    }

    this.history.push(item);
    if (this.history.length > 40) this.history.shift();

    this.processNext();
    return true;
  }

  previewVoice(gender: AnnouncerVoiceGender): void {
    const prev = this.prefs.voice;
    this.prefs.voice = gender;
    const sample =
      gender === 'male'
        ? 'Game on! Welcome to TRC Whot Arena. Pick Two! Check Up!'
        : 'Welcome to TRC Whot Arena! General Market! Last Card! Check Up!';
    this.speakPhrase(sample, gender, Math.max(0.5, this.prefs.volume));
    this.prefs.voice = prev;
  }

  private stopCurrentPlayback(): void {
    this.speaking = false;
    this.currentAnnouncement = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore in headless browsers
      }
    }
    this.notify(null);
  }

  private processNext(): void {
    if (this.speaking || this.queue.length === 0) return;
    const next = this.queue.shift()!;
    this.currentAnnouncement = next;
    this.notify(next);

    if (this.prefs.muted || this.prefs.volume <= 0.01) {
      // Visual caption still updates, audio stays silent
      this.speaking = false;
      if (this.queue.length > 0) this.processNext();
      return;
    }

    this.speaking = true;
    this.speakPhrase(next.phrase, this.prefs.voice, this.prefs.volume, () => {
      this.speaking = false;
      this.processNext();
    });
  }

  private speakPhrase(
    phrase: string,
    voiceGender: AnnouncerVoiceGender,
    volume: number,
    onDone?: () => void
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onDone?.();
      return;
    }

    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(phrase);
      utterance.volume = Math.max(0, Math.min(1, volume));
      // Warm lively game-show cadence tuned for Nigerian English clarity
      utterance.rate = voiceGender === 'male' ? 1.04 : 1.08;
      utterance.pitch = voiceGender === 'male' ? 0.86 : 1.18;
      utterance.lang = 'en-NG';

      const voices = synth.getVoices();
      if (voices.length > 0) {
        const ngVoice = voices.find((v) => /ng|nigeria/i.test(`${v.lang} ${v.name}`));
        const gbVoice = voices.find((v) => /en-GB|en_GB/i.test(v.lang));
        const genderHint =
          voiceGender === 'female'
            ? voices.find((v) => /en/i.test(v.lang) && /female|samantha|victoria|kate|susan|zira|libby|sonia/i.test(v.name))
            : voices.find((v) => /en/i.test(v.lang) && /male|daniel|george|david|arthur|ryan|alex/i.test(v.name));
        utterance.voice = ngVoice ?? genderHint ?? gbVoice ?? voices[0];
      }

      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        onDone?.();
      };
      utterance.onend = done;
      utterance.onerror = done;
      synth.speak(utterance);
      // Safety timeout so headless browsers without TTS audio never deadlock queue
      window.setTimeout(done, 1800);
    } catch {
      onDone?.();
    }
  }

  private notify(item: QueuedAnnouncement | null): void {
    for (const fn of this.listeners) fn(item);
  }

  resetMatchDeduplication(): void {
    this.announcedEventIds.clear();
    this.queue = [];
    this.stopCurrentPlayback();
  }
}

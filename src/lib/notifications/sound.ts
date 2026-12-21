"use client";

const STORAGE_KEY = "trc_notification_sound_enabled";
let audioContext: AudioContext | null = null;

/** Sound is enabled by default, but every member can disable it on this device. */
export function isNotificationSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // A private-browsing storage restriction must not break notifications.
  }
}

/** Only marketing and low-priority broadcast rows remain silent. */
export function shouldSoundNotification(kind: unknown): boolean {
  const value = String(kind || "").trim().toLowerCase();
  return !new Set([
    "sponsor_marketing",
    "sponsor_offer",
    "advertisement",
    "ad",
    "marketing",
    "digest",
    "system_digest",
  ]).has(value);
}

/** Prime the browser audio engine after the member's first gesture. */
export async function unlockNotificationSound(): Promise<void> {
  if (typeof window === "undefined" || !window.AudioContext) return;
  try {
    if (!audioContext || audioContext.state === "closed") {
      audioContext = new window.AudioContext();
    }
    if (audioContext.state === "suspended") await audioContext.resume();
  } catch {
    // A browser may keep audio locked until a later gesture.
  }
}

/** A short, original two-note chime generated locally; no audio file or remote request is needed. */
export async function playNotificationSound(force = false): Promise<void> {
  if (typeof window === "undefined" || (!force && !isNotificationSoundEnabled())) return;
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) return;

  try {
    if (!audioContext || audioContext.state === "closed") {
      audioContext = new AudioContextConstructor();
    }
    if (audioContext.state === "suspended") await audioContext.resume();

    const context = audioContext;
    const startAt = context.currentTime + 0.015;
    const notes = [
      { frequency: 740, offset: 0, duration: 0.16 },
      { frequency: 988, offset: 0.12, duration: 0.22 },
    ];

    for (const note of notes) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(note.frequency, startAt + note.offset);
      gain.gain.setValueAtTime(0.0001, startAt + note.offset);
      gain.gain.exponentialRampToValueAtTime(0.055, startAt + note.offset + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + note.offset + note.duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt + note.offset);
      oscillator.stop(startAt + note.offset + note.duration + 0.02);
    }
  } catch {
    // Browsers can block audio until a user gesture; inbox updates must still work.
  }
}

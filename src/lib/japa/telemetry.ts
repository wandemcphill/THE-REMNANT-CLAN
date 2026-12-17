/**
 * JAPA host-shell telemetry. Shared by the browser reporter and the server validator.
 * Strictly opt-in (Phase 9 consent, default OFF), host events only, no gameplay content.
 */

export const JAPA_TELEMETRY_EVENTS = [
  'module_loaded',
  'module_load_failed',
  'webgl_unsupported',
  'touch_only_opened_anyway',
  'module_crashed',
  'module_reopened',
] as const;

export type JapaTelemetryEventName = (typeof JAPA_TELEMETRY_EVENTS)[number];

export type JapaTelemetryProps = Record<string, string | number | boolean>;

export interface JapaTelemetryEvent {
  name: JapaTelemetryEventName;
  props?: JapaTelemetryProps;
}

export const TELEMETRY_MAX_EVENTS_PER_BATCH = 20;
export const TELEMETRY_MAX_PROPS = 8;
export const TELEMETRY_MAX_STRING = 120;

export function isTelemetryEventName(value: unknown): value is JapaTelemetryEventName {
  return typeof value === 'string' && (JAPA_TELEMETRY_EVENTS as readonly string[]).includes(value);
}

/** Keeps only short primitive props with simple keys, so nothing free-form or personal slips in. */
export function sanitizeTelemetryProps(raw: unknown): JapaTelemetryProps {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: JapaTelemetryProps = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= TELEMETRY_MAX_PROPS) break;
    if (!/^[a-z][a-zA-Z0-9_]{0,31}$/.test(key)) continue;
    if (typeof value === 'string') out[key] = value.slice(0, TELEMETRY_MAX_STRING);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
  }
  return out;
}

export function sanitizeTelemetryBatch(raw: unknown): JapaTelemetryEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: JapaTelemetryEvent[] = [];
  for (const item of raw.slice(0, TELEMETRY_MAX_EVENTS_PER_BATCH)) {
    if (typeof item !== 'object' || item === null) continue;
    const { name, props } = item as { name?: unknown; props?: unknown };
    if (!isTelemetryEventName(name)) continue;
    events.push({ name, props: sanitizeTelemetryProps(props) });
  }
  return events;
}

// ---- Browser reporter ------------------------------------------------------------------

let sessionId: string | null = null;

function getSessionId(): string {
  if (sessionId) return sessionId;
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  sessionId = random;
  return random;
}

/**
 * Fire-and-forget. The server drops the event unless the member has opted in, so this is safe to
 * call unconditionally and never blocks or throws.
 */
export function reportJapaEvent(name: JapaTelemetryEventName, props?: JapaTelemetryProps): void {
  if (typeof window === 'undefined') return;
  try {
    void fetch('/api/japa/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: getSessionId(), events: [{ name, props }] }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* telemetry must never break the game */
  }
}

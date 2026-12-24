export const CANONICAL_TOURNAMENT_BASE_PATH = '/quizzes/trc-quiz-arena/tournaments';

function getActiveTournamentBasePath(): string {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/quizzes/ielts-prep-quiz')) {
    return '/quizzes/ielts-prep-quiz/tournaments';
  }
  return CANONICAL_TOURNAMENT_BASE_PATH;
}

export interface ParsedTournamentRoute {
  slug: string;
  spectateToken?: string;
  isLegacySpectatePath?: boolean;
}

/**
 * Generates a deterministic-prefix, room-scoped spectator token.
 * Scoped strictly to one tournament room — never contains or exposes the 6-digit contestant code.
 */
export function generateRoomSpectatorToken(
  tournamentId: string,
  publicSlug: string
): string {
  const source = `${tournamentId}::${publicSlug}::trc-spectate`;
  let hash = 2166136261;
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(36).padStart(7, '0');
  const slugTag = publicSlug.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'room';
  return `spec_${slugTag}_${hex}`;
}

/**
 * Builds the canonical shareable tournament room path:
 *   /quizzes/trc-quiz-arena/tournaments/{publicSlug}
 * Optional ?spectateToken=... is only appended when explicitly requested for private rooms.
 * SECURITY: Raw 6-digit contestant access codes are NEVER embedded in any URL.
 */
export function buildCanonicalTournamentPath(
  publicSlug: string,
  options?: { spectateToken?: string; basePath?: string }
): string {
  const safeSlug = encodeURIComponent(publicSlug.trim());
  const basePath = options?.basePath ?? getActiveTournamentBasePath();
  const base = `${basePath}/${safeSlug}`;
  if (options?.spectateToken && options.spectateToken.trim().length > 0) {
    return `${base}?spectateToken=${encodeURIComponent(options.spectateToken.trim())}`;
  }
  return base;
}

export function buildCanonicalTournamentUrl(
  publicSlug: string,
  options?: { origin?: string; spectateToken?: string; basePath?: string }
): string {
  const origin =
    options?.origin ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://trc.arena');
  return `${origin.replace(/\/$/, '')}${buildCanonicalTournamentPath(publicSlug, {
    spectateToken: options?.spectateToken,
    basePath: options?.basePath,
  })}`;
}

/**
 * Parses a browser pathname + search string for a canonical (or legacy) tournament room route.
 * Explicitly ignores any `?code=` or `?roomCode=` query parameter so raw 6-digit codes can never bypass entry.
 */
export function parseTournamentLocation(
  pathname: string,
  search = ''
): ParsedTournamentRoute | null {
  const cleanPath = pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawToken = params.get('spectateToken')?.trim() || undefined;

  // Canonical route: /quizzes/trc-quiz-arena/tournaments/{publicSlug}
  const canonicalMatch = cleanPath.match(
    /^\/(?:quizzes|games)\/(?:trc-quiz-arena|ielts-prep-quiz)\/tournaments\/([^/]+)$/i
  );
  if (canonicalMatch?.[1]) {
    return {
      slug: decodeURIComponent(canonicalMatch[1]),
      spectateToken: rawToken,
    };
  }

  // Legacy route compatibility: /tournaments/invite/{slug} or /tournaments/watch/{slug}
  const legacyInvite = cleanPath.match(/^\/tournaments\/invite\/([^/]+)$/i);
  if (legacyInvite?.[1]) {
    return {
      slug: decodeURIComponent(legacyInvite[1]),
      spectateToken: rawToken,
    };
  }

  const legacyWatch = cleanPath.match(/^\/tournaments\/watch\/([^/]+)$/i);
  if (legacyWatch?.[1]) {
    return {
      slug: decodeURIComponent(legacyWatch[1]),
      spectateToken: rawToken,
      isLegacySpectatePath: true,
    };
  }

  return null;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export async function triggerNativeShare(params: {
  title: string;
  text: string;
  url: string;
}): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(params);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

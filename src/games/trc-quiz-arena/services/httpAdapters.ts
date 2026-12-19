import { createClient } from '@/lib/supabase/client';
import type {
  AvatarId,
  CompetitiveMode,
  Difficulty,
  HostId,
  QuizCategoryId,
  QuizQuestion,
  SpecificCategoryId,
  StudioNameplateId,
  StudioOutfitId,
  TrcUserIdentity,
} from '../types';
import type {
  JoinTournamentRequest,
  JoinTournamentResponse,
  MatchActionAck,
  MyTournamentsResponse,
  SpectatorAccessRequest,
  SpectatorAccessResponse,
  TournamentService,
} from '../tournaments/TournamentService';
import type {
  CreateTournamentInput,
  MatchParticipant,
  RoomCodeVerificationResult,
  Tournament,
  TournamentBracket,
  TournamentFilters,
  TournamentMatch,
  TournamentPublicSummary,
  TournamentResult,
  TournamentStandingRow,
} from '../tournaments/types';
import type { ProjectedMatchView } from '@/lib/quiz-arena/match-engine-service';
import type { SanitizedQuestion } from '@/lib/quiz-arena/question-service';

export interface SoloServerClient {
  startSession(params: {
    mode: 'solo' | 'daily' | 'ELADA_LADDER';
    competitiveMode: CompetitiveMode;
    category: QuizCategoryId;
    selectedCategories?: SpecificCategoryId[];
    subtopic?: string;
    difficulty: Difficulty;
    count: number;
    seed?: number;
    guestSessionId?: string;
  }): Promise<{
    sessionId: string;
    questions: QuizQuestion[];
    fallbackUsed: boolean;
    freshCount: number;
  }>;
  revealQuestions(params: {
    sessionId: string;
    questionIds: string[];
    guestSessionId?: string;
  }): Promise<void>;
  submitAnswer(params: {
    sessionId: string;
    questionId: string;
    selectedOptionIndex: number | null;
    skipped?: boolean;
    timedOut?: boolean;
    elapsedMs: number;
    guestSessionId?: string;
  }): Promise<{
    ok: boolean;
    outcome: 'correct' | 'incorrect' | 'skipped' | 'timeout';
    pointsDelta: number;
    correctIndex: number;
    explanation: string;
  }>;
  getPowerUpHint(params: {
    sessionId: string;
    questionId: string;
    kind: 'fiftyFifty' | 'audiencePoll';
  }): Promise<{
    ok: boolean;
    eliminatedIndices?: number[];
    pollPercentages?: number[];
  }>;
}

export interface QuizArenaMeBundle {
  authenticated: boolean;
  identity: TrcUserIdentity & { avatarId?: AvatarId };
  profile?: {
    avatarId: AvatarId;
    outfitId: StudioOutfitId;
    nameplateId: StudioNameplateId;
    preferredHostId: HostId;
  };
  stats?: {
    gamesPlayed: number;
    wins: number;
    bestScore: number;
    bestStreak: number;
    totalCorrect: number;
    totalAnswered: number;
    totalSkipped: number;
    perfectSpeedCount: number;
    unlockedBadgeCount: number;
    tournamentsWon: number;
    tournamentsFinalist: number;
    ladderMatchesWon: number;
  };
  unlockedOutfitIds?: StudioOutfitId[];
  unlockedNameplateIds?: StudioNameplateId[];
  adminGrantedOutfitIds?: StudioOutfitId[];
  adminGrantedNameplateIds?: StudioNameplateId[];
  seenQuestionCount?: number;
  compliance?: {
    tournamentsEnabled: boolean;
    paidEntryEnabled: boolean;
    payoutsEnabled: boolean;
    platformFeeBps: number;
  };
}

export function sanitizedQuestionToUiQuestion(q: SanitizedQuestion): QuizQuestion {
  return {
    id: q.id,
    canonicalFactId: q.canonicalFactId,
    category: q.category as SpecificCategoryId,
    subcategory: q.subcategory,
    topic: q.topic,
    difficulty: q.difficulty,
    countryCode: q.countryCode,
    flagAssetPath: q.flagAssetPath,
    prompt: q.prompt,
    options: [...q.options] as [string, string, string, string],
    // pendingServerReveal marks "authoritatively locked on server until reveal"
    correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : (0 as 0 | 1 | 2 | 3),
    explanation: q.explanation ?? '',
    pendingServerReveal: typeof q.correctIndex !== 'number',
    sourceRef: q.sourceRef,
    licence: q.licence,
    attribution: q.attribution,
  };
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

export async function fetchQuizArenaMe(): Promise<QuizArenaMeBundle | null> {
  try {
    const { status, data } = await fetchJson<QuizArenaMeBundle>('/api/quiz-arena/me');
    if (status >= 400) return null;
    return data;
  } catch {
    return null;
  }
}

export async function saveCosmeticProfileHttp(patch: {
  avatarId?: AvatarId;
  preferredHostId?: HostId;
  outfitId?: StudioOutfitId;
  nameplateId?: StudioNameplateId;
}): Promise<{ ok: boolean; error?: string; bundle?: QuizArenaMeBundle }> {
  const { status, data } = await fetchJson<QuizArenaMeBundle & { ok?: boolean; error?: string }>(
    '/api/quiz-arena/profile/cosmetics',
    {
      method: 'POST',
      body: JSON.stringify(patch),
    }
  );
  if (status >= 400 || data.ok === false) {
    return { ok: false, error: data.error ?? 'Could not save cosmetic selection.' };
  }
  return { ok: true, bundle: data };
}

export function createHttpSoloClient(guestSessionId?: string): SoloServerClient {
  return {
    async startSession(params) {
      const { status, data } = await fetchJson<{
        ok?: boolean;
        error?: string;
        sessionId: string;
        questions: SanitizedQuestion[];
        fallbackUsed: boolean;
        freshCount: number;
      }>('/api/quiz-arena/solo/start', {
        method: 'POST',
        body: JSON.stringify({
          ...params,
          guestSessionId: params.guestSessionId ?? guestSessionId,
        }),
      });
      if (status >= 400 || data.ok === false) {
        throw new Error(data.error ?? 'Failed to start solo session.');
      }
      return {
        sessionId: data.sessionId,
        questions: (data.questions ?? []).map(sanitizedQuestionToUiQuestion),
        fallbackUsed: Boolean(data.fallbackUsed),
        freshCount: Number(data.freshCount ?? 0),
      };
    },

    async revealQuestions(params) {
      await fetchJson('/api/quiz-arena/solo/reveal', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: params.sessionId,
          questionIds: params.questionIds,
          guestSessionId: params.guestSessionId ?? guestSessionId,
        }),
      });
    },

    async submitAnswer(params) {
      const { status, data } = await fetchJson<{
        ok: boolean;
        error?: string;
        outcome: 'correct' | 'incorrect' | 'skipped' | 'timeout';
        pointsDelta: number;
        correctIndex: number;
        explanation: string;
      }>('/api/quiz-arena/solo/answer', {
        method: 'POST',
        body: JSON.stringify({
          ...params,
          guestSessionId: params.guestSessionId ?? guestSessionId,
        }),
      });
      if (status >= 400 || !data.ok) {
        throw new Error(data.error ?? 'Failed to score solo answer.');
      }
      return data;
    },

    async getPowerUpHint(params) {
      const { status, data } = await fetchJson<{
        ok: boolean;
        eliminatedIndices?: number[];
        pollPercentages?: number[];
      }>('/api/quiz-arena/solo/powerup', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      if (status >= 400) return { ok: false };
      return data;
    },
  };
}

function subscribeBroadcastTopic(topic: string, onTick: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  try {
    const supabase = createClient();
    const channel = supabase
      .channel(topic)
      .on('broadcast', { event: 'tick' }, () => {
        onTick();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  } catch {
    return () => {};
  }
}

export class HttpTournamentService implements TournamentService {
  public readonly isHttpBacked = true;
  private readonly oneTimeCodes = new Map<string, string>();
  private readonly slugCache = new Map<string, string>();

  private refFor(tournamentId: string): string {
    return this.slugCache.get(tournamentId) ?? tournamentId;
  }

  private rememberTournament(t: Tournament | null | undefined) {
    if (t?.id && t?.inviteSlug) {
      this.slugCache.set(t.id, t.inviteSlug);
    }
  }

  getRevealedOneTimeRoomCode(tournamentId: string): string | null {
    return this.oneTimeCodes.get(tournamentId) ?? null;
  }

  clearRevealedOneTimeRoomCode(tournamentId: string): void {
    this.oneTimeCodes.delete(tournamentId);
  }

  subscribeTournamentRealtime(tournamentId: string, onUpdate: () => void): () => void {
    return subscribeBroadcastTopic(`quiz-arena:tournament:${tournamentId}`, onUpdate);
  }

  subscribeMatchRealtime(matchId: string, onUpdate: () => void): () => void {
    return subscribeBroadcastTopic(`quiz-arena:match:${matchId}`, onUpdate);
  }

  async createTournament(input: CreateTournamentInput): Promise<Tournament> {
    const { status, data } = await fetchJson<{
      ok?: boolean;
      error?: string;
      tournament?: Tournament;
      revealedOneTimeRoomCode?: string | null;
    }>('/api/quiz-arena/tournaments', {
      method: 'POST',
      body: JSON.stringify({ settings: input.settings }),
    });
    if (status >= 400 || !data.ok || !data.tournament) {
      throw new Error(data.error ?? 'Could not create tournament.');
    }
    this.rememberTournament(data.tournament);
    if (data.revealedOneTimeRoomCode) {
      this.oneTimeCodes.set(data.tournament.id, data.revealedOneTimeRoomCode);
    }
    return data.tournament;
  }

  async getDiscoverableTournaments(
    filters?: TournamentFilters
  ): Promise<TournamentPublicSummary[]> {
    const qs = new URLSearchParams();
    if (filters?.searchQuery) qs.set('q', filters.searchQuery);
    if (filters?.competitiveMode && filters.competitiveMode !== 'ALL') {
      qs.set('mode', filters.competitiveMode);
    }
    if (filters?.matchFormat && filters.matchFormat !== 'ALL') {
      qs.set('matchFormat', String(filters.matchFormat));
    }
    if (filters?.entryType && filters.entryType !== 'ALL') {
      qs.set('entryType', filters.entryType);
    }
    if (filters?.lockFilter && filters.lockFilter !== 'ALL') {
      qs.set('lockFilter', filters.lockFilter);
    }
    if (filters?.status && filters.status !== 'ALL') {
      qs.set('status', filters.status);
    }
    const { data } = await fetchJson<{ tournaments?: TournamentPublicSummary[] }>(
      `/api/quiz-arena/tournaments?${qs.toString()}`
    );
    return data.tournaments ?? [];
  }

  async getMyTournaments(): Promise<MyTournamentsResponse> {
    const { data } = await fetchJson<{ mine?: MyTournamentsResponse }>(
      '/api/quiz-arena/tournaments'
    );
    return (
      data.mine ?? {
        created: [],
        joined: [],
        upcoming: [],
        active: [],
        completed: [],
        spectatorHistory: [],
      }
    );
  }

  async getTournament(tournamentId: string): Promise<Tournament | null> {
    const ref = this.refFor(tournamentId);
    const { status, data } = await fetchJson<{ tournament?: Tournament }>(
      `/api/quiz-arena/tournaments/${encodeURIComponent(ref)}`
    );
    if (status >= 400 || !data.tournament) return null;
    this.rememberTournament(data.tournament);
    return data.tournament;
  }

  async getTournamentBySlug(publicSlug: string): Promise<Tournament | null> {
    const { status, data } = await fetchJson<{ tournament?: Tournament }>(
      `/api/quiz-arena/tournaments/${encodeURIComponent(publicSlug)}`
    );
    if (status >= 400 || !data.tournament) return null;
    this.rememberTournament(data.tournament);
    return data.tournament;
  }

  async validateSpectatorToken(tournamentId: string, token?: string): Promise<boolean> {
    const res = await this.requestSpectatorAccess({
      tournamentId,
      spectatorId: 'viewer',
      displayName: 'Spectator',
      spectatorToken: token,
    });
    return res.allowed;
  }

  async recordTournamentUsedQuestions(tournamentId: string): Promise<Tournament | null> {
    return this.getTournament(tournamentId);
  }

  async joinTournament(request: JoinTournamentRequest): Promise<JoinTournamentResponse> {
    const ref = this.refFor(request.tournamentId);
    const { status, data } = await fetchJson<{
      ok?: boolean;
      code?: string;
      error?: string;
      retryAfterSeconds?: number;
      tournament?: Tournament;
    }>(`/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/join`, {
      method: 'POST',
      body: JSON.stringify({
        roomCode: request.roomCode,
      }),
    });

    if (status >= 400 || !data.ok) {
      const verification: RoomCodeVerificationResult | undefined =
        data.code === 'CODE_INVALID' || data.code === 'CODE_LOCKED'
          ? {
              valid: false,
              lockedOut: data.code === 'CODE_LOCKED',
              retryAfterSeconds: data.retryAfterSeconds ?? 0,
              remainingAttempts: 0,
              message: data.error ?? 'Incorrect 6-digit access code.',
            }
          : undefined;
      return {
        success: false,
        tournament: null,
        error: data.error ?? 'Unable to join tournament.',
        codeVerification: verification,
      };
    }

    this.rememberTournament(data.tournament);
    return {
      success: true,
      tournament: data.tournament ?? null,
    };
  }

  async verifyRoomCode(): Promise<RoomCodeVerificationResult> {
    return {
      valid: false,
      lockedOut: false,
      remainingAttempts: 0,
      retryAfterSeconds: 0,
      message: 'Submit code through JOIN AS CONTESTANT to verify server-side.',
    };
  }

  async requestSpectatorAccess(
    request: SpectatorAccessRequest
  ): Promise<SpectatorAccessResponse> {
    const ref = this.refFor(request.tournamentId);
    const { status, data } = await fetchJson<{
      ok?: boolean;
      allowed?: boolean;
      reason?: string;
      tournament?: Tournament;
    }>(`/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/spectate`, {
      method: 'POST',
      body: JSON.stringify({
        spectatorToken: request.spectatorToken,
      }),
    });

    if (status >= 400 || !data.allowed) {
      return {
        allowed: false,
        readOnly: true,
        tournament: null,
        reason: data.reason ?? 'Spectator access is not permitted for this room.',
      };
    }

    this.rememberTournament(data.tournament);
    return {
      allowed: true,
      readOnly: true,
      tournament: data.tournament ?? null,
    };
  }

  async checkInContestant(tournamentId: string): Promise<Tournament | null> {
    const ref = this.refFor(tournamentId);
    const { status, data } = await fetchJson<{ tournament?: Tournament }>(
      `/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/lifecycle`,
      {
        method: 'POST',
        body: JSON.stringify({ action: 'check_in' }),
      }
    );
    if (status >= 400) return null;
    this.rememberTournament(data.tournament);
    return data.tournament ?? null;
  }

  async startTournament(
    tournamentId: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }> {
    const ref = this.refFor(tournamentId);
    const { status, data } = await fetchJson<{
      ok?: boolean;
      error?: string;
      tournament?: Tournament;
    }>(`/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action: 'start' }),
    });
    if (status >= 400 || !data.ok) {
      return { success: false, tournament: null, error: data.error ?? 'Unable to launch.' };
    }
    this.rememberTournament(data.tournament);
    return { success: true, tournament: data.tournament ?? null };
  }

  async getBracket(tournamentId: string): Promise<TournamentBracket | null> {
    const t = await this.getTournament(tournamentId);
    return t?.bracket ?? null;
  }

  async getMatch(tournamentId: string, matchId: string): Promise<TournamentMatch | null> {
    const t = await this.getTournament(tournamentId);
    if (!t?.bracket) return null;
    for (const r of t.bracket.rounds) {
      const m = r.matches.find((x) => x.id === matchId);
      if (m) return m;
    }
    return null;
  }

  async fetchProjectedMatch(
    matchId: string,
    opts?: { spectator?: boolean; spectateToken?: string }
  ): Promise<ProjectedMatchView | null> {
    const qs = new URLSearchParams();
    if (opts?.spectator) qs.set('spectator', '1');
    if (opts?.spectateToken) qs.set('spectateToken', opts.spectateToken);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const { status, data } = await fetchJson<{ ok?: boolean; view?: ProjectedMatchView }>(
      `/api/quiz-arena/matches/${encodeURIComponent(matchId)}${suffix}`
    );
    if (status >= 400 || !data.ok || !data.view) return null;
    return data.view;
  }

  async dispatchMatchAction(
    matchId: string,
    action: Record<string, unknown>,
    clientActionId?: string
  ): Promise<{
    ok: boolean;
    view?: ProjectedMatchView;
    code?: string;
    error?: string;
  }> {
    const { status, data } = await fetchJson<{
      ok?: boolean;
      view?: ProjectedMatchView;
      code?: string;
      error?: string;
    }>(`/api/quiz-arena/matches/${encodeURIComponent(matchId)}/actions`, {
      method: 'POST',
      body: JSON.stringify({
        clientActionId,
        action,
      }),
    });
    if (status >= 400 || !data.ok) {
      return { ok: false, code: data.code, error: data.error ?? 'Match action failed.' };
    }
    return { ok: true, view: data.view };
  }

  async submitAnswer(
    _tournamentId: string,
    matchId: string,
    contestantId: string,
    optionIndex: number
  ): Promise<MatchActionAck> {
    const res = await this.dispatchMatchAction(matchId, {
      type: 'submit_answer',
      selectedOptionIndex: optionIndex,
    });
    return {
      accepted: res.ok,
      matchId,
      contestantId,
      serverTimestampMs: Date.now(),
      message: res.error,
    };
  }

  async submitSkip(
    _tournamentId: string,
    matchId: string,
    contestantId: string
  ): Promise<MatchActionAck> {
    const res = await this.dispatchMatchAction(matchId, { type: 'skip' });
    return {
      accepted: res.ok,
      matchId,
      contestantId,
      serverTimestampMs: Date.now(),
      message: res.error,
    };
  }

  async recordCompletedMatch(params: {
    tournamentId: string;
    matchId: string;
    participants: MatchParticipant[];
  }): Promise<Tournament | null> {
    // Authoritative match completion automatically advances the bracket server-side.
    return this.getTournament(params.tournamentId);
  }

  async getTournamentStandings(tournamentId: string): Promise<TournamentStandingRow[]> {
    const t = await this.getTournament(tournamentId);
    if (!t) return [];
    return t.contestants
      .slice()
      .sort((a, b) => b.cumulativeScore - a.cumulativeScore)
      .map((c, idx) => ({
        rank: idx + 1,
        contestantId: c.id,
        displayName: c.displayName,
        avatarId: c.avatarId,
        isHuman: true,
        isSimulated: false,
        eliminatedInRound: c.eliminatedInRound,
        cumulativeScore: c.cumulativeScore,
        matchesPlayed: c.matchesPlayed,
        matchesWon: c.matchesWon,
        estimatedPrizeCoins: 0,
        statusLabel:
          c.finalPlacement === 1
            ? ('Champion' as const)
            : c.eliminatedInRound !== null
              ? ('Eliminated' as const)
              : ('Active' as const),
      }));
  }

  async advanceTournament(tournamentId: string): Promise<Tournament | null> {
    return this.getTournament(tournamentId);
  }

  async cancelTournament(
    tournamentId: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }> {
    const ref = this.refFor(tournamentId);
    const { status, data } = await fetchJson<{
      ok?: boolean;
      error?: string;
      tournament?: Tournament;
    }>(`/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action: 'cancel' }),
    });
    if (status >= 400 || !data.ok) {
      return { success: false, tournament: null, error: data.error ?? 'Cancel failed.' };
    }
    this.rememberTournament(data.tournament);
    return { success: true, tournament: data.tournament ?? null };
  }

  async getTournamentResults(tournamentId: string): Promise<TournamentResult | null> {
    const t = await this.getTournament(tournamentId);
    return t?.result ?? null;
  }

  async toggleRegistrationPause(tournamentId: string): Promise<Tournament | null> {
    const current = await this.getTournament(tournamentId);
    if (!current) return null;
    const action = current.status === 'REGISTRATION_PAUSED' ? 'reopen' : 'pause';
    const ref = this.refFor(tournamentId);
    const { status, data } = await fetchJson<{ tournament?: Tournament }>(
      `/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/lifecycle`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      }
    );
    if (status >= 400) return null;
    this.rememberTournament(data.tournament);
    return data.tournament ?? null;
  }

  async updateRoomLock(
    tournamentId: string,
    _organizerId: string,
    isRoomLocked: boolean
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }> {
    const ref = this.refFor(tournamentId);
    const { status, data } = await fetchJson<{
      ok?: boolean;
      error?: string;
      newCode?: string | null;
      tournament?: Tournament;
    }>(`/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/code`, {
      method: 'POST',
      body: JSON.stringify({ action: isRoomLocked ? 'lock' : 'unlock' }),
    });
    if (status >= 400 || !data.ok) {
      return { success: false, tournament: null, error: data.error ?? 'Lock update failed.' };
    }
    this.rememberTournament(data.tournament);
    if (data.newCode && data.tournament) {
      this.oneTimeCodes.set(data.tournament.id, data.newCode);
    }
    return { success: true, tournament: data.tournament ?? null };
  }

  async rotateRoomCode(
    tournamentId: string
  ): Promise<{ success: boolean; newCode: string | null; tournament: Tournament | null; error?: string }> {
    const ref = this.refFor(tournamentId);
    const { status, data } = await fetchJson<{
      ok?: boolean;
      error?: string;
      newCode?: string | null;
      tournament?: Tournament;
    }>(`/api/quiz-arena/tournaments/${encodeURIComponent(ref)}/code`, {
      method: 'POST',
      body: JSON.stringify({ action: 'rotate' }),
    });
    if (status >= 400 || !data.ok) {
      return {
        success: false,
        newCode: null,
        tournament: null,
        error: data.error ?? 'Could not rotate code.',
      };
    }
    this.rememberTournament(data.tournament);
    if (data.newCode && data.tournament) {
      this.oneTimeCodes.set(data.tournament.id, data.newCode);
    }
    return {
      success: true,
      newCode: data.newCode ?? null,
      tournament: data.tournament ?? null,
    };
  }

  async fillDemoContestants(): Promise<Tournament | null> {
    // Production HTTP mode never fabricates simulated players.
    return null;
  }

  async resetDemoTournaments(): Promise<void> {
    return;
  }
}

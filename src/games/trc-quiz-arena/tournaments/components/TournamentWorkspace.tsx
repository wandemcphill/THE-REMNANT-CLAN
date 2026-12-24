import React, { useCallback, useEffect, useState } from 'react';
import type {
  AvatarId,
  HostId,
  StudioNameplateId,
  StudioOutfitId,
  TrcUserIdentity,
} from '../../types';
import type { QuestionHistoryService } from '../../engine/questionHistoryService';
import { defaultTournamentService } from '../MockTournamentService';
import type {
  MyTournamentsResponse,
  TournamentService,
} from '../TournamentService';
import { calculateEntryPaymentPreview } from '../prizePool';
import { buildCanonicalTournamentPath } from '../roomLinks';
import type {
  MatchParticipant,
  RoomCodeVerificationResult,
  Tournament,
  TournamentFilters,
  TournamentMatch,
  TournamentPublicSummary,
  TournamentSettings,
} from '../types';
import { CreateTournamentWizard } from './CreateTournamentWizard';
import { DirectRoomEntryScreen } from './DirectRoomEntryScreen';
import { RoomCodeModal } from './RoomCodeModal';
import { TournamentHub } from './TournamentHub';
import { TournamentLobby } from './TournamentLobby';
import { TournamentMatchRunner } from './TournamentMatchRunner';

type WorkspaceScreen = 'HUB' | 'CREATE' | 'DIRECT_ENTRY' | 'LOBBY' | 'MATCH';

import { HttpTournamentService } from '../../services/httpAdapters';
import { ServerTournamentMatchRunner } from './ServerTournamentMatchRunner';

interface TournamentWorkspaceProps {
  activeUser: TrcUserIdentity;
  playerAvatarId: AvatarId;
  selectedHostId?: HostId;
  studioOutfitId?: StudioOutfitId;
  studioNameplateId?: StudioNameplateId;
  soundEnabled: boolean;
  service?: TournamentService;
  questionHistoryService?: QuestionHistoryService;
  initialRoomSlug?: string | null;
  initialSpectateToken?: string;
  lockedCategory?: import('../../types').SpecificCategoryId;
  useServerMatches?: boolean;
  onClearRoomRoute?: () => void;
  onExitTournaments: () => void;
}

function tournamentToPublicSummary(
  t: Tournament,
  viewerUserId: string
): TournamentPublicSummary {
  const preview = calculateEntryPaymentPreview({
    entryType: t.settings.entryType,
    entryFeeCoins: t.settings.entryFeeCoins,
    registeredCount: t.contestants.length,
    maxCapacity: t.settings.maxCapacity,
    prizeDistribution: t.settings.prizeDistribution,
  });
  return {
    id: t.id,
    publicSlug: t.inviteSlug,
    title: t.settings.title,
    description: t.settings.description,
    organizerName: t.organizerName,
    organizerAvatarId: t.organizerAvatarId,
    artworkTheme: t.settings.artworkTheme,
    category: t.settings.category,
    competitiveMode: t.settings.competitiveMode,
    matchFormat: t.settings.matchFormat,
    advancingPerMatch: t.settings.advancingPerMatch,
    difficulty: t.settings.difficulty,
    questionsPerMatch: t.settings.questionsPerMatch,
    registeredCount: t.contestants.length,
    maxCapacity: t.settings.maxCapacity,
    remainingSeats: Math.max(0, t.settings.maxCapacity - t.contestants.length),
    status: t.status,
    visibility: t.settings.visibility,
    isRoomLocked: t.settings.isRoomLocked,
    allowSpectators: t.settings.allowSpectators,
    allowSpectatorsWithoutCode: t.settings.allowSpectatorsWithoutCode,
    entryType: t.settings.entryType,
    entryFeeCoins: t.settings.entryFeeCoins,
    netPrizePoolCoins: preview.netPrizePoolCoins,
    scheduledStartIso: t.settings.scheduledStartIso,
    launchMode: t.settings.launchMode,
    spectatorCount: t.spectators.length,
    isUserJoined: t.contestants.some((c) => c.id === viewerUserId),
    isUserOrganizer: t.organizerId === viewerUserId,
    championName: t.result?.champion?.displayName ?? null,
  };
}

function syncBrowserRoomUrl(publicSlug: string | null, spectateToken?: string) {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const isIeltsRoute = window.location.pathname.startsWith('/quizzes/ielts-prep-quiz');
    const nextPath = publicSlug
      ? buildCanonicalTournamentPath(publicSlug, { spectateToken })
      : isIeltsRoute
        ? '/quizzes/ielts-prep-quiz/tournaments'
        : '/quizzes/trc-quiz-arena/tournaments';
    if (window.location.pathname + window.location.search !== nextPath) {
      window.history.replaceState(null, '', nextPath);
    }
  } catch {
    // Ignore history API restrictions in sandboxed iframes
  }
}

export const TournamentWorkspace: React.FC<TournamentWorkspaceProps> = ({
  activeUser,
  playerAvatarId,
  selectedHostId = 'chidi',
  studioOutfitId,
  studioNameplateId,
  soundEnabled,
  service = defaultTournamentService,
  questionHistoryService,
  initialRoomSlug,
  initialSpectateToken,
  lockedCategory,
  onClearRoomRoute,
  onExitTournaments,
}) => {
  const viewerUserId = activeUser.id;
  const playerName = activeUser.displayName;

  const [screen, setScreen] = useState<WorkspaceScreen>('HUB');
  const [filters, setFilters] = useState<TournamentFilters>({
    searchQuery: '',
    competitiveMode: 'ALL',
    matchFormat: 'ALL',
    entryType: 'ALL',
    lockFilter: 'ALL',
    status: 'ALL',
  });
  const [discoverList, setDiscoverList] = useState<TournamentPublicSummary[]>([]);
  const [myTournaments, setMyTournaments] = useState<MyTournamentsResponse>({
    created: [],
    joined: [],
    upcoming: [],
    active: [],
    completed: [],
    spectatorHistory: [],
  });
  const [activeTournament, setActiveTournament] = useState<Tournament | null>(null);
  const [activeMatch, setActiveMatch] = useState<TournamentMatch | null>(null);
  const [isSpectatorMode, setIsSpectatorMode] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [notFoundSlug, setNotFoundSlug] = useState<string | null>(null);

  const [codeModalTournament, setCodeModalTournament] =
    useState<TournamentPublicSummary | null>(null);

  const refreshHub = useCallback(async () => {
    const [discover, mine] = await Promise.all([
      service.getDiscoverableTournaments(filters, viewerUserId),
      service.getMyTournaments(viewerUserId),
    ]);
    setDiscoverList(
      lockedCategory ? discover.filter((tournament) => tournament.category === lockedCategory) : discover
    );
    setMyTournaments(
      lockedCategory
        ? {
            created: mine.created.filter((tournament) => tournament.category === lockedCategory),
            joined: mine.joined.filter((tournament) => tournament.category === lockedCategory),
            upcoming: mine.upcoming.filter((tournament) => tournament.category === lockedCategory),
            active: mine.active.filter((tournament) => tournament.category === lockedCategory),
            completed: mine.completed.filter((tournament) => tournament.category === lockedCategory),
            spectatorHistory: mine.spectatorHistory.filter((tournament) => tournament.category === lockedCategory),
          }
        : mine
    );
  }, [filters, lockedCategory, service, viewerUserId]);

  useEffect(() => {
    void refreshHub();
  }, [refreshHub]);

  // Direct Shareable URL Deep-Link Resolver (NEVER duplicates rooms or registrations on refresh)
  useEffect(() => {
    if (!initialRoomSlug) return;
    let cancelled = false;
    setIsBusy(true);
    setNotFoundSlug(null);
    service
      .getTournamentBySlug(initialRoomSlug)
      .then((found) => {
        if (cancelled) return;
        if (!found) {
          setNotFoundSlug(initialRoomSlug);
          setScreen('HUB');
          return;
        }
        if (lockedCategory && found.settings.category !== lockedCategory) {
          setNotFoundSlug(initialRoomSlug);
          setStatusBanner('This room is not an IELTS Prep Quiz tournament. Open it in the main TRC Quiz Arena instead.');
          setScreen('HUB');
          return;
        }
        setActiveTournament(found);
        setScreen('DIRECT_ENTRY');
      })
      .finally(() => {
        if (!cancelled) setIsBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialRoomSlug, lockedCategory, service]);

  const openLobby = useCallback(
    async (tournamentId: string, spectator: boolean, spectateToken?: string) => {
      setIsBusy(true);
      setStatusBanner(null);
      try {
        if (spectator) {
          if (lockedCategory) {
            const candidate = await service.getTournament(tournamentId);
            if (!candidate || candidate.settings.category !== lockedCategory) {
              const reason = 'This is not an IELTS Prep Quiz tournament.';
              setStatusBanner(reason);
              return { allowed: false, reason };
            }
          }
          const res = await service.requestSpectatorAccess({
            tournamentId,
            spectatorId: viewerUserId,
            displayName: playerName || 'Studio Viewer',
            spectatorToken: spectateToken,
          });
          if (!res.allowed || !res.tournament) {
            setStatusBanner(
              res.reason ?? 'Spectator access is disabled for this tournament.'
            );
            return { allowed: false, reason: res.reason };
          }
          setActiveTournament(res.tournament);
          setIsSpectatorMode(true);
          syncBrowserRoomUrl(res.tournament.inviteSlug, spectateToken);
          setScreen('LOBBY');
          await refreshHub();
          return { allowed: true };
        } else {
          const t = await service.getTournament(tournamentId);
          if (!t) return { allowed: false, reason: 'Tournament not found.' };
          if (lockedCategory && t.settings.category !== lockedCategory) {
            const reason = 'This is not an IELTS Prep Quiz tournament.';
            setStatusBanner(reason);
            return { allowed: false, reason };
          }
          setActiveTournament(t);
          setIsSpectatorMode(false);
          syncBrowserRoomUrl(t.inviteSlug);
          setScreen('LOBBY');
          await refreshHub();
          return { allowed: true };
        }
      } finally {
        setIsBusy(false);
      }
    },
    [lockedCategory, playerName, refreshHub, service, viewerUserId]
  );

  const handleJoinFromSummary = useCallback(
    async (summary: TournamentPublicSummary) => {
      if (lockedCategory && summary.category !== lockedCategory) {
        setStatusBanner('This tournament belongs to another TRC Quiz Arena category.');
        return;
      }
      if (summary.isRoomLocked && !summary.isUserJoined && !summary.isUserOrganizer) {
        setCodeModalTournament(summary);
        return;
      }

      setIsBusy(true);
      try {
        const res = await service.joinTournament({
          tournamentId: summary.id,
          userId: viewerUserId,
          displayName: playerName,
          avatarId: playerAvatarId,
        });
        if (res.success && res.tournament) {
          setActiveTournament(res.tournament);
          setIsSpectatorMode(false);
          syncBrowserRoomUrl(res.tournament.inviteSlug);
          setStatusBanner(
            `You are registered for "${res.tournament.settings.title}" as ${playerName}!`
          );
          setScreen('LOBBY');
          await refreshHub();
        } else {
          setStatusBanner(res.error ?? 'Could not join tournament.');
        }
      } finally {
        setIsBusy(false);
      }
    },
    [lockedCategory, playerAvatarId, playerName, refreshHub, service, viewerUserId]
  );

  const handleDirectEntryJoin = useCallback(
    async (
      roomCode?: string
    ): Promise<{
      success: boolean;
      error?: string;
      verification?: RoomCodeVerificationResult;
    }> => {
      if (!activeTournament) {
        return { success: false, error: 'Tournament room not found.' };
      }
      setIsBusy(true);
      try {
        const res = await service.joinTournament({
          tournamentId: activeTournament.id,
          userId: viewerUserId,
          displayName: playerName,
          avatarId: playerAvatarId,
          roomCode,
        });
        if (res.success && res.tournament) {
          setActiveTournament(res.tournament);
          setIsSpectatorMode(false);
          syncBrowserRoomUrl(res.tournament.inviteSlug);
          setStatusBanner(
            `Registered as contestant "${playerName}" in "${res.tournament.settings.title}".`
          );
          setScreen('LOBBY');
          await refreshHub();
          return { success: true, verification: res.codeVerification };
        }
        return {
          success: false,
          error: res.error ?? 'Unable to join tournament.',
          verification: res.codeVerification,
        };
      } finally {
        setIsBusy(false);
      }
    },
    [activeTournament, playerAvatarId, playerName, refreshHub, service, viewerUserId]
  );

  const [oneTimeRoomCode, setOneTimeRoomCode] = useState<string | null>(null);

  React.useEffect(() => {
    if (!activeTournament || !(service instanceof HttpTournamentService)) return;
    let active = true;
    const syncLatest = () => {
      if (!active) return;
      void service.getTournament(activeTournament.id).then((fresh) => {
        if (fresh && active) setActiveTournament(fresh);
      });
    };
    const unsub = service.subscribeTournamentRealtime(activeTournament.id, syncLatest);
    const id = window.setInterval(syncLatest, 3500);
    return () => {
      active = false;
      unsub();
      window.clearInterval(id);
    };
  }, [activeTournament?.id, service]);

  const handleSubmitRoomCode = useCallback(
    async (
      code: string
    ): Promise<{
      success: boolean;
      error?: string;
      verification?: RoomCodeVerificationResult;
    }> => {
      if (!codeModalTournament) {
        return { success: false, error: 'No tournament selected.' };
      }
      const res = await service.joinTournament({
        tournamentId: codeModalTournament.id,
        userId: viewerUserId,
        displayName: playerName,
        avatarId: playerAvatarId,
        roomCode: code,
      });

      if (res.success && res.tournament) {
        setActiveTournament(res.tournament);
        setIsSpectatorMode(false);
        setCodeModalTournament(null);
        syncBrowserRoomUrl(res.tournament.inviteSlug);
        setStatusBanner(
          `Access code verified! You are registered in "${res.tournament.settings.title}".`
        );
        setScreen('LOBBY');
        await refreshHub();
        return {
          success: true,
          verification: res.codeVerification,
        };
      }

      return {
        success: false,
        error: res.error ?? 'Incorrect 6-digit access code.',
        verification: res.codeVerification,
      };
    },
    [codeModalTournament, playerAvatarId, playerName, refreshHub, service, viewerUserId]
  );

  const handleCreateTournament = useCallback(
    async (params: {
      organizerName: string;
      organizerAvatarId: AvatarId;
      settings: TournamentSettings;
    }) => {
      setIsBusy(true);
      try {
        const created = await service.createTournament({
          organizerId: viewerUserId,
          organizerName: playerName,
          organizerAvatarId: params.organizerAvatarId || playerAvatarId,
          settings: lockedCategory
            ? { ...params.settings, category: lockedCategory }
            : params.settings,
        });
        setActiveTournament(created);
        setIsSpectatorMode(false);
        setOneTimeRoomCode(
          service instanceof HttpTournamentService
            ? service.getRevealedOneTimeRoomCode(created.id)
            : created.settings.roomCode ?? null
        );
        syncBrowserRoomUrl(created.inviteSlug);
        setStatusBanner(
          service instanceof HttpTournamentService
            ? `Tournament "${created.settings.title}" created! Share your room link below.${
                service.getRevealedOneTimeRoomCode(created.id)
                  ? ` Private 6-digit access code: ${service.getRevealedOneTimeRoomCode(created.id)}`
                  : ''
              }`
            : `Tournament "${created.settings.title}" created! Share your room link below or fill demo competitors to test.`
        );
        setScreen('LOBBY');
        await refreshHub();
      } finally {
        setIsBusy(false);
      }
    },
    [lockedCategory, playerAvatarId, playerName, refreshHub, service, viewerUserId]
  );

  const withActiveUpdate = useCallback(
    async (
      fn: (t: Tournament) => Promise<{
        tournament: Tournament | null;
        banner?: string;
      }>
    ) => {
      if (!activeTournament) return;
      setIsBusy(true);
      try {
        const res = await fn(activeTournament);
        if (res.tournament) {
          setActiveTournament(res.tournament);
        }
        if (res.banner) setStatusBanner(res.banner);
        await refreshHub();
      } finally {
        setIsBusy(false);
      }
    },
    [activeTournament, refreshHub]
  );

  const handleCompleteMatch = useCallback(
    async (payload: {
      participants: MatchParticipant[];
      suddenDeathPlayed: boolean;
      suddenDeathNote?: string;
      suddenDeathWinnerIds?: string[];
    }) => {
      if (!activeTournament || !activeMatch) return;
      setIsBusy(true);
      try {
        const updated = await service.recordCompletedMatch({
          tournamentId: activeTournament.id,
          matchId: activeMatch.id,
          participants: payload.participants,
          suddenDeathPlayed: payload.suddenDeathPlayed,
          suddenDeathNote: payload.suddenDeathNote,
          suddenDeathWinnerIds: payload.suddenDeathWinnerIds,
        });
        if (updated) {
          setActiveTournament(updated);
          setStatusBanner(
            updated.status === 'COMPLETED'
              ? `Tournament complete! Official champion crowned: ${updated.result?.champion?.displayName ?? 'Champion'}.`
              : `${activeMatch.label} result recorded into the official elimination bracket.`
          );
        }
        setActiveMatch(null);
        setScreen('LOBBY');
        await refreshHub();
      } finally {
        setIsBusy(false);
      }
    },
    [activeMatch, activeTournament, refreshHub, service]
  );

  const handleReturnToHub = () => {
    setActiveTournament(null);
    setIsSpectatorMode(false);
    setStatusBanner(null);
    setNotFoundSlug(null);
    syncBrowserRoomUrl(null);
    onClearRoomRoute?.();
    setScreen('HUB');
    void refreshHub();
  };

  return (
    <div
      data-testid="tournament-workspace"
      className="relative z-10 w-full px-3 sm:px-5 pt-3 sm:pt-5"
    >
      {notFoundSlug && screen === 'HUB' && (
        <div
          data-testid="room-not-found-banner"
          role="alert"
          className="mx-auto mb-4 max-w-6xl rounded-2xl border border-[#F97360]/65 bg-[#32121B]/95 px-4 py-3 text-xs sm:text-sm font-semibold text-[#FCA5A5]"
        >
          Tournament room “{notFoundSlug}” was not found or has expired. Browse open rooms below or create a new tournament.
        </div>
      )}

      {screen === 'HUB' && (
        <TournamentHub
          discoverable={discoverList}
          myTournaments={myTournaments}
          lockedCategory={lockedCategory}
          filters={filters}
          onUpdateFilters={setFilters}
          onBackToLobby={() => {
            if (typeof window !== 'undefined' && window.history?.replaceState) {
              const rootPath = window.location.pathname.startsWith('/quizzes/ielts-prep-quiz')
                ? '/quizzes/ielts-prep-quiz'
                : '/quizzes/trc-quiz-arena';
              window.history.replaceState(null, '', rootPath);
            }
            onClearRoomRoute?.();
            onExitTournaments();
          }}
          onOpenCreateWizard={() => {
            setStatusBanner(null);
            setScreen('CREATE');
          }}
          onSelectTournament={(id) => void openLobby(id, false)}
          onRequestJoin={(summary) => void handleJoinFromSummary(summary)}
          onRequestSpectate={(summary) => void openLobby(summary.id, true)}
          onResetDemos={() => {
            void service.resetDemoTournaments().then(() => refreshHub());
          }}
        />
      )}

      {screen === 'DIRECT_ENTRY' && activeTournament && (
        <DirectRoomEntryScreen
          tournament={activeTournament}
          viewerUserId={viewerUserId}
          viewerDisplayName={playerName}
          spectateToken={initialSpectateToken}
          isBusy={isBusy}
          onJoinAsContestant={handleDirectEntryJoin}
          onWatchAsSpectator={() =>
            openLobby(activeTournament.id, true, initialSpectateToken)
          }
          onEnterRegisteredSeat={() => {
            setIsSpectatorMode(false);
            syncBrowserRoomUrl(activeTournament.inviteSlug);
            setScreen('LOBBY');
          }}
          onBackToHub={handleReturnToHub}
        />
      )}

      {screen === 'CREATE' && (
        <CreateTournamentWizard
          defaultHostName={playerName}
          defaultHostAvatarId={playerAvatarId}
          onCancel={() => setScreen('HUB')}
          onCreate={handleCreateTournament}
        />
      )}

      {screen === 'LOBBY' && activeTournament && (
        <TournamentLobby
          tournament={activeTournament}
          viewerUserId={viewerUserId}
          isSpectator={isSpectatorMode}
          isBusy={isBusy}
          statusBanner={statusBanner}
          oneTimeRoomCode={
            oneTimeRoomCode ??
            (service instanceof HttpTournamentService
              ? service.getRevealedOneTimeRoomCode(activeTournament.id)
              : null)
          }
          onBackToHub={handleReturnToHub}
          onJoinClick={() =>
            void handleJoinFromSummary(
              tournamentToPublicSummary(activeTournament, viewerUserId)
            )
          }
          onCheckIn={() =>
            void withActiveUpdate(async (t) => ({
              tournament: await service.checkInContestant(t.id, viewerUserId),
              banner: 'Checked in! You are confirmed ready for Round 1.',
            }))
          }
          onStartTournament={() =>
            void withActiveUpdate(async (t) => {
              const res = await service.startTournament(t.id, t.organizerId);
              return {
                tournament: res.tournament,
                banner: res.success
                  ? 'Tournament launched! Rules are now locked and Round 1 heats are live.'
                  : res.error ?? 'Could not start tournament.',
              };
            })
          }
          onTogglePauseRegistration={() =>
            void withActiveUpdate(async (t) => {
              const next = await service.toggleRegistrationPause(
                t.id,
                t.organizerId
              );
              return {
                tournament: next,
                banner:
                  next?.status === 'REGISTRATION_PAUSED'
                    ? 'Registration paused by organizer.'
                    : 'Registration reopened.',
              };
            })
          }
          onToggleRoomLock={(lock) =>
            void withActiveUpdate(async (t) => {
              const res = await service.updateRoomLock(
                t.id,
                t.organizerId,
                lock
              );
              return {
                tournament: res.tournament,
                banner: res.success
                  ? lock
                    ? 'Contestant room locked with a 6-digit access code.'
                    : 'Contestant room unlocked for open entry.'
                  : res.error,
              };
            })
          }
          onRotateRoomCode={() =>
            void withActiveUpdate(async (t) => {
              const res = await service.rotateRoomCode(t.id, t.organizerId);
              if (res.success && res.newCode) {
                setOneTimeRoomCode(res.newCode);
              }
              return {
                tournament: res.tournament,
                banner: res.success
                  ? `Access code rotated to ${res.newCode}. Previous code is now invalid.`
                  : res.error,
              };
            })
          }
          onFillDemoContestants={(targetCount) =>
            void withActiveUpdate(async (t) => {
              const next = await service.fillDemoContestants(t.id, targetCount);
              return {
                tournament: next,
                banner: next
                  ? `Filled roster to ${next.contestants.length}/${next.settings.maxCapacity} simulated demo competitors.`
                  : 'Unable to fill demo competitors.',
              };
            })
          }
          onCancelTournament={() =>
            void withActiveUpdate(async (t) => {
              const res = await service.cancelTournament(t.id, t.organizerId);
              return {
                tournament: res.tournament,
                banner: res.success
                  ? 'Tournament cancelled before launch.'
                  : res.error,
              };
            })
          }
          onPlayMatch={(m) => {
            setActiveMatch(m);
            setIsSpectatorMode(false);
            setScreen('MATCH');
          }}
          onWatchMatch={(m) => {
            setActiveMatch(m);
            setIsSpectatorMode(true);
            setScreen('MATCH');
          }}
          onSimulateRemainingRound={() =>
            void withActiveUpdate(async (t) => {
              const next = await service.advanceTournament(t.id, false);
              return {
                tournament: next,
                banner: next
                  ? `Simulated pending AI heats in Round ${t.bracket?.currentRoundNumber ?? 1}.`
                  : 'No heats simulated.',
              };
            })
          }
          onSimulateEntireTournament={() =>
            void withActiveUpdate(async (t) => {
              let current: Tournament | null = t;
              let guard = 0;
              while (current && current.status === 'LIVE' && guard < 12) {
                current = await service.advanceTournament(current.id, true);
                guard += 1;
              }
              return {
                tournament: current,
                banner:
                  current?.status === 'COMPLETED'
                    ? `Tournament simulated to completion! Champion: ${current.result?.champion?.displayName ?? 'Champion'}.`
                    : 'Advanced bracket rounds.',
              };
            })
          }
          onSwitchToSpectator={() => {
            if (!activeTournament) return;
            void openLobby(activeTournament.id, true, activeTournament.spectatorToken);
          }}
        />
      )}

      {screen === 'MATCH' && activeTournament && activeMatch && (
        service instanceof HttpTournamentService ? (
          <ServerTournamentMatchRunner
            tournament={activeTournament}
            match={activeMatch}
            viewerUserId={viewerUserId}
            isSpectator={isSpectatorMode}
            spectateToken={initialSpectateToken}
            service={service}
            onExitMatch={() => {
              setActiveMatch(null);
              setScreen('LOBBY');
              void openLobby(activeTournament.id, isSpectatorMode, initialSpectateToken);
            }}
            onMatchFinished={() => {
              void openLobby(activeTournament.id, isSpectatorMode, initialSpectateToken);
            }}
          />
        ) : (
          <TournamentMatchRunner
            tournament={activeTournament}
            match={activeMatch}
            viewerUserId={viewerUserId}
            isSpectator={isSpectatorMode}
            soundEnabled={soundEnabled}
            selectedHostId={selectedHostId}
            studioOutfitId={studioOutfitId}
            studioNameplateId={studioNameplateId}
            questionHistoryService={questionHistoryService}
            onRecordUsedQuestions={(qIds) => {
              void service
                .recordTournamentUsedQuestions(activeTournament.id, qIds)
                .then((updated) => {
                  if (updated) setActiveTournament(updated);
                });
            }}
            onExitMatch={() => {
              setActiveMatch(null);
              setScreen('LOBBY');
            }}
            onCompleteMatch={(payload) => void handleCompleteMatch(payload)}
          />
        )
      )}

      {/* Secure 6-Digit Room Code Entry Modal */}
      {codeModalTournament && (
        <RoomCodeModal
          tournament={codeModalTournament}
          onClose={() => setCodeModalTournament(null)}
          onVerifyAndJoin={handleSubmitRoomCode}
          onSpectateInstead={
            codeModalTournament.allowSpectators &&
            codeModalTournament.allowSpectatorsWithoutCode
              ? () => {
                  const targetId = codeModalTournament.id;
                  setCodeModalTournament(null);
                  void openLobby(targetId, true);
                }
              : undefined
          }
        />
      )}
    </div>
  );
};

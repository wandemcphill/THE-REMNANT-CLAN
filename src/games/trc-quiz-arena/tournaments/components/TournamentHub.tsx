import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Coins,
  Eye,
  Gauge,
  Lock,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trophy,
  Unlock,
  Users,
} from 'lucide-react';
import { CATEGORY_LABEL_MAP } from '../../data/categories';
import { ContestantAvatar } from '../../components/ContestantPodiums';
import { TrcBrandLockup } from '../../components/TrcBrandLockup';
import type { CompetitiveMode } from '../../types';
import type { MyTournamentsResponse } from '../TournamentService';
import type {
  ArtworkThemeId,
  TournamentEntryType,
  TournamentFilters,
  TournamentMatchFormat,
  TournamentPublicSummary,
  TournamentStatus,
} from '../types';

interface TournamentHubProps {
  discoverable: TournamentPublicSummary[];
  myTournaments: MyTournamentsResponse;
  lockedCategory?: import('../../types').SpecificCategoryId;
  filters: TournamentFilters;
  onUpdateFilters: (next: TournamentFilters) => void;
  onOpenCreateWizard: () => void;
  onSelectTournament: (tournamentId: string) => void;
  onRequestJoin: (summary: TournamentPublicSummary) => void;
  onRequestSpectate: (summary: TournamentPublicSummary) => void;
  onResetDemos: () => void;
  onBackToLobby: () => void;
}

const ARTWORK_STRIP_COLORS: Record<ArtworkThemeId, string> = {
  'royal-gold': '#F5B731',
  'electric-cyan': '#38BDF8',
  'emerald-pitch': '#10B981',
  'crimson-stage': '#F97360',
  'violet-prime': '#A855F7',
};

function formatRelativeStart(iso: string, status: TournamentStatus): string {
  if (status === 'LIVE') return 'Live Now';
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'CANCELLED') return 'Cancelled';
  if (status === 'REGISTRATION_PAUSED') return 'Reg. Paused';
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (diffMin <= 0) return 'Starting soon';
  if (diffMin < 60) return `Starts in ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const rem = diffMin % 60;
  return rem > 0 ? `Starts in ${hrs}h ${rem}m` : `Starts in ${hrs}h`;
}

function formatMatchFormatLabel(format: TournamentMatchFormat): string {
  return format === 2 ? '1v1 Match' : `${format}-Player Heats`;
}

export const TournamentHub: React.FC<TournamentHubProps> = ({
  discoverable,
  myTournaments,
  lockedCategory,
  filters,
  onUpdateFilters,
  onOpenCreateWizard,
  onSelectTournament,
  onRequestJoin,
  onRequestSpectate,
  onResetDemos,
  onBackToLobby,
}) => {
  const [section, setSection] = useState<'discover' | 'mine'>('discover');

  const mineTotalCount = useMemo(() => {
    const ids = new Set([
      ...myTournaments.created.map((t) => t.id),
      ...myTournaments.joined.map((t) => t.id),
    ]);
    return ids.size;
  }, [myTournaments]);

  const renderTournamentCard = (item: TournamentPublicSummary) => {
    const catMeta = CATEGORY_LABEL_MAP[item.category];
    const accent = ARTWORK_STRIP_COLORS[item.artworkTheme] ?? '#38BDF8';
    const isFull = item.remainingSeats === 0;
    const canJoin =
      !item.isUserJoined &&
      item.status === 'UPCOMING' &&
      !isFull;
    const canWatch = item.allowSpectators;

    return (
      <article
        key={item.id}
        data-testid={`tournament-card-${item.id}`}
        className="trc-panel-strong relative flex flex-col justify-between overflow-hidden rounded-2xl p-4 sm:p-5"
      >
        {/* Subtle Top Artwork Accent Bar */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{ backgroundColor: accent }}
        />

        <div>
          {/* Clean Unboxed Top Metadata Line (Zero Pill Sandwiches) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <div className="flex items-center gap-1.5 font-semibold">
              {item.competitiveMode === 'SPEED_CHALLENGE' ? (
                <Gauge className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
              ) : item.competitiveMode === 'ELADA_LADDER' ? (
                <Trophy className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              )}
              <span
                className={
                  item.competitiveMode === 'SPEED_CHALLENGE'
                    ? 'text-[#FDE68A]'
                    : item.competitiveMode === 'ELADA_LADDER'
                      ? 'text-emerald-300'
                      : 'text-sky-300'
                }
              >
                {item.competitiveMode === 'SPEED_CHALLENGE'
                  ? 'Speed Challenge'
                  : item.competitiveMode === 'ELADA_LADDER'
                    ? 'Elada Ladder'
                    : 'Risk & Reward'}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-200">
                {formatMatchFormatLabel(item.matchFormat)}
              </span>
            </div>

            <div className="flex items-center gap-2 font-semibold">
              {item.isRoomLocked ? (
                <span className="inline-flex items-center gap-1 text-[#F5B731]">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Locked</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open</span>
                </span>
              )}
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span
                className={
                  item.status === 'LIVE'
                    ? 'text-emerald-300'
                    : item.status === 'COMPLETED'
                      ? 'text-slate-400'
                      : 'text-sky-200'
                }
              >
                {formatRelativeStart(item.scheduledStartIso, item.status)}
              </span>
            </div>
          </div>

          {/* Primary Title + Organizer */}
          <h3 className="trc-display mt-2 text-lg font-extrabold text-white leading-snug">
            <button
              type="button"
              data-testid={`open-tournament-title-${item.id}`}
              onClick={() => onSelectTournament(item.id)}
              className="text-left hover:text-[#FDE68A] transition-colors cursor-pointer"
            >
              {item.title}
            </button>
          </h3>
          <p className="mt-1 text-xs text-slate-300 line-clamp-2 leading-relaxed">
            {item.description}
          </p>

          {/* Organizer + Category */}
          <div className="mt-3 flex items-center gap-2.5">
            <ContestantAvatar
              avatarId={item.organizerAvatarId}
              accentHex={accent}
              size={30}
              label={item.organizerName}
            />
            <div className="min-w-0 flex-1 text-xs">
              <div className="font-semibold text-white truncate">
                Host: {item.organizerName}
              </div>
              <div className="text-slate-400 truncate">
                {catMeta?.label ?? item.category} · {item.questionsPerMatch} Qs/match · Top {item.advancingPerMatch} advance
              </div>
            </div>
          </div>

          {/* Key Quantitative Metrics Strip */}
          <div className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl border border-slate-800/90 bg-[#080F26]/90 p-2.5 text-center">
            <div>
              <div className="text-[10px] text-slate-400">Competitors</div>
              <div className="trc-mono text-sm font-bold text-white">
                {item.registeredCount}/{item.maxCapacity}
              </div>
              <div className="text-[10px] text-sky-300">
                {item.remainingSeats > 0
                  ? `${item.remainingSeats} left`
                  : 'Full'}
              </div>
            </div>

            <div className="border-x border-slate-800/90 px-1">
              <div className="text-[10px] text-slate-400">Entry (Demo)</div>
              <div
                className={`trc-mono text-sm font-bold ${
                  item.entryType === 'COIN_ENTRY'
                    ? 'text-[#FDE68A]'
                    : 'text-emerald-300'
                }`}
              >
                {item.entryType === 'COIN_ENTRY'
                  ? `${item.entryFeeCoins} Coins`
                  : 'Free'}
              </div>
              <div className="text-[10px] text-slate-400">
                {item.entryType === 'COIN_ENTRY'
                  ? `Pool ${item.netPrizePoolCoins.toLocaleString()}`
                  : 'No Fee'}
              </div>
            </div>

            <div>
              <div className="text-[10px] text-slate-400">Spectators</div>
              <div className="trc-mono text-sm font-bold text-white">
                {canWatch ? item.spectatorCount : 'Off'}
              </div>
              <div className="text-[10px] text-slate-400">
                {canWatch
                  ? item.isRoomLocked && item.allowSpectatorsWithoutCode
                    ? 'No Code'
                    : 'View Only'
                  : 'Private'}
              </div>
            </div>
          </div>

          {item.championName && (
            <div className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#FDE68A]">
              <Trophy className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
              <span>Champion: {item.championName}</span>
            </div>
          )}
        </div>

        {/* Clear Action Footer */}
        <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
          {item.isUserJoined || item.isUserOrganizer ? (
            <button
              type="button"
              data-testid={`open-room-btn-${item.id}`}
              onClick={() => onSelectTournament(item.id)}
              className="trc-btn-gold flex-1 min-h-[42px] rounded-xl px-3.5 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap"
            >
              {item.isUserOrganizer ? 'Manage Room' : 'Open Room'}
            </button>
          ) : canJoin ? (
            <button
              type="button"
              data-testid={`join-tournament-btn-${item.id}`}
              onClick={() => onRequestJoin(item)}
              className="trc-btn-gold flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl px-3.5 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap"
            >
              {item.isRoomLocked && (
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{item.isRoomLocked ? 'Enter Code & Join' : 'Join Tournament'}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid={`view-details-btn-${item.id}`}
              onClick={() => onSelectTournament(item.id)}
              className="trc-btn-ghost flex-1 min-h-[42px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              {item.status === 'COMPLETED' ? 'View Results' : 'View Room'}
            </button>
          )}

          {canWatch && (
            <button
              type="button"
              data-testid={`watch-tournament-btn-${item.id}`}
              onClick={() => onRequestSpectate(item)}
              className="trc-btn-ghost inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl px-3.5 text-xs font-semibold text-sky-300 cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Watch</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div
      data-testid="tournament-hub"
      className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-5"
    >
      <div>
        {/* Top Broadcast Bar */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              data-testid="tournaments-back-lobby-btn"
              onClick={onBackToLobby}
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span className="hidden sm:inline">Arena</span>
            </button>
            <TrcBrandLockup compact />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetDemos}
              title="Reset local demo tournaments"
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Reset Demo</span>
            </button>
            <button
              type="button"
              data-testid="create-tournament-cta"
              onClick={onOpenCreateWizard}
              className="trc-btn-gold inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-4 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              <span>Create Tournament</span>
            </button>
          </div>
        </header>

        {/* Hero Banner + Primary Destination Tabs */}
        <section className="mt-4 trc-panel-gold rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#F5B731]">
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lockedCategory === 'english-language' ? 'IELTS Prep Quiz · English tournaments' : 'TRC Multiplayer Tournaments · Local Simulation Demo'}</span>
            </div>
            <h1 className="trc-display mt-1 text-2xl sm:text-3xl font-extrabold text-white">
              {lockedCategory === 'english-language' ? 'Compete, Host, or Watch IELTS Prep Quiz Live' : 'Compete, Host, or Watch Live Elimination Brackets'}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-200 max-w-2xl">
              Up to 60 competitors per tournament across 1v1, 3-, 4-, and 6-player heats in Speed Challenge, Risk &amp; Reward, or Elada Match — Ladder Match. Universal speed scoring (+200 max in 0–5s) and −150 penalties remain active.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Tournament Hub sections"
            className="inline-flex items-center gap-1 rounded-xl bg-[#09112A] p-1 border border-slate-700/70 shrink-0 self-start lg:self-center"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'discover'}
              data-testid="hub-tab-discover"
              onClick={() => setSection('discover')}
              className={`min-h-[38px] rounded-lg px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
                section === 'discover'
                  ? 'bg-[#17306B] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Discover ({discoverable.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'mine'}
              data-testid="hub-tab-mine"
              onClick={() => setSection('mine')}
              className={`min-h-[38px] rounded-lg px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
                section === 'mine'
                  ? 'bg-[#17306B] text-[#FDE68A]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              My Tournaments ({mineTotalCount})
            </button>
          </div>
        </section>

        {section === 'discover' ? (
          <>
            {/* Search & Multi-Dimension Filters */}
            <section
              aria-label="Search and filter tournaments"
              className="mt-4 trc-panel rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3"
            >
              <div className="flex flex-col md:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    data-testid="tournament-search-input"
                    aria-label="Search tournaments by title, host, or topic"
                    value={filters.searchQuery ?? ''}
                    onChange={(e) =>
                      onUpdateFilters({ ...filters, searchQuery: e.target.value })
                    }
                    placeholder="Search tournaments by title, host, or category…"
                    className="w-full min-h-[42px] rounded-xl border border-slate-700/80 bg-[#080F26] pl-10 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>

                {/* Mode Filter */}
                <select
                  aria-label="Filter by game mode"
                  data-testid="filter-mode-select"
                  value={filters.competitiveMode ?? 'ALL'}
                  onChange={(e) =>
                    onUpdateFilters({
                      ...filters,
                      competitiveMode: e.target.value as CompetitiveMode | 'ALL',
                    })
                  }
                  className="min-h-[42px] rounded-xl border border-slate-700/80 bg-[#080F26] px-3 text-xs font-semibold text-slate-100 focus:border-[#38BDF8] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Game Modes</option>
                  <option value="SPEED_CHALLENGE">Speed Challenge</option>
                  <option value="RISK_REWARD">Risk &amp; Reward</option>
                  <option value="ELADA_LADDER">Elada Match — Ladder Match</option>
                </select>

                {/* Match Format Filter */}
                <select
                  aria-label="Filter by match format"
                  data-testid="filter-format-select"
                  value={String(filters.matchFormat ?? 'ALL')}
                  onChange={(e) =>
                    onUpdateFilters({
                      ...filters,
                      matchFormat:
                        e.target.value === 'ALL'
                          ? 'ALL'
                          : (Number(e.target.value) as TournamentMatchFormat),
                    })
                  }
                  className="min-h-[42px] rounded-xl border border-slate-700/80 bg-[#080F26] px-3 text-xs font-semibold text-slate-100 focus:border-[#38BDF8] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Match Formats</option>
                  <option value="2">1v1 Matches</option>
                  <option value="3">3-Player Heats</option>
                  <option value="4">4-Player Heats</option>
                  <option value="6">6-Player Heats</option>
                </select>

                {/* Entry Type Filter */}
                <select
                  aria-label="Filter by entry type"
                  data-testid="filter-entry-select"
                  value={filters.entryType ?? 'ALL'}
                  onChange={(e) =>
                    onUpdateFilters({
                      ...filters,
                      entryType: e.target.value as TournamentEntryType | 'ALL',
                    })
                  }
                  className="min-h-[42px] rounded-xl border border-slate-700/80 bg-[#080F26] px-3 text-xs font-semibold text-slate-100 focus:border-[#38BDF8] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">Free &amp; Coin Entry</option>
                  <option value="FREE">Free Entry</option>
                  <option value="COIN_ENTRY">Coin Entry (Demo)</option>
                </select>

                {/* Open/Locked Filter */}
                <select
                  aria-label="Filter by room lock"
                  data-testid="filter-lock-select"
                  value={filters.lockFilter ?? 'ALL'}
                  onChange={(e) =>
                    onUpdateFilters({
                      ...filters,
                      lockFilter: e.target.value as 'ALL' | 'OPEN' | 'LOCKED',
                    })
                  }
                  className="min-h-[42px] rounded-xl border border-slate-700/80 bg-[#080F26] px-3 text-xs font-semibold text-slate-100 focus:border-[#38BDF8] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">Open &amp; Locked</option>
                  <option value="OPEN">Open Rooms</option>
                  <option value="LOCKED">Locked (6-Digit Code)</option>
                </select>
              </div>

              {/* Status Quick-Filter Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['ALL', 'All Statuses'],
                      ['UPCOMING', 'Upcoming'],
                      ['LIVE', 'Live Now'],
                      ['COMPLETED', 'Completed'],
                    ] as Array<[TournamentStatus | 'ALL', string]>
                  ).map(([val, label]) => {
                    const active = (filters.status ?? 'ALL') === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        data-testid={`filter-status-${val}`}
                        onClick={() => onUpdateFilters({ ...filters, status: val })}
                        className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[#38BDF8] bg-[#142C66] text-white'
                            : 'border-slate-700/70 bg-[#080F26] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Coins className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                  <span>
                    Demo prototype — simulated AI competitors &amp; coin previews only
                  </span>
                </div>
              </div>
            </section>

            {/* Discover Directory Grid */}
            <section
              aria-label="Discoverable tournaments"
              className="mt-4"
            >
              {discoverable.length === 0 ? (
                <div className="trc-panel rounded-2xl p-8 text-center">
                  <Users className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
                  <h2 className="trc-display mt-2 text-lg font-bold text-white">
                    No Tournaments Match Your Filters
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-400">
                    Clear your filters or create a brand-new tournament with your exact rules.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilters({
                          searchQuery: '',
                          competitiveMode: 'ALL',
                          matchFormat: 'ALL',
                          entryType: 'ALL',
                          lockFilter: 'ALL',
                          status: 'ALL',
                        })
                      }
                      className="trc-btn-ghost min-h-[42px] rounded-xl px-4 text-xs font-semibold text-white cursor-pointer"
                    >
                      Clear Filters
                    </button>
                    <button
                      type="button"
                      onClick={onOpenCreateWizard}
                      className="trc-btn-gold min-h-[42px] rounded-xl px-4 text-xs font-extrabold cursor-pointer"
                    >
                      Create Tournament
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {discoverable.map(renderTournamentCard)}
                </div>
              )}
            </section>
          </>
        ) : (
          /* MY TOURNAMENTS VIEW */
          <div className="mt-4 flex flex-col gap-5" data-testid="my-tournaments-view">
            {/* Active & Upcoming */}
            <section>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h2 className="trc-display text-base font-bold text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-sky-300" aria-hidden="true" />
                  <span>
                    Active &amp; Upcoming ({myTournaments.active.length + myTournaments.upcoming.length})
                  </span>
                </h2>
              </div>
              {myTournaments.active.length + myTournaments.upcoming.length === 0 ? (
                <div className="trc-panel rounded-2xl p-6 text-center text-xs sm:text-sm text-slate-300">
                  You have not joined or created an active tournament yet. Discover an open room or launch your own!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[...myTournaments.active, ...myTournaments.upcoming].map(
                    renderTournamentCard
                  )}
                </div>
              )}
            </section>

            {/* Created by You */}
            {myTournaments.created.length > 0 && (
              <section>
                <h2 className="trc-display text-base font-bold text-white mb-2.5">
                  Created by You ({myTournaments.created.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {myTournaments.created.map(renderTournamentCard)}
                </div>
              </section>
            )}

            {/* Completed & Results */}
            {myTournaments.completed.length > 0 && (
              <section>
                <h2 className="trc-display text-base font-bold text-white mb-2.5">
                  Completed Results ({myTournaments.completed.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {myTournaments.completed.map(renderTournamentCard)}
                </div>
              </section>
            )}

            {/* Spectator History */}
            {myTournaments.spectatorHistory.length > 0 && (
              <section>
                <h2 className="trc-display text-base font-bold text-white mb-2.5 flex items-center gap-2">
                  <Eye className="w-4 h-4 text-sky-300" aria-hidden="true" />
                  <span>Recently Watched ({myTournaments.spectatorHistory.length})</span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {myTournaments.spectatorHistory.map(renderTournamentCard)}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      <footer className="mt-6 text-center text-xs text-slate-400 py-2">
        {lockedCategory === 'english-language' ? 'IELTS Prep Quiz Tournaments · English-only practice rooms' : 'TRC Quiz Arena Tournaments · Up to 60 Competitors · Simulated Local Prototype (No Real Transactions)'}
      </footer>
    </div>
  );
};

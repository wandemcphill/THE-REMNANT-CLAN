'use client';

/**
 * TRC WHOT ARENA — networked lobby panels (quick match, rooms, competitions, tournaments, leaderboards).
 *
 * Every number here is rendered from a server response. The client never decides a stake, a prize, a seat or a result.
 * Real-value options are hidden/disabled unless `/api/whot/config` says they are active.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Users, X } from 'lucide-react';
import { calculatePrizePool, PRIZE_PRESETS } from '@/lib/games/whot/marketplace/finance';
import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';
import {
  whotApi,
  type LeaderboardEntry,
  type PlayerStatsRow,
  type QueueStatus,
  type RoomListing,
  type TournamentListing,
  type WhotConfig,
} from '@/games/trc-whot-arena/game/network/trcNetworkAdapter';

// ── shared bits ───────────────────────────────────────────────────────────────

function Shell({ title, subtitle, onClose, children, testId }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <div className="fixed inset-0 z-40 flex items-stretch justify-center bg-black/80 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title} data-testid={testId}>
      <div className="flex h-full w-full max-w-3xl flex-col overflow-hidden border-white/10 bg-[#0D0F16] text-[#E7E9EE] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl sm:border">
        <header className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="font-[family-name:var(--font-trc-display)] text-lg font-extrabold text-white">{title}</h2>
            {subtitle && <p className="text-xs text-[#9EA4B3]">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg border border-white/15 p-2 text-[#C8CDD8] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

const inputCls = 'w-full rounded-lg border border-white/15 bg-[#0A0C12] px-3 py-2 text-sm text-white placeholder:text-[#6B7385]';
const btnPrimary = 'rounded-lg bg-[#F5C542] px-4 py-2.5 text-sm font-extrabold text-[#070709] hover:bg-[#ffd45c] disabled:cursor-not-allowed disabled:opacity-50';
const btnGhost = 'rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-[#E7E9EE] hover:bg-white/10 disabled:opacity-50';

function Banner({ kind, children }: { kind: 'error' | 'info' | 'ok'; children: React.ReactNode }) {
  const cls = kind === 'error' ? 'border-[#FF4D2E]/50 bg-[#1B1214] text-[#FFB4A6]' : kind === 'ok' ? 'border-[#2CEAA3]/40 bg-[#0D1E19] text-[#2CEAA3]' : 'border-white/15 bg-[#121622] text-[#C8CDD8]';
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`mb-3 rounded-lg border px-3 py-2 text-xs ${cls}`}>
      {children}
    </div>
  );
}

function usePoll(fn: () => Promise<void>, ms: number, enabled = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    let t: number | undefined;
    const run = async () => {
      if (stop) return;
      if (document.visibilityState === 'visible') await ref.current();
      if (!stop) t = window.setTimeout(run, ms);
    };
    void run();
    return () => {
      stop = true;
      if (t) window.clearTimeout(t);
    };
  }, [ms, enabled]);
}

const trc = (n: number) => `${n.toLocaleString()} TRC`;

function PrizeBox({ stake, players, preset }: { stake: number; players: number; preset: keyof typeof PRIZE_PRESETS }) {
  if (stake <= 0) return <div className="rounded-lg border border-white/10 bg-[#121622] p-3 text-xs text-[#9EA4B3]">Free table. No stake, no prize pool.</div>;
  let b;
  try {
    b = calculatePrizePool({ buyInPerPlayer: stake, participantCount: players, formula: PRIZE_PRESETS[preset] });
  } catch {
    return null;
  }
  return (
    <div data-testid="prize-breakdown" className="rounded-lg border border-[#F5C542]/30 bg-[#17140D] p-3 text-xs text-[#E7E9EE]">
      <div className="font-bold text-[#F5C542]">Prize breakdown (full table of {players})</div>
      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 tabular-nums">
        <span>Buy-ins</span>
        <span className="text-right">{trc(b.grossPool)}</span>
        <span>TRC commission (fixed 10%)</span>
        <span className="text-right">-{trc(b.houseCommissionAmount)}</span>
        <span className="font-bold">Prize pool</span>
        <span className="text-right font-bold">{trc(b.netPrizePool)}</span>
        <span>1st</span>
        <span className="text-right">{trc(b.payouts.first)}</span>
        {b.payouts.second > 0 && (
          <>
            <span>2nd</span>
            <span className="text-right">{trc(b.payouts.second)}</span>
          </>
        )}
        {b.payouts.third > 0 && (
          <>
            <span>3rd</span>
            <span className="text-right">{trc(b.payouts.third)}</span>
          </>
        )}
      </div>
      <p className="mt-1.5 text-[11px] text-[#9EA4B3]">Your buy-in is reserved in escrow when you join and returned automatically if the game is cancelled.</p>
    </div>
  );
}

function useConfig() {
  const [config, setConfig] = useState<WhotConfig | null>(null);
  useEffect(() => {
    let live = true;
    void whotApi.config().then((r) => {
      if (live && r.ok) setConfig(r as unknown as WhotConfig);
    });
    return () => {
      live = false;
    };
  }, []);
  return config;
}

function stakeOptions(config: WhotConfig | null): number[] {
  return config?.realValueEnabled ? [0, ...(config.stakeTiers ?? [])] : [0];
}

function when(ms: number | null | undefined): string {
  if (!ms) return 'On demand';
  return new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// ── Quick match ───────────────────────────────────────────────────────────────

export function QuickMatchPanel({ onEnterMatch, onClose }: { onEnterMatch: (matchId: string) => void; onClose: () => void }) {
  const config = useConfig();
  const [stake, setStake] = useState(0);
  const [wagerTermsAccepted, setWagerTermsAccepted] = useState(false);
  const [players, setPlayers] = useState(2);
  const [rulesetId, setRulesetId] = useState('TRC_WHOT_STANDARD_V1');
  const [status, setStatus] = useState<QueueStatus>({ state: 'idle' });
  const [lobby, setLobby] = useState<{ stakeTrc: number; playerCount: number; waiting: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const queuedRef = useRef(false);

  const rulesets = config?.rulesets ?? [];
  const eligible = rulesets.filter((r) => (stake > 0 ? r.approvedForPaidCompetitive : true) && players >= r.minPlayers && players <= r.maxPlayers);

  const poll = useCallback(async () => {
    const r = await whotApi.queueStatus();
    if (!r.ok) {
      if (r.status === 401) setError(r.error);
      return;
    }
    setStatus(r.status);
    setLobby(r.lobby ?? []);
    queuedRef.current = r.status.state === 'queued';
    if (r.status.state === 'matched') onEnterMatch(r.status.matchId);
  }, [onEnterMatch]);
  usePoll(poll, 2000);

  useEffect(() => {
    if (eligible.length > 0 && !eligible.some((r) => r.id === rulesetId)) setRulesetId(eligible[0].id);
  }, [eligible, rulesetId]);

  // Never leave a hidden reservation behind when the panel is closed while waiting.
  useEffect(
    () => () => {
      if (queuedRef.current) void whotApi.queueLeave();
    },
    []
  );

  const join = async () => {
    setBusy(true);
    setError(null);
    const r = await whotApi.queueJoin({ rulesetId, playerCount: players, stake, termsAccepted: stake > 0 && wagerTermsAccepted });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setStatus(r.status);
    if (r.status.state === 'matched') onEnterMatch(r.status.matchId);
  };
  const leave = async () => {
    setBusy(true);
    await whotApi.queueLeave();
    setBusy(false);
    setStatus({ state: 'idle' });
  };

  const queued = status.state === 'queued' ? status : null;
  const waiting = lobby.find((b) => b.stakeTrc === stake && b.playerCount === players)?.waiting ?? 0;

  return (
    <Shell title="Quick Match" subtitle="Play real people at exactly your stake. Stakes are never mixed and there are no computer players in paid games." onClose={onClose} testId="quick-match-panel">
      {error && <Banner kind="error">{error}</Banner>}
      {config && !config.enabled && <Banner kind="info">WHOT ARENA online play is switched off right now.</Banner>}
      {config && config.enabled && !config.realValueEnabled && <Banner kind="info">Paid tables are not enabled yet. Free quick matches are open to everyone.</Banner>}

      {queued ? (
        <div className="space-y-3" data-testid="queue-waiting">
          <div className="rounded-xl border border-[#2CEAA3]/40 bg-[#0D1E19] p-4 text-center">
            <div className="font-[family-name:var(--font-trc-display)] text-lg font-bold text-white">Finding opponents…</div>
            <div className="mt-1 text-xs text-[#C8CDD8]">
              {queued.stakeTrc > 0 ? `${trc(queued.stakeTrc)} table` : 'Free table'} · {queued.playerCount} players · waited {queued.waitingForSeconds}s · {queued.queuedPlayers} in queue
            </div>
            {queued.stakeTrc > 0 && <div className="mt-1 text-[11px] text-[#F5C542]">Your stake is reserved and returns instantly if you cancel or nobody joins.</div>}
          </div>
          <button type="button" className={`${btnGhost} w-full`} onClick={leave} disabled={busy}>
            Cancel and return my stake
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <label className="block text-xs font-semibold text-[#C8CDD8]">
            Stake
            <div className="mt-1 flex flex-wrap gap-2">
              {stakeOptions(config).map((s) => (
                <button key={s} type="button" onClick={() => { setStake(s); setWagerTermsAccepted(false); }} aria-pressed={stake === s} className={`rounded-lg border px-3 py-2 text-sm font-bold ${stake === s ? 'border-[#F5C542] bg-[#F5C542]/15 text-[#F5C542]' : 'border-white/15 text-[#E7E9EE]'}`}>
                  {s === 0 ? 'Free' : trc(s)}
                </button>
              ))}
            </div>
          </label>
          <label className="block text-xs font-semibold text-[#C8CDD8]">
            Players
            <div className="mt-1 flex gap-2">
              {[2, 3, 4].map((n) => (
                <button key={n} type="button" onClick={() => setPlayers(n)} aria-pressed={players === n} className={`rounded-lg border px-4 py-2 text-sm font-bold ${players === n ? 'border-[#F5C542] bg-[#F5C542]/15 text-[#F5C542]' : 'border-white/15 text-[#E7E9EE]'}`}>
                  {n}
                </button>
              ))}
            </div>
          </label>
          <label className="block text-xs font-semibold text-[#C8CDD8]">
            Rules
            <select className={`${inputCls} mt-1`} value={rulesetId} onChange={(e) => setRulesetId(e.target.value)}>
              {eligible.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
              {eligible.length === 0 && <option value="TRC_WHOT_STANDARD_V1">TRC Standard</option>}
            </select>
            {stake > 0 && <span className="mt-1 block text-[11px] text-[#9EA4B3]">Paid tables only use rulesets approved for paid competition.</span>}
          </label>
          <PrizeBox stake={stake} players={players} preset="winner_takes_all" />
          {stake > 0 && (
            <label className="flex items-start gap-2 rounded-lg border border-[#F5C542]/25 bg-[#17140D] p-3 text-xs text-[#E7E9EE]">
              <input type="checkbox" checked={wagerTermsAccepted} onChange={(e) => setWagerTermsAccepted(e.target.checked)} className="mt-0.5" />
              <span>I confirm the {trc(stake)} TRC Coin buy-in is reserved from my wallet when I join this queue. A fixed 10% platform commission is deducted from the final pot; I receive a refund if I cancel or no match is formed.</span>
            </label>
          )}
          <div className="text-xs text-[#9EA4B3]">{waiting > 0 ? `${waiting} player${waiting === 1 ? '' : 's'} already waiting at this stake.` : 'Nobody is waiting at this stake yet. You will be first in line.'}</div>
          <button type="button" data-testid="quick-match-join" className={`${btnPrimary} w-full`} onClick={join} disabled={busy || !config?.enabled || (stake > 0 && !wagerTermsAccepted)}>
            {stake > 0 ? `Find a ${trc(stake)} match` : 'Find a free match'}
          </button>
          <p className="text-[11px] text-[#7C8496]">No opponents? You can always practise offline against the computer from the lobby.</p>
        </div>
      )}
    </Shell>
  );
}

// ── Rooms ─────────────────────────────────────────────────────────────────────

type RoomsTab = 'browse' | 'create' | 'code';

export function RoomsPanel({
  initialTab = 'browse',
  initialKind,
  initialStatus,
  initialRoomRef,
  savedRulesets = [],
  initialMaxPlayers,
  initialTitle,
  onEnterMatch,
  onWatchMatch,
  onClose,
}: {
  initialRoomRef?: { ref: string; code?: string };
  initialTab?: RoomsTab;
  initialKind?: 'casual' | 'competition';
  initialMaxPlayers?: 2 | 3 | 4 | 5 | 6;
  initialTitle?: string;
  initialStatus?: 'open' | 'live';
  savedRulesets?: WhotRuleset[];
  onEnterMatch: (matchId: string) => void;
  onWatchMatch: (matchId: string, code?: string) => void;
  onClose: () => void;
}) {
  const config = useConfig();
  const [tab, setTab] = useState<RoomsTab>(initialTab);
  const [openRef, setOpenRef] = useState<{ ref: string; code?: string } | null>(initialRoomRef ?? null);

  if (openRef) {
    return <RoomLobby roomRef={openRef.ref} code={openRef.code} onEnterMatch={onEnterMatch} onWatchMatch={onWatchMatch} onBack={() => setOpenRef(null)} onClose={onClose} />;
  }
  return (
    <Shell title="Rooms & Competitions" subtitle="Browse public tables, host your own, or join a friend with a code." onClose={onClose} testId="rooms-panel">
      <div className="mb-3 flex gap-2" role="tablist">
        {(['browse', 'create', 'code'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-lg border px-3 py-2 text-xs font-bold ${tab === t ? 'border-[#F5C542] bg-[#F5C542]/15 text-[#F5C542]' : 'border-white/15 text-[#C8CDD8]'}`}>
            {t === 'browse' ? 'Find a room' : t === 'create' ? 'Create' : 'Join by code'}
          </button>
        ))}
      </div>
      {tab === 'browse' && <RoomBrowser initialKind={initialKind} initialStatus={initialStatus} onOpen={(ref) => setOpenRef({ ref })} />}
      {tab === 'create' && <RoomCreator config={config} savedRulesets={savedRulesets} initialMaxPlayers={initialMaxPlayers} initialTitle={initialTitle} onCreated={(id) => setOpenRef({ ref: id })} />}
      {tab === 'code' && <JoinByCode onOpen={(ref, code) => setOpenRef({ ref, code })} />}
    </Shell>
  );
}

// ── Challenge and recruitment requests ────────────────────────────────────────

type RequestsTab = "challenges" | "room_seats" | "tournaments";

export function RequestsPanel({
  onOpenRoom,
  onOpenTournament,
  onPostRoom,
  onCreateTournament,
  onClose,
}: {
  onOpenRoom: (room: RoomListing) => void;
  onOpenTournament: (tournament: TournamentListing) => void;
  onPostRoom: () => void;
  onCreateTournament: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<RequestsTab>("challenges");
  const [rooms, setRooms] = useState<RoomListing[] | null>(null);
  const [tournaments, setTournaments] = useState<TournamentListing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [roomResult, tournamentResult] = await Promise.all([
      whotApi.rooms({ status: "open", seatsAvailable: true, sort: "newest", limit: 100 }),
      whotApi.tournaments({ status: "registration" }),
    ]);
    if (roomResult.ok) setRooms(roomResult.rooms);
    if (tournamentResult.ok) setTournaments(tournamentResult.tournaments);
    if (!roomResult.ok && !tournamentResult.ok) {
      setError(roomResult.error || tournamentResult.error || "Requests could not be loaded.");
    } else {
      setError(null);
    }
    setLoading(false);
  }, []);
  usePoll(load, 5000);

  const challenges = (rooms ?? []).filter((room) => room.kind === "casual" && room.maxPlayers === 2 && room.seatsTaken < room.maxPlayers);
  const openSeats = (rooms ?? []).filter((room) => room.kind === "casual" && room.maxPlayers > 2 && room.seatsTaken < room.maxPlayers);
  const recruiting = (tournaments ?? []).filter((tournament) => tournament.status === "registration" && tournament.registered < tournament.size);

  const roomCard = (room: RoomListing, kind: "challenge" | "seat") => (
    <article key={room.id} className="rounded-xl border border-white/10 bg-[#111722] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-bold text-white">{room.title}</h3>
            {kind === "challenge" ? <span className="rounded-full bg-[#F5C542]/15 px-2 py-0.5 text-[9px] font-bold uppercase text-[#F5C542]">1 vs 1 challenge</span> : <span className="rounded-full bg-[#2CEAA3]/10 px-2 py-0.5 text-[9px] font-bold uppercase text-[#2CEAA3]">Open seats</span>}
          </div>
          <p className="mt-1 text-[11px] text-[#9EA4B3]">Posted by {room.hostName} · {room.rulesetName}</p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xs font-bold tabular-nums text-[#F5C542]">{room.stakeTrc > 0 ? trc(room.stakeTrc) : "Free"}</div>
          <div className="text-[10px] text-[#9EA4B3]">per player</div>
        </div>
      </div>
      {room.description ? <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-300">{room.description}</p> : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-[#9EA4B3]">{room.seatsTaken}/{room.maxPlayers} seats · {room.maxPlayers - room.seatsTaken} open · {room.visibility === "private" ? "Private" : "Public"}</span>
        <button type="button" className={btnPrimary} onClick={() => onOpenRoom(room)}>{kind === "challenge" ? "Review & accept" : "View room"}</button>
      </div>
    </article>
  );

  return (
    <Shell
      title="Requests & Challenges"
      subtitle="Accept a direct challenge, join an advertised public room, or register for an upcoming tournament. Entry terms are confirmed in the room before you join."
      onClose={onClose}
      testId="whot-requests-panel"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Request types">
          {([
            ["challenges", "1 vs 1 challenges"],
            ["room_seats", "Public room seats"],
            ["tournaments", "Tournament recruitment"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-lg border px-3 py-2 text-xs font-bold ${tab === id ? "border-[#F5C542] bg-[#F5C542]/15 text-[#F5C542]" : "border-white/15 text-[#C8CDD8]"}`}>{label}</button>
          ))}
        </div>
        <button type="button" className={btnGhost} onClick={() => void load()}>Refresh</button>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} onClick={onPostRoom}>Post a room / challenge</button>
        <button type="button" className={btnGhost} onClick={onCreateTournament}>Recruit for a tournament</button>
      </div>

      {error ? <Banner kind="error">{error}</Banner> : null}
      {loading && !rooms && !tournaments ? <Banner kind="info">Loading open requests…</Banner> : null}

      {tab === "challenges" ? (
        challenges.length > 0 ? <div className="space-y-2">{challenges.map((room) => roomCard(room, "challenge"))}</div>
          : <Banner kind="info">No open public 1 vs 1 challenges right now. Post your own challenge with a free entry or a TRC Coin stake.</Banner>
      ) : null}

      {tab === "room_seats" ? (
        openSeats.length > 0 ? <div className="space-y-2">{openSeats.map((room) => roomCard(room, "seat"))}</div>
          : <Banner kind="info">No public rooms are currently advertising open seats.</Banner>
      ) : null}

      {tab === "tournaments" ? (
        recruiting.length > 0 ? (
          <div className="space-y-2">
            {recruiting.map((tournament) => (
              <article key={tournament.id} className="rounded-xl border border-white/10 bg-[#111722] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-white">{tournament.name}</h3>
                    <p className="mt-1 text-[11px] text-[#9EA4B3]">Organised by {tournament.organiserName} · {tournament.rulesetName}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-xs font-bold tabular-nums text-[#F5C542]">{tournament.stakeTrc > 0 ? trc(tournament.stakeTrc) : "Free"}</div>
                    <div className="text-[10px] text-[#9EA4B3]">entry</div>
                  </div>
                </div>
                {tournament.description ? <p className="mt-2 text-xs leading-relaxed text-slate-300">{tournament.description}</p> : null}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] text-[#9EA4B3]">{tournament.registered}/{tournament.size} registered · Starts {new Date(tournament.startsAt).toLocaleString()}</span>
                  <button type="button" className={btnPrimary} onClick={() => onOpenTournament(tournament)}>Review & register</button>
                </div>
              </article>
            ))}
          </div>
        ) : <Banner kind="info">No tournaments are currently recruiting. Create a tournament and invite members to join.</Banner>
      ) : null}
    </Shell>
  );
}

function RoomBrowser({ initialKind, initialStatus, onOpen }: { initialKind?: 'casual' | 'competition'; initialStatus?: 'open' | 'live'; onOpen: (ref: string) => void }) {
  const [f, setF] = useState<{ q: string; paid: string; kind: string; status: string; seats: boolean; sort: string; maxStake: string; maxPlayers: string }>({
    q: '',
    status: initialStatus ?? '',
    paid: '',
    kind: initialKind ?? '',
    seats: false,
    sort: 'soonest',
    maxStake: '',
    maxPlayers: '',
  });
  const [rooms, setRooms] = useState<RoomListing[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await whotApi.rooms({ q: f.q || undefined, paid: f.paid || undefined, kind: f.kind || undefined, status: f.status || undefined, seatsAvailable: f.seats ? 1 : undefined, sort: f.sort, maxStake: f.maxStake || undefined, maxPlayers: f.maxPlayers || undefined });
    if (r.ok) {
      setRooms(r.rooms);
      setError(null);
    } else setError(r.error);
  }, [f]);
  usePoll(load, 5000);

  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input className={`${inputCls} col-span-2`} placeholder="Search by name" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label="Search rooms" />
        <select className={inputCls} value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} aria-label="Free or paid">
          <option value="">Free + paid</option>
          <option value="0">Free only</option>
          <option value="1">Paid only</option>
        </select>
        <select className={inputCls} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} aria-label="Room type">
          <option value="">All types</option>
          <option value="casual">Friendly</option>
          <option value="competition">Competition</option>
        </select>
        <select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Room status">
          <option value="">Any status</option>
          <option value="open">Open to join</option>
          <option value="live">Live now</option>
        </select>
        <select className={inputCls} value={f.maxPlayers} onChange={(e) => setF({ ...f, maxPlayers: e.target.value })} aria-label="Seats">
          <option value="">Any size</option>
          {[2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n} players
            </option>
          ))}
        </select>
        <input className={inputCls} inputMode="numeric" placeholder="Max stake" value={f.maxStake} onChange={(e) => setF({ ...f, maxStake: e.target.value.replace(/\D/g, '') })} aria-label="Maximum stake" />
        <select className={inputCls} value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })} aria-label="Sort">
          <option value="soonest">Soonest</option>
          <option value="newest">Newest</option>
          <option value="stake_desc">Highest stake</option>
          <option value="stake_asc">Lowest stake</option>
          <option value="seats">Most seats open</option>
        </select>
        <label className="flex items-center gap-2 text-xs text-[#C8CDD8]">
          <input type="checkbox" checked={f.seats} onChange={(e) => setF({ ...f, seats: e.target.checked })} /> Seats open
        </label>
      </div>
      {error && <Banner kind="error">{error}</Banner>}
      {rooms === null ? (
        <p className="py-8 text-center text-sm text-[#9EA4B3]">Loading rooms…</p>
      ) : rooms.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#9EA4B3]">No rooms match. Create one and invite friends.</p>
      ) : (
        <ul className="space-y-2" data-testid="room-list">
          {rooms.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onOpen(r.id)} className="flex w-full flex-col gap-1 rounded-xl border border-white/10 bg-[#121622] p-3 text-left hover:border-[#F5C542]/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-white">{r.title}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${r.status === 'live' ? 'bg-[#FF4D2E] text-white' : 'bg-white/10 text-[#C8CDD8]'}`}>{r.status.replace('_', ' ')}</span>
                </div>
                <div className="text-[11px] text-[#9EA4B3]">
                  {r.kind === 'competition' ? 'Competition' : 'Friendly'} · {r.rulesetName} · host {r.hostName}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#E7E9EE]">
                  <span>
                    <Users className="mr-1 inline h-3 w-3" />
                    {r.seatsTaken}/{r.maxPlayers}
                  </span>
                  <span>{r.stakeTrc > 0 ? `Stake ${trc(r.stakeTrc)}` : 'Free'}</span>
                  {r.prize && r.prize.isPaid && <span className="text-[#F5C542]">Prize pool {trc(r.prize.netPrizePool)}</span>}
                  <span>{when(r.startsAt)}</span>
                  {r.spectatorsAllowed && (
                    <span>
                      <Eye className="mr-1 inline h-3 w-3" />
                      Spectate
                    </span>
                  )}
                  {r.waitlistCount > 0 && <span>{r.waitlistCount} waiting</span>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RoomCreator({ config, savedRulesets, initialMaxPlayers = 4, initialTitle = '', onCreated }: { config: WhotConfig | null; savedRulesets: WhotRuleset[]; initialMaxPlayers?: 2 | 3 | 4 | 5 | 6; initialTitle?: string; onCreated: (roomId: string) => void }) {
  const [form, setForm] = useState({
    kind: 'casual' as 'casual' | 'competition',
    title: initialTitle,
    visibility: 'public' as 'public' | 'private',
    rulesetId: 'TRC_WHOT_STANDARD_V1',
    maxPlayers: initialMaxPlayers,
    stake: 0,
    termsAccepted: false,
    rentalDurationHours: 24 as 24 | 48,
    rentalTermsAccepted: false,
    prizePreset: 'winner_takes_all' as keyof typeof PRIZE_PRESETS,
    spectatorsAllowed: true,
    waitlistAllowed: true,
    passcode: '',
    startsAt: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((p) => ({ ...p, [k]: v }));
  const builtin = (config?.rulesets ?? []).filter((r) => (form.stake > 0 ? r.approvedForPaidCompetitive : true));
  const customAllowed = form.kind === 'casual' && form.stake === 0;
  const saved = customAllowed && form.rulesetId.startsWith('saved:') ? savedRulesets.find((r) => `saved:${r.id}` === form.rulesetId) : undefined;
  useEffect(() => {
    if (!customAllowed && form.rulesetId.startsWith('saved:')) set('rulesetId', 'TRC_WHOT_STANDARD_V1');
  }, [customAllowed, form.rulesetId]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const isRentedPrivateRoom = form.kind === "casual" && form.visibility === "private" && form.stake > 0;
    if (isRentedPrivateRoom && !form.rentalTermsAccepted) {
      setBusy(false);
      return setError("Confirm the separate private-room rental charge before creating this room.");
    }
    const startsAt = form.startsAt ? new Date(form.startsAt).getTime() : undefined;
    const r = await whotApi.createRoom({
      kind: form.kind,
      title: form.title.trim(),
      visibility: form.visibility,
      rulesetId: saved ? undefined : form.rulesetId,
      customRuleset: saved,
      maxPlayers: form.maxPlayers,
      stake: form.stake,
      termsAccepted: form.stake > 0 && form.termsAccepted,
      rentalDurationHours: form.rentalDurationHours,
      rentalTermsAccepted: isRentedPrivateRoom && form.rentalTermsAccepted,
      prizePreset: form.stake > 0 ? form.prizePreset : undefined,
      spectatorsAllowed: form.spectatorsAllowed,
      waitlistAllowed: form.waitlistAllowed,
      passcode: form.passcode || undefined,
      startsAt,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onCreated(r.room.id);
  };

  return (
    <div className="space-y-3" data-testid="room-create-form">
      {error && <Banner kind="error">{error}</Banner>}
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-2 text-xs font-semibold text-[#C8CDD8]">
          Room name
          <input className={`${inputCls} mt-1`} value={form.title} maxLength={60} onChange={(e) => set('title', e.target.value)} placeholder="Friday night Whot" />
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Type
          <select className={`${inputCls} mt-1`} value={form.kind} onChange={(e) => set('kind', e.target.value as 'casual' | 'competition')}>
            <option value="casual">Friendly</option>
            <option value="competition">Competition (bookable)</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Visibility
          <select className={`${inputCls} mt-1`} value={form.visibility} onChange={(e) => set('visibility', e.target.value as 'public' | 'private')}>
            <option value="public">Public (listed)</option>
            <option value="private">Private (code only)</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Seats
          <select className={`${inputCls} mt-1`} value={form.maxPlayers} onChange={(e) => set('maxPlayers', Number(e.target.value) as 2 | 3 | 4 | 5 | 6)}>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} players
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Buy-in
          <select
              className={`${inputCls} mt-1`}
              value={form.stake}
              onChange={(e) => {
                set('stake', Number(e.target.value));
                set('termsAccepted', false);
              }}
            >
            {stakeOptions(config).map((s) => (
              <option key={s} value={s}>
                {s === 0 ? 'Free' : trc(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Rules
          <select className={`${inputCls} mt-1`} value={form.rulesetId} onChange={(e) => set('rulesetId', e.target.value)}>
            {(builtin.length ? builtin : [{ id: 'TRC_WHOT_STANDARD_V1', name: 'TRC Standard' }]).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
            {customAllowed &&
              savedRulesets.map((r) => (
                <option key={`saved:${r.id}`} value={`saved:${r.id}`}>
                  {r.name} (saved)
                </option>
              ))}
          </select>
          {customAllowed && savedRulesets.length > 0 && <span className="mt-1 block text-[11px] text-[#9EA4B3]">Saved rulesets are for free friendly tables only.</span>}
        </label>
        {form.stake > 0 && (
          <label className="text-xs font-semibold text-[#C8CDD8]">
            Prize split
            <select className={`${inputCls} mt-1`} value={form.prizePreset} onChange={(e) => set('prizePreset', e.target.value as keyof typeof PRIZE_PRESETS)}>
              <option value="winner_takes_all">Winner takes all</option>
              <option value="top_two_80_20">Top two 80 / 20</option>
              <option value="top_three_70_20_10">Top three 70 / 20 / 10</option>
            </select>
          </label>
        )}
        {form.stake > 0 && (
          <label className="col-span-2 flex items-start gap-2 rounded-lg border border-[#F5C542]/25 bg-[#17140D] p-3 text-xs text-[#E7E9EE]">
            <input type="checkbox" checked={form.termsAccepted} onChange={(e) => set('termsAccepted', e.target.checked)} className="mt-0.5" />
            <span>I confirm the {trc(form.stake)} buy-in for my own seat. It is reserved in escrow when the room is created; a 10% platform commission applies to the final pot.</span>
          </label>
        )}
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Starts at (optional)
          <input type="datetime-local" className={`${inputCls} mt-1`} value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} />
        </label>
        {form.visibility === 'private' && (
          <label className="text-xs font-semibold text-[#C8CDD8]">
            Passcode (optional)
            <input className={`${inputCls} mt-1`} value={form.passcode} maxLength={24} onChange={(e) => set('passcode', e.target.value)} />
          </label>
        )}
        {form.kind === "casual" && form.visibility === "private" && form.stake > 0 && (
          <div className="col-span-2 space-y-2 rounded-lg border border-[#F5C542]/25 bg-[#17140D] p-3 text-xs text-[#E7E9EE]">
            <label className="flex items-center justify-between gap-3">
              <span className="font-semibold">Private room duration</span>
              <select className={inputCls} value={form.rentalDurationHours} onChange={(e) => { set("rentalDurationHours", Number(e.target.value) as 24 | 48); set("rentalTermsAccepted", false); }}>
                <option value={24}>24 hours · 200 TRC</option>
                <option value={48}>48 hours · 300 TRC</option>
              </select>
            </label>
            <p className="text-[#9EA4B3]">This is a separate host rental charge. It is not part of participant buy-ins or the prize pool.</p>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={form.rentalTermsAccepted} onChange={(e) => set("rentalTermsAccepted", e.target.checked)} className="mt-0.5" />
              <span>I agree to pay {form.rentalDurationHours === 24 ? "200" : "300"} TRC for this private room duration.</span>
            </label>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-[#C8CDD8]">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.spectatorsAllowed} onChange={(e) => set('spectatorsAllowed', e.target.checked)} /> Allow spectators
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.waitlistAllowed} onChange={(e) => set('waitlistAllowed', e.target.checked)} /> Waiting list for next game
        </label>
      </div>
      <PrizeBox stake={form.stake} players={form.maxPlayers} preset={form.prizePreset} />
      <button type="button" className={`${btnPrimary} w-full`} onClick={submit} disabled={busy || form.title.trim().length < 3 || (form.stake > 0 && !form.termsAccepted) || (form.kind === 'casual' && form.visibility === 'private' && form.stake > 0 && !form.rentalTermsAccepted)}>
        Create room
      </button>
    </div>
  );
}

function JoinByCode({ onOpen }: { onOpen: (ref: string, code: string) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setError(null);
    const r = await whotApi.room(code.trim().toUpperCase(), { code: code.trim().toUpperCase() });
    if (!r.ok) return setError(r.error);
    onOpen(r.room.id, code.trim().toUpperCase());
  };
  return (
    <div className="space-y-3">
      {error && <Banner kind="error">{error}</Banner>}
      <label className="block text-xs font-semibold text-[#C8CDD8]">
        Room code
        <input className={`${inputCls} mt-1 font-mono uppercase tracking-widest`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABC123" maxLength={12} />
      </label>
      <button type="button" className={`${btnPrimary} w-full`} onClick={go} disabled={code.trim().length < 4}>
        Open room
      </button>
    </div>
  );
}

function RoomLobby({ roomRef, code, onEnterMatch, onWatchMatch, onBack, onClose }: { roomRef: string; code?: string; onEnterMatch: (id: string) => void; onWatchMatch: (id: string, code?: string) => void; onBack: () => void; onClose: () => void }) {
  type Detail = Awaited<ReturnType<typeof whotApi.room>> & { ok: true };
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [terms, setTerms] = useState(false);
  const [joinTerms, setJoinTerms] = useState(false);
  const [requestLinkCopied, setRequestLinkCopied] = useState(false);
  const entered = useRef(false);

  const load = useCallback(async () => {
    const r = await whotApi.room(roomRef, { code, passcode: passcode || undefined });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setD(r as Detail);
    if (!entered.current && r.you.seated && r.room.matchId && r.room.status === 'live') {
      entered.current = true;
      onEnterMatch(r.room.matchId);
    }
  }, [roomRef, code, passcode, onEnterMatch]);
  usePoll(load, 2500);

  const act = async (action: Parameters<typeof whotApi.roomAction>[1], body: Record<string, unknown> = {}) => {
    setBusy(true);
    setError(null);
    const r = await whotApi.roomAction(roomRef, action, { code, passcode: passcode || undefined, ...body });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (action === 'start' && r.matchId) {
      entered.current = true;
      onEnterMatch(r.matchId);
      return;
    }
    if (action === 'cancel' || (action === 'leave' && r.cancelled)) return onBack();
    void load();
  };

  const room = d?.room;
  return (
    <Shell title={room?.title ?? 'Room'} subtitle={room ? `${room.kind === 'competition' ? 'Competition' : 'Friendly'} · ${room.rulesetName} · host ${room.hostName}` : undefined} onClose={onClose} testId="room-lobby">
      <button type="button" className={`${btnGhost} mb-3`} onClick={onBack}>
        Back to rooms
      </button>
      {error && <Banner kind="error">{error}</Banner>}
      {!room && !error && <p className="py-6 text-center text-sm text-[#9EA4B3]">Loading…</p>}
      {room && d && (
        <div className="space-y-3">
          {room.visibility === "private" && d.you.isHost && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F5C542]/20 bg-[#17140D] p-3">
              <p className="text-xs text-[#C8CDD8]">Share a separate access-request link. Members can ask you for approval without using the public requests feed.</p>
              <button type="button" className={btnGhost} onClick={() => {
                const href = `${window.location.origin}/games/private-requests?game=whot&roomId=${encodeURIComponent(room.id)}`;
                void navigator.clipboard.writeText(href).then(() => { setRequestLinkCopied(true); window.setTimeout(() => setRequestLinkCopied(false), 2200); }).catch(() => setError("Could not copy the access-request link."));
              }}>{requestLinkCopied ? "Copied" : "Copy access-request link"}</button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <Fact label="Status" value={room.status.replace('_', ' ')} />
            <Fact label="Seats" value={`${room.seatsTaken}/${room.maxPlayers}`} />
            <Fact label="Buy-in" value={room.stakeTrc > 0 ? trc(room.stakeTrc) : 'Free'} />
            <Fact label="Starts" value={when(room.startsAt)} />
          </div>
          {room.code && (
            <div className="rounded-lg border border-white/10 bg-[#121622] p-3 text-xs">
              Share code <strong data-testid="room-code" className="ml-1 font-mono text-base tracking-widest text-[#F5C542]">{room.code}</strong>
            </div>
          )}
          {room.stakeTrc > 0 && room.prize && <PrizeBox stake={room.stakeTrc} players={room.maxPlayers} preset={(room.prizeFormula.presetId === 'custom' ? 'winner_takes_all' : room.prizeFormula.presetId) as keyof typeof PRIZE_PRESETS} />}
          <ul className="space-y-1" aria-label="Seats">
            {d.seats.map((s) => (
              <li key={s.userId} className="flex items-center justify-between rounded-lg border border-white/10 bg-[#121622] px-3 py-2 text-sm">
                <span>
                  {s.displayName}
                  {s.userId === room.hostUserId && <span className="ml-2 text-[10px] font-bold text-[#F5C542]">HOST</span>}
                </span>
                <span className={`text-[11px] font-bold ${s.ready ? 'text-[#2CEAA3]' : 'text-[#9EA4B3]'}`}>{s.ready ? 'Ready' : 'Not ready'}</span>
              </li>
            ))}
            {d.seats.length < room.maxPlayers && <li className="px-3 py-1 text-xs text-[#7C8496]">{room.maxPlayers - d.seats.length} seat(s) open</li>}
          </ul>

          {room.hasPasscode && !d.you.seated && (
            <input className={inputCls} placeholder="Room passcode" value={passcode} onChange={(e) => setPasscode(e.target.value)} aria-label="Room passcode" />
          )}

          { !d.you.seated && room.status === 'open' && room.stakeTrc > 0 ? (
            <label className="flex items-start gap-2 rounded-lg border border-[#F5C542]/25 bg-[#17140D] p-3 text-xs text-[#E7E9EE]">
              <input type="checkbox" checked={joinTerms} onChange={(e) => setJoinTerms(e.target.checked)} className="mt-0.5" />
              <span>I accept the {trc(room.stakeTrc)} buy-in for my seat. The entry is reserved in escrow when I join; a 10% platform commission applies to the final pot.</span>
            </label>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {!d.you.seated && room.status === 'open' && (
              <button
                type="button"
                className={btnPrimary}
                disabled={busy || room.seatsTaken >= room.maxPlayers || (room.stakeTrc > 0 && !joinTerms)}
                onClick={() => act('join', { termsAccepted: room.stakeTrc === 0 || joinTerms })}
              >
                {room.stakeTrc > 0 ? `Join (${trc(room.stakeTrc)})` : 'Join table'}
              </button>
            )}
            {d.you.seated && room.status === 'open' && (
              <>
                <button type="button" className={btnGhost} disabled={busy} onClick={() => act('ready', { ready: true })}>
                  I&apos;m ready
                </button>
                <button type="button" className={btnGhost} disabled={busy} onClick={() => act('leave')}>
                  Leave {room.stakeTrc > 0 ? '(refund stake)' : ''}
                </button>
              </>
            )}
            {d.you.isHost && room.status === 'open' && (
              <>
                <button type="button" className={btnPrimary} disabled={busy || room.seatsTaken < room.minPlayers} onClick={() => act('start')}>
                  Start game
                </button>
                <button type="button" className={btnGhost} disabled={busy} onClick={() => act('cancel')}>
                  Cancel room
                </button>
              </>
            )}
            {room.status === 'live' && room.matchId && room.spectatorsAllowed && (
              <button type="button" className={btnPrimary} onClick={() => onWatchMatch(room.matchId!, code)}>
                <Eye className="mr-1 inline h-4 w-4" />
                {d.you.seated ? 'Return to table' : 'Watch live'}
              </button>
            )}
          </div>

          {!d.you.seated && room.waitlistAllowed && (room.status === 'live' || room.seatsTaken >= room.maxPlayers) && (
            <div className="rounded-lg border border-white/10 bg-[#121622] p-3 text-xs">
              {d.you.waitlisted ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#F5C542]">Waiting list{d.you.waitlistPosition ? ` #${d.you.waitlistPosition}` : ''} for the next game.</span>
                  <button type="button" className={btnGhost} disabled={busy} onClick={() => act('leave-waitlist')}>
                    Leave list
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[#C8CDD8]">Seats are offered first-come, first-served when the game ends. You can never enter mid-hand.</p>
                  {room.stakeTrc > 0 && (
                    <label className="flex items-start gap-2">
                      <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                      <span>I understand a {trc(room.stakeTrc)} buy-in is reserved only when a seat is offered to me (10% commission applies).</span>
                    </label>
                  )}
                  <button type="button" className={btnGhost} disabled={busy || (room.stakeTrc > 0 && !terms)} onClick={() => act('waitlist', { termsAccepted: terms || room.stakeTrc === 0 })}>
                    Join the waiting list
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-[#121622] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-[#7C8496]">{label}</div>
      <div className="mt-0.5 text-sm font-bold capitalize text-white">{value}</div>
    </div>
  );
}

// ── Tournaments ───────────────────────────────────────────────────────────────

export function TournamentsPanel({ initialId, onEnterMatch, onWatchMatch, onClose }: { initialId?: string; onEnterMatch: (matchId: string) => void; onWatchMatch: (matchId: string) => void; onClose: () => void }) {
  const config = useConfig();
  const [list, setList] = useState<TournamentListing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'create' | string>(initialId ?? 'list');

  const load = useCallback(async () => {
    const r = await whotApi.tournaments();
    if (r.ok) setList(r.tournaments);
    else setError(r.error);
  }, []);
  usePoll(load, 6000, view === 'list');

  if (view === 'create') return <TournamentCreator config={config} onBack={() => setView('list')} onCreated={(id) => setView(id)} onClose={onClose} />;
  if (view !== 'list') return <TournamentDetail id={view} onBack={() => setView('list')} onEnterMatch={onEnterMatch} onWatchMatch={onWatchMatch} onClose={onClose} />;

  return (
    <Shell title="Tournament Arena" subtitle="Scheduled knockout events. Brackets and results are decided by the server." onClose={onClose} testId="tournaments-panel">
      {error && <Banner kind="error">{error}</Banner>}
      <button type="button" className={`${btnPrimary} mb-3`} onClick={() => setView('create')}>
        Host a tournament
      </button>
      {list === null ? (
        <p className="py-8 text-center text-sm text-[#9EA4B3]">Loading…</p>
      ) : list.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#9EA4B3]">No tournaments scheduled yet.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setView(t.id)} className="w-full rounded-xl border border-white/10 bg-[#121622] p-3 text-left hover:border-[#F5C542]/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-white">{t.name}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#C8CDD8]">{t.status}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-[#E7E9EE]">
                  <span>
                    {t.registered}/{t.size} registered
                  </span>
                  <span>{t.stakeTrc > 0 ? `Entry ${trc(t.stakeTrc)}` : 'Free entry'}</span>
                  {t.prize?.isPaid && <span className="text-[#F5C542]">Prize pool {trc(t.prize.netPrizePool)}</span>}
                  <span>{when(t.startsAt)}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

function TournamentCreator({ config, onBack, onCreated, onClose }: { config: WhotConfig | null; onBack: () => void; onCreated: (id: string) => void; onClose: () => void }) {
  const [f, setF] = useState({ name: '', size: 8, stake: 0, preset: 'winner_takes_all' as keyof typeof PRIZE_PRESETS, startsAt: '', tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4, victoryMode: 'finish_out' as 'finish_out' | 'deck_exhaustion_lowest_points' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const r = await whotApi.createTournament({ name: f.name.trim(), size: f.size, stake: f.stake, prizePreset: f.stake > 0 ? f.preset : undefined, startsAt: f.startsAt ? new Date(f.startsAt).getTime() : 0, visibility: 'public', spectatorsAllowed: true, tableSize: f.tableSize, qualifiersPerTable: f.qualifiersPerTable, finalTableSize: f.finalTableSize, victoryMode: f.victoryMode });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onCreated(r.tournament.id);
  };
  return (
    <Shell title="Host a tournament" onClose={onClose} testId="tournament-create">
      <button type="button" className={`${btnGhost} mb-3`} onClick={onBack}>
        Back
      </button>
      {error && <Banner kind="error">{error}</Banner>}
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-2 text-xs font-semibold text-[#C8CDD8]">
          Name
          <input className={`${inputCls} mt-1`} value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Size
          <select className={`${inputCls} mt-1`} value={f.size} onChange={(e) => setF({ ...f, size: Number(e.target.value) })}>
            {[4, 8, 16, 32, 36].map((n) => (
              <option key={n} value={n}>
                {n} players
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Entry fee
          <select className={`${inputCls} mt-1`} value={f.stake} onChange={(e) => setF({ ...f, stake: Number(e.target.value) })}>
            {stakeOptions(config).map((s) => (
              <option key={s} value={s}>
                {s === 0 ? 'Free' : trc(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          WHOT victory rule
          <select className={`${inputCls} mt-1`} value={f.victoryMode} onChange={(e) => setF({ ...f, victoryMode: e.target.value as typeof f.victoryMode })}>
            <option value="finish_out">Finish-out · first to clear their hand wins</option>
            <option value="deck_exhaustion_lowest_points">Deck exhaustion · lowest hand points wins</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Players per table
          <select className={`${inputCls} mt-1`} value={f.tableSize} onChange={(e) => { const tableSize = Number(e.target.value); setF({ ...f, tableSize, qualifiersPerTable: Math.min(f.qualifiersPerTable, tableSize - 1) }); }}>
            {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} players</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Advance from each table
          <select className={`${inputCls} mt-1`} value={f.qualifiersPerTable} onChange={(e) => setF({ ...f, qualifiersPerTable: Number(e.target.value) })}>
            {Array.from({ length: f.tableSize - 1 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} advance</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#C8CDD8]">
          Final table size
          <select className={`${inputCls} mt-1`} value={f.finalTableSize} onChange={(e) => setF({ ...f, finalTableSize: Number(e.target.value) })}>
            {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} players</option>)}
          </select>
        </label>
        <label className="col-span-2 text-xs font-semibold text-[#C8CDD8]">
          Starts at
          <input type="datetime-local" className={`${inputCls} mt-1`} value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} />
        </label>
      </div>
      <div className="mt-3">
        <PrizeBox stake={f.stake} players={f.size} preset={f.preset} />
      </div>
      <button type="button" className={`${btnPrimary} mt-3 w-full`} onClick={submit} disabled={busy || f.name.trim().length < 3 || !f.startsAt}>
        Create tournament
      </button>
    </Shell>
  );
}

function TournamentDetail({ id, onBack, onEnterMatch, onWatchMatch, onClose }: { id: string; onBack: () => void; onEnterMatch: (id: string) => void; onWatchMatch: (id: string) => void; onClose: () => void }) {
  type D = Awaited<ReturnType<typeof whotApi.tournament>> & { ok: true };
  const [d, setD] = useState<D | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registerTerms, setRegisterTerms] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await whotApi.tournament(id);
    if (r.ok) setD(r as D);
    else setError(r.error);
  }, [id]);
  usePoll(load, 4000);
  useEffect(() => {
    void whotApi.profile().then((r) => r.ok && setUserId(r.userId));
  }, []);
  const act = async (a: 'register' | 'withdraw' | 'cancel' | 'launch', termsAccepted = false) => {
    setBusy(true);
    setError(null);
    const r = await whotApi.tournamentAction(id, a, { termsAccepted });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (a === 'cancel') return onBack();
    void load();
  };
  const t = d?.tournament;
  return (
    <Shell title={t?.name ?? 'Tournament'} subtitle={t ? `${t.status} · hosted by ${t.organiserName}` : undefined} onClose={onClose} testId="tournament-detail">
      <button type="button" className={`${btnGhost} mb-3`} onClick={onBack}>
        Back
      </button>
      {error && <Banner kind="error">{error}</Banner>}
      {t && d && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Fact label="Registered" value={`${t.registered}/${t.size}`} />
            <Fact label="Entry" value={t.stakeTrc > 0 ? trc(t.stakeTrc) : 'Free'} />
            <Fact label="Round" value={String(t.currentRound)} />
            <Fact label="Starts" value={when(t.startsAt)} />
          </div>
          {t.prize?.isPaid && <PrizeBox stake={t.stakeTrc} players={t.size} preset={(t.prizeFormula.presetId === 'custom' ? 'winner_takes_all' : t.prizeFormula.presetId) as keyof typeof PRIZE_PRESETS} />}
          <div className="flex flex-wrap gap-2">
            {t.status === 'registration' && !d.you.registered && t.stakeTrc > 0 ? (
              <label className="flex items-start gap-2 rounded-lg border border-[#F5C542]/25 bg-[#17140D] p-3 text-xs text-[#E7E9EE]">
                <input type="checkbox" checked={registerTerms} onChange={(e) => setRegisterTerms(e.target.checked)} className="mt-0.5" />
                <span>I confirm the {trc(t.stakeTrc)} tournament entry. It is reserved in escrow when I register; a 10% platform commission applies to the final prize pool.</span>
              </label>
            ) : null}
            {t.status === 'registration' && !d.you.registered && (
              <button
                type="button"
                className={btnPrimary}
                disabled={busy || (t.stakeTrc > 0 && !registerTerms)}
                onClick={() => act('register', t.stakeTrc === 0 || registerTerms)}
              >
                {t.stakeTrc > 0 ? `Register (${trc(t.stakeTrc)})` : 'Register'}
              </button>
            )}
            {t.status === 'registration' && d.you.registered && (
              <button type="button" className={btnGhost} disabled={busy} onClick={() => act('withdraw')}>
                Withdraw {t.stakeTrc > 0 ? '(refund entry)' : ''}
              </button>
            )}
            {d.you.isOrganiser && t.status === 'registration' && (
              <>
                <button type="button" className={btnPrimary} disabled={busy} onClick={() => act('launch')}>
                  Launch now
                </button>
                <button type="button" className={btnGhost} disabled={busy} onClick={() => act('cancel')}>
                  Cancel
                </button>
              </>
            )}
          </div>
          <div>
            <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-[#9EA4B3]">Entrants</h3>
            <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {d.entrants.map((e) => (
                <li key={e.userId} className="rounded-lg border border-white/10 bg-[#121622] px-3 py-1.5 text-xs">
                  {e.displayName} <span className="text-[#7C8496]">{e.status}</span>
                </li>
              ))}
            </ul>
          </div>
          {d.tables.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-[#9EA4B3]">Tables</h3>
              <ul className="space-y-1">
                {d.tables.map((tb, i) => (
                  <li key={tb.id ?? i} className="flex items-center justify-between rounded-lg border border-white/10 bg-[#121622] px-3 py-1.5 text-xs">
                    <span>
                      Round {tb.round ?? '?'} · Table {tb.tableNumber ?? i + 1} · {tb.status ?? ''}
                    </span>
                    {tb.matchId && (
                      <button type="button" className={btnGhost} onClick={() => (userId && d.entrants.some((e) => e.userId === userId && e.status !== 'eliminated') ? onEnterMatch(tb.matchId!) : onWatchMatch(tb.matchId!))}>
                        Open
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

// ── Leaderboards & stats ──────────────────────────────────────────────────────

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'overall', label: 'Overall' },
  { id: 'most_wins', label: 'Most wins' },
  { id: 'win_rate', label: 'Win rate' },
  { id: 'games_played', label: 'Games played' },
  { id: 'competitive', label: 'Competitive' },
  { id: 'tournament_champions', label: 'Tournament champions' },
];
const PERIODS = [
  { id: 'daily', label: 'Today' },
  { id: 'weekly', label: 'Week' },
  { id: 'monthly', label: 'Month' },
  { id: 'all_time', label: 'All time' },
];

export function LeaderboardPanel({ initialTab = 'leaderboards', onClose }: { initialTab?: 'leaderboards' | 'my_stats'; onClose: () => void }) {
  const [tab, setTab] = useState(initialTab);
  const [category, setCategory] = useState('overall');
  const [period, setPeriod] = useState('all_time');
  const [rows, setRows] = useState<LeaderboardEntry[] | null>(null);
  const [stats, setStats] = useState<PlayerStatsRow | null | undefined>(undefined);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setRows(null);
    void whotApi.leaderboard(category, period).then((r) => {
      if (!live) return;
      if (r.ok) setRows(r.rows);
      else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [category, period]);
  useEffect(() => {
    void whotApi.profile().then((r) => {
      if (r.ok) {
        setStats(r.stats);
        setMe(r.userId);
      } else setStats(null);
    });
  }, []);

  const winRate = useMemo(() => (stats && stats.gamesPlayed > 0 ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0), [stats]);

  return (
    <Shell title="Leaderboards & Stats" subtitle="Computed only from results the server has verified." onClose={onClose} testId="leaderboard-panel">
      <div className="mb-3 flex gap-2" role="tablist">
        {(['leaderboards', 'my_stats'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-lg border px-3 py-2 text-xs font-bold ${tab === t ? 'border-[#F5C542] bg-[#F5C542]/15 text-[#F5C542]' : 'border-white/15 text-[#C8CDD8]'}`}>
            {t === 'leaderboards' ? 'Leaderboards' : 'My stats'}
          </button>
        ))}
      </div>
      {error && <Banner kind="error">{error}</Banner>}
      {tab === 'leaderboards' ? (
        <div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategory(c.id)} aria-pressed={category === c.id} className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${category === c.id ? 'border-[#2CEAA3] text-[#2CEAA3]' : 'border-white/15 text-[#C8CDD8]'}`}>
                {c.label}
              </button>
            ))}
          </div>
          <div className="mb-3 flex gap-1.5">
            {PERIODS.map((p) => (
              <button key={p.id} type="button" onClick={() => setPeriod(p.id)} aria-pressed={period === p.id} className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${period === p.id ? 'border-[#F5C542] text-[#F5C542]' : 'border-white/15 text-[#C8CDD8]'}`}>
                {p.label}
              </button>
            ))}
          </div>
          {rows === null ? (
            <p className="py-8 text-center text-sm text-[#9EA4B3]">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#9EA4B3]">No verified results in this period yet. Play a match to get on the board.</p>
          ) : (
            <ol className="space-y-1" data-testid="leaderboard-rows">
              {rows.map((r) => (
                <li key={r.userId} className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${r.userId === me ? 'border-[#F5C542]/60 bg-[#17140D]' : 'border-white/10 bg-[#121622]'}`}>
                  <span>
                    <span className="mr-3 inline-block w-6 text-right font-mono text-[#9EA4B3]">{r.rank}</span>
                    {r.displayName}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[#C8CDD8]">
                    {r.wins}W / {r.gamesPlayed}G · {Math.round(r.winRate * (r.winRate <= 1 ? 100 : 1))}%
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : stats === undefined ? (
        <p className="py-8 text-center text-sm text-[#9EA4B3]">Loading…</p>
      ) : stats === null ? (
        <p className="py-8 text-center text-sm text-[#9EA4B3]">Play your first online match and your verified record appears here.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="my-stats">
          <Fact label="Games" value={String(stats.gamesPlayed)} />
          <Fact label="Wins" value={String(stats.wins)} />
          <Fact label="Win rate" value={`${winRate}%`} />
          <Fact label="Current streak" value={String(stats.currentStreak)} />
          <Fact label="Best streak" value={String(stats.bestStreak)} />
          <Fact label="Forfeits" value={String(stats.forfeits)} />
          <Fact label="Paid played" value={String(stats.paidPlayed)} />
          <Fact label="Paid wins" value={String(stats.paidWins)} />
          <Fact label="Tournaments won" value={`${stats.tournamentsWon}/${stats.tournamentsPlayed}`} />
        </div>
      )}
    </Shell>
  );
}

'use client';

/**
 * Online table session hook.
 *
 * - Polls the per-viewer snapshot (fast while visible, slow while hidden) and also listens to the Supabase
 *   `whot:<matchId>` tick for lower latency. Polling is the guaranteed path; the tick only shortens the wait.
 * - Sends INTENTS only, each with a stable clientActionId so retries and double-clicks never apply twice.
 * - Holds the short-lived seat token and transparently refreshes it (once) on a 401.
 * - Surfaces only NEW engine events (by eventId) so reconnecting never replays the announcer for old moves.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WhotGameEvent } from '@/lib/games/whot/engine/whotEngine';
import type { PlayableShape } from '@/lib/games/whot/cards/catalogue';
import {
  newClientActionId,
  whotApi,
  type ClientAction,
  type MatchSnapshot,
  type PublicSocialEvent,
} from '@/games/trc-whot-arena/game/network/trcNetworkAdapter';
import type { ArenaChatMessage } from '@/games/trc-whot-arena/game/social/socialAdapter';

type ActionInput = ClientAction extends infer T ? (T extends { clientActionId: string } ? Omit<T, 'clientActionId'> : never) : never;

export type ConnectionState = 'live' | 'reconnecting' | 'offline';

interface Options {
  matchId: string | null;
  /** Private-table share code (for spectators of private tables). */
  code?: string;
  onFreshEvents?: (events: readonly WhotGameEvent[], snapshot: MatchSnapshot) => void;
  onReaction?: (userId: string, kind: 'emoji' | 'sticker', id: string) => void;
  muteChat?: boolean;
}

const FAST_MS = 1200;
const SLOW_MS = 5000;

export function useOnlineMatch({ matchId, code, onFreshEvents, onReaction, muteChat }: Options) {
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('live');
  const [notice, setNotice] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [messages, setMessages] = useState<ArenaChatMessage[]>([]);

  const snapRef = useRef<MatchSnapshot | null>(null);
  const tokenRef = useRef<{ token: string; expiresAt: number } | null>(null);
  const seenEvents = useRef<Set<string>>(new Set());
  const firstSnapshot = useRef(true);
  const socialSince = useRef(0);
  const socialFirst = useRef(true);
  const seenSocial = useRef<Set<string>>(new Set());
  const failures = useRef(0);
  const inFlight = useRef(false);
  const noticeTimer = useRef<number | null>(null);
  const cbRef = useRef({ onFreshEvents, onReaction, muteChat });
  cbRef.current = { onFreshEvents, onReaction, muteChat };

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4500);
  }, []);

  const accept = useCallback((snap: MatchSnapshot) => {
    const cur = snapRef.current;
    if (cur && cur.match.id === snap.match.id && snap.match.version < cur.match.version) return; // stale response lost a race
    snapRef.current = snap;
    setSnapshot(snap);
    const fresh: WhotGameEvent[] = [];
    for (const e of snap.state.events) {
      if (seenEvents.current.has(e.eventId)) continue;
      seenEvents.current.add(e.eventId);
      fresh.push(e);
    }
    if (firstSnapshot.current) {
      firstSnapshot.current = false; // never replay history on (re)connect
      return;
    }
    if (fresh.length) cbRef.current.onFreshEvents?.(fresh, snap);
  }, []);

  const refresh = useCallback(async () => {
    if (!matchId || inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await whotApi.snapshot(matchId, code);
      if (res.ok) {
        failures.current = 0;
        setConnection('live');
        accept(res.snapshot);
      } else if (res.status === 404 || res.status === 403) {
        setFatal(res.error);
      } else {
        failures.current += 1;
        if (failures.current >= 5 || (typeof navigator !== 'undefined' && !navigator.onLine)) setConnection('offline');
        else if (failures.current >= 2) setConnection('reconnecting');
      }
    } finally {
      inFlight.current = false;
    }
  }, [matchId, code, accept]);

  const pullSocial = useCallback(async () => {
    if (!matchId) return;
    const res = await whotApi.social(matchId, socialSince.current, code);
    if (!res.ok) return;
    const out: ArenaChatMessage[] = [];
    for (const ev of res.events as PublicSocialEvent[]) {
      if (seenSocial.current.has(ev.id)) continue;
      seenSocial.current.add(ev.id);
      socialSince.current = Math.max(socialSince.current, ev.createdAt);
      if (ev.kind === 'chat') {
        if (cbRef.current.muteChat) continue;
        out.push({
          messageId: ev.id,
          channel: ev.channel,
          senderId: ev.userId,
          senderName: ev.displayName,
          senderAvatarId: snapRef.current?.match.players.find((p) => p.userId === ev.userId)?.avatarId ?? '',
          text: ev.body,
          kind: 'text',
          timestampUtc: new Date(ev.createdAt).toISOString(),
        });
      } else if (!socialFirst.current) {
        cbRef.current.onReaction?.(ev.userId, ev.kind, ev.body);
      }
    }
    socialFirst.current = false;
    if (out.length) setMessages((prev) => [...prev, ...out].slice(-200));
  }, [matchId, code]);

  // Reset when the table changes.
  useEffect(() => {
    snapRef.current = null;
    tokenRef.current = null;
    seenEvents.current = new Set();
    seenSocial.current = new Set();
    firstSnapshot.current = true;
    socialFirst.current = true;
    socialSince.current = 0;
    failures.current = 0;
    setSnapshot(null);
    setMessages([]);
    setFatal(null);
    setNotice(null);
    setConnection('live');
  }, [matchId]);

  // Poll loop.
  useEffect(() => {
    if (!matchId) return;
    let stopped = false;
    let timer: number | undefined;
    let n = 0;
    const loop = async () => {
      if (stopped) return;
      await refresh();
      if (n++ % 2 === 0) void pullSocial();
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const terminal = snapRef.current && snapRef.current.match.status !== 'live' && snapRef.current.match.status !== 'waiting';
      const settling = terminal && snapRef.current?.match.settlementStatus === 'pending';
      timer = window.setTimeout(loop, hidden ? SLOW_MS : terminal && !settling ? SLOW_MS : FAST_MS);
    };
    void loop();
    const onVis = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onVis);
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onVis);
    };
  }, [matchId, refresh, pullSocial]);

  // Realtime hint (best effort).
  useEffect(() => {
    if (!matchId) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void import('@/lib/supabase/client')
      .then(({ createClient }) => {
        if (cancelled) return;
        try {
          const supabase = createClient();
          const channel = supabase.channel(`whot:${matchId}`).on('broadcast', { event: 'tick' }, () => void refresh()).subscribe();
          cleanup = () => void supabase.removeChannel(channel);
        } catch {
          /* polling still works */
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [matchId, refresh]);

  const ensureToken = useCallback(
    async (force = false): Promise<string | null> => {
      if (!matchId) return null;
      const t = tokenRef.current;
      if (!force && t && t.expiresAt - Date.now() > 60_000) return t.token;
      const res = await whotApi.session(matchId);
      if (!res.ok) return null;
      tokenRef.current = { token: res.token, expiresAt: res.expiresAt };
      return res.token;
    },
    [matchId]
  );

  // Keep the seat token warm for seated players.
  useEffect(() => {
    if (snapshot?.role === 'player' && snapshot.match.status === 'live') void ensureToken();
  }, [snapshot?.role, snapshot?.match.status, ensureToken]);

  const send = useCallback(
    async (action: ClientAction): Promise<boolean> => {
      if (!matchId) return false;
      let token = await ensureToken();
      if (!token) {
        flashNotice('Could not open your seat session. Reconnecting…');
        return false;
      }
      let res = await whotApi.act(matchId, token, action);
      if (!res.ok && res.status === 401) {
        token = await ensureToken(true);
        if (token) res = await whotApi.act(matchId, token, action); // same clientActionId: safe to repeat
      }
      if (res.ok) {
        accept(res.snapshot);
        return true;
      }
      if (res.status === 0) {
        flashNotice('Connection problem: your move may not have been sent. Check the table.');
      } else {
        flashNotice(res.error);
      }
      void refresh();
      return false;
    },
    [matchId, ensureToken, accept, flashNotice, refresh]
  );

  const act = useCallback(
    (a: ActionInput) => send({ ...a, clientActionId: newClientActionId() } as ClientAction),
    [send]
  );

  return {
    snapshot,
    connection,
    notice,
    fatal,
    messages,
    refresh,
    playCard: (cardId: string, declaredShape?: PlayableShape) => act({ type: 'play_card', cardId, declaredShape }),
    drawCard: () => act({ type: 'draw_card' }),
    declareShape: (shape: PlayableShape) => act({ type: 'declare_whot_shape', shape }),
    announceLastCard: () => act({ type: 'announce_last_card' }),
    startNextRound: () => act({ type: 'start_next_round' }),
    resign: () => act({ type: 'resign' }),
    sendChat: async (text: string): Promise<string | null> => {
      if (!matchId) return 'No table';
      const res = await whotApi.postSocial(matchId, { kind: 'chat', body: text, clientEventId: newClientActionId(), code });
      if (!res.ok) {
        flashNotice(res.error);
        return res.error;
      }
      void pullSocial();
      return null;
    },
    sendReaction: async (kind: 'emoji' | 'sticker', id: string): Promise<void> => {
      if (!matchId) return;
      const res = await whotApi.postSocial(matchId, { kind, body: id, clientEventId: newClientActionId(), code });
      if (!res.ok) flashNotice(res.error);
      else void pullSocial();
    },
    report: async (reason: string): Promise<string | null> => {
      if (!matchId) return 'No table';
      const res = await whotApi.report(matchId, reason);
      return res.ok ? null : res.error;
    },
  };
}

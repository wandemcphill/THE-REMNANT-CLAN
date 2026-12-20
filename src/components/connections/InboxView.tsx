"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Gamepad2 } from "lucide-react";
import { del, errMsg, get, post, rows, PILLAR_LABEL, type MediaView, type Pillar } from "./api";
import { ChatPanel } from "./ChatPanel";
import { btnDanger, btnPrimary, btnQuiet, Chip, MediaTile, Notice } from "./ui";

interface MatchItem { matchId: string; pillar: string; createdAt: number; other: { userId: string; displayName: string; age: number; verified: boolean; cover: MediaView | null } }

export function InboxView({ activeMatchId }: { activeMatchId?: string }) {
  const [list, setList] = useState<MatchItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [playOpen, setPlayOpen] = useState(false);
  const load = useCallback(() => get<{ data?: MatchItem[]; items?: MatchItem[] }>("matches").then((r) => setList(rows(r))).catch((e) => setErr(errMsg(e))), []);
  useEffect(() => { void load(); }, [load]);
  const active = list?.find((m) => m.matchId === activeMatchId);

  async function unmatch() {
    if (!active || !window.confirm(`End your connection with ${active.other.displayName}? The chat will close.`)) return;
    try { await post(`matches/${active.matchId}/unmatch`); window.location.assign("/connections/inbox"); } catch (e) { setErr(errMsg(e)); }
  }

  async function reveal(on: boolean) {
    if (!active) return;
    if (on && !window.confirm(`Show your photos, including your private album, to ${active.other.displayName}? You can hide them again.`)) return;
    setErr(null); setInfo(null);
    try {
      if (on) await post("photo-access", { granteeId: active.other.userId, scope: "private_album" });
      else await del(`photo-access/${active.other.userId}`);
      setInfo(on ? `${active.other.displayName} can now see your photos, including your private album.` : "Your photos are hidden from them again.");
    } catch (e) { setErr(errMsg(e)); }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className={activeMatchId ? "hidden lg:block" : ""}>
        <h2 className="mb-2 font-display text-lg font-bold">Your connections</h2>
        {err ? <Notice kind="error">{err}</Notice> : null}
        {list && list.length === 0 ? <Notice kind="info">No connections yet. When two people like each other, or a Request or Introduction is accepted, you can chat here.</Notice> : null}
        <ul className="space-y-2">
          {(list ?? []).map((m) => (
            <li key={m.matchId}>
              <Link href={`/connections/matches/${m.matchId}`} className={`trc-card flex items-center gap-3 rounded-2xl p-2 ${m.matchId === activeMatchId ? "ring-2 ring-[var(--trc-ring)]" : ""}`}>
                <MediaTile media={m.other.cover} name={m.other.displayName} className="h-14 w-14 shrink-0 rounded-xl" />
                <span className="min-w-0"><span className="block truncate font-semibold">{m.other.displayName}, {m.other.age}</span><Chip>{PILLAR_LABEL[m.pillar as Pillar] ?? m.pillar}</Chip></span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div>
        {active ? (
          <>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">{active.other.displayName}</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${btnPrimary} inline-flex items-center gap-1.5`} onClick={() => setPlayOpen(true)}>
                  <Gamepad2 className="h-4 w-4" />
                  <span>Play</span>
                </button>
                <Link href="/connections/inbox" className={`${btnQuiet} lg:hidden`}>Back</Link>
                <button className={btnQuiet} onClick={() => reveal(true)}>Reveal my photos</button>
                <button className={btnQuiet} onClick={() => reveal(false)}>Hide again</button>
                <button className={btnDanger} onClick={unmatch}>Unmatch</button>
              </div>
            </div>
            {info ? <div className="mb-2"><Notice kind="success">{info}</Notice></div> : null}
            <ChatPanel
              matchId={active.matchId}
              otherName={active.other.displayName}
              playOpenExternal={playOpen}
              onPlayOpenExternalChange={setPlayOpen}
            />
          </>
        ) : activeMatchId && list ? <Notice kind="warning">This connection is no longer active.</Notice>
          : <div className="hidden rounded-2xl border border-dashed border-[var(--trc-border-strong)] p-8 text-center text-sm text-[var(--trc-ink-muted)] lg:block">Pick a connection to start chatting.</div>}
      </div>
    </div>
  );
}
